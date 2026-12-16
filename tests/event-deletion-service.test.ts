import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import {
  assertEventDeletionAllowed,
  assertEventCanBeDeleted,
  assertOwnEventDeletionAllowed,
  deleteDealEvent,
  recordDealDeletedEvent,
  resolveDealDeletionResult,
} from '../lib/markets/event-deletion-service';
import type { DealClosedPayload, Event } from '../types/db';

const timestamp = new Date('2026-01-15T10:30:00+08:00').getTime();

function dealEvent(overrides: Partial<Event<DealClosedPayload>> = {}): Event<DealClosedPayload> {
  const payload: DealClosedPayload = {
    market_id: 'market-1',
    totalAmount: 300,
    paymentMethod: 'cash',
    items: [
      {
        productId: 'product-1',
        quantity: 3,
        price: 100,
        price_at_time_of_sale: 100,
        cost_at_time_of_sale: 40,
      },
    ],
    ...overrides.payload,
  };

  return {
    id: 'deal-1',
    type: 'deal_closed',
    timestamp,
    ...overrides,
    payload,
  };
}

// Run the actual owner-screen callback with synthetic dependencies, without
// mounting the app or touching IndexedDB, cloud data, or a real transaction.
async function verifyOwnerDetailDeletionCallback(): Promise<void> {
  const source = ts.createSourceFile(
    'MarketDetailScreen.tsx',
    readFileSync(join(__dirname, '..', 'components/markets/MarketDetailScreen.tsx'), 'utf8'),
    ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX,
  );
  function findCallback(node: ts.Node): ts.ArrowFunction | undefined {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === 'handleDeleteDeal'
      && node.initializer && ts.isCallExpression(node.initializer)
      && node.initializer.expression.getText(source) === 'useCallback') {
      const arg = node.initializer.arguments[0];
      if (arg && ts.isArrowFunction(arg)) return arg;
    }
    return ts.forEachChild(node, findCallback);
  }
  const callback = findCallback(source);
  assert.ok(callback, 'owner detail must have a deletion callback');
  const code = ts.transpileModule(`(${callback.getText(source)})`, {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None },
  }).outputText;
  const deal = dealEvent();
  const writes: boolean[] = [];
  const effects: string[] = [];
  const writerFailure = new Error('synthetic writer rejected');

  function action(dbHealthy: boolean, isStaff: boolean, fail = false) {
    return runInNewContext(code, {
      dbStatus: { ok: dbHealthy },
      isStaff,
      deleteDealEvent: async (event: Event<DealClosedPayload>, options: { allowDelete: boolean }) => {
        assert.equal(event, deal);
        writes.push(options.allowDelete);
        if (fail || !options.allowDelete) throw writerFailure;
        return { totalAmount: 300 };
      },
      setSavedSale: () => effects.push('saved-sale'),
      toast: { success: () => effects.push('success') },
      formatCurrency: (amount: number) => String(amount),
    }) as (event: Event<DealClosedPayload>) => Promise<void>;
  }

  await assert.rejects(() => action(false, false)(deal), /Local database is not ready/);
  assert.deepEqual(writes, [], 'unhealthy DB must not call the writer');
  assert.deepEqual(effects, [], 'unhealthy DB must not report success');

  await assert.rejects(() => action(true, false, true)(deal), error => error === writerFailure);
  assert.deepEqual(writes, [true]);
  assert.deepEqual(effects, [], 'writer rejection must reach the modal without success effects');

  await assert.rejects(() => action(true, true)(deal), error => error === writerFailure);
  assert.deepEqual(writes, [true, false], 'staff permission must not be broadened');
  assert.deepEqual(effects, []);

  await action(true, false)(deal);
  assert.deepEqual(writes, [true, false, true], 'one explicit successful retry');
  assert.deepEqual(effects, ['saved-sale', 'success']);
  console.log('PASS owner deal detail callback rejects unhealthy DB, writer and authorization failures');
}

async function main(): Promise<void> {
  await verifyOwnerDetailDeletionCallback();
  const manualResult = await resolveDealDeletionResult(dealEvent({
    payload: {
      market_id: 'market-1',
      totalAmount: 999,
      paymentMethod: 'cash',
      items: [],
      is_manual_entry: true,
      manual_revenue: 500,
      manual_cost: 150,
      manual_deal_count: 4,
      deal_date: '2026-01-20',
    } as any,
  }));

  assert.equal(manualResult.totalAmount, 500);
  assert.equal(manualResult.totalCost, 150);
  assert.equal(manualResult.dealCount, 4);
  assert.equal(manualResult.dealDate, '2026-01-20');
  assert.deepEqual(manualResult.productsSold, []);

  const manualFallbackResult = await resolveDealDeletionResult(dealEvent({
    market_id: 'market-root',
    payload: {
      market_id: '',
      totalAmount: 800,
      paymentMethod: 'cash',
      items: [],
      isManualEntry: true,
      dealDate: '2026-01-21',
    },
  }));

  assert.equal(manualFallbackResult.marketId, 'market-root');
  assert.equal(manualFallbackResult.totalAmount, 800);
  assert.equal(manualFallbackResult.totalCost, 0);
  assert.equal(manualFallbackResult.dealCount, 1);
  assert.equal(manualFallbackResult.dealDate, '2026-01-21');

  const productResult = await resolveDealDeletionResult(
    dealEvent({
      payload: {
        market_id: 'market-1',
        totalAmount: 450,
        paymentMethod: 'cash',
        items: [
          {
            productId: 'product-1',
            quantity: 2,
            price: 100,
            price_at_time_of_sale: 120,
            cost_at_time_of_sale: 50,
          },
          {
            productId: 'product-2',
            quantity: 1,
            price: 200,
          },
        ],
      },
    }),
    async (productId) => productId === 'product-2' ? 80 : undefined
  );

  assert.equal(productResult.totalAmount, 450);
  assert.equal(productResult.totalCost, 180);
  assert.equal(productResult.dealCount, 1);
  assert.equal(productResult.dealDate, '2026-01-15');
  assert.deepEqual(productResult.productsSold, [
    { productId: 'product-1', quantity: 2, revenue: 240 },
    { productId: 'product-2', quantity: 1, revenue: 200 },
  ]);

  const legacyProductResult = await resolveDealDeletionResult(
    dealEvent({
      payload: {
        market_id: 'market-1',
        totalAmount: 240,
        paymentMethod: 'cash',
        items: [
          {
            product_id: 'legacy-product',
            quantity: 2,
            price_at_time_of_sale: 120,
            price: 999,
          } as DealClosedPayload['items'][number] & { product_id: string },
        ],
      },
    }),
    async () => 50
  );

  assert.equal(legacyProductResult.totalCost, 100);
  assert.deepEqual(legacyProductResult.productsSold, [
    { productId: 'legacy-product', quantity: 2, revenue: 240 },
  ]);

  let recordedType: string | undefined;
  let recordedPayload: Record<string, unknown> | undefined;

  await recordDealDeletedEvent(manualFallbackResult, async (type: string, payload: unknown) => {
    recordedType = type;
    recordedPayload = payload as Record<string, unknown>;
    return 'tombstone-1';
  });

  assert.equal(recordedType, 'deal_deleted');
  assert.equal(recordedPayload?.market_id, 'market-root');
  assert.equal(recordedPayload?.marketId, 'market-root');
  assert.equal(recordedPayload?.totalAmount, 800);

  await assert.rejects(
    () => resolveDealDeletionResult(dealEvent({ id: undefined })),
    /without an event id/
  );

  await assert.rejects(
    () => resolveDealDeletionResult(dealEvent({
      payload: {
        market_id: '',
        totalAmount: 100,
        paymentMethod: 'cash',
        items: [],
      },
    })),
    /missing market_id/
  );

  assert.equal(assertEventCanBeDeleted('deal-1', new Set()), 'deal-1');

  assert.throws(
    () => assertEventCanBeDeleted('deal-1', new Set(['deal-1'])),
    /already deleted/
  );

  assert.throws(
    () => assertEventCanBeDeleted(undefined, new Set()),
    /without an event id/
  );

  assert.doesNotThrow(() => assertEventDeletionAllowed({ allowDelete: true }));

  assert.doesNotThrow(() => assertOwnEventDeletionAllowed(
    dealEvent({ actor_id: 'staff-1', timestamp }),
    { allowDelete: true, ownActorId: 'staff-1', now: timestamp }
  ));

  assert.doesNotThrow(() => assertOwnEventDeletionAllowed(
    dealEvent({ actor_id: 'staff-2', timestamp }),
    { allowDelete: true, sameDayOnly: true, now: timestamp }
  ));

  assert.throws(
    () => assertOwnEventDeletionAllowed(
      dealEvent({ actor_id: 'staff-2', timestamp }),
      { allowDelete: true, ownActorId: 'staff-1', now: timestamp }
    ),
    /Only the creator/
  );

  assert.throws(
    () => assertOwnEventDeletionAllowed(
      dealEvent({ actor_id: 'staff-1', timestamp }),
      { allowDelete: true, ownActorId: 'staff-1', now: timestamp + 24 * 60 * 60 * 1000 }
    ),
    /same-day/
  );

  assert.throws(
    () => assertOwnEventDeletionAllowed(
      dealEvent({ actor_id: 'staff-2', timestamp }),
      { allowDelete: true, sameDayOnly: true, now: timestamp + 24 * 60 * 60 * 1000 }
    ),
    /same-day/
  );

  assert.throws(
    () => assertEventDeletionAllowed(),
    /not allowed/
  );

  await assert.rejects(
    () => deleteDealEvent(dealEvent()),
    /not allowed/
  );

  console.log('PASS event deletion service payload calculation');
}

main().catch((error) => {
  console.error('FAIL event deletion service payload calculation');
  throw error;
});
