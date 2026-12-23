import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { db } from '../lib/db';
import { eventHandlers } from '../lib/db/events';
import { orderOwnerReplayEvents, replayOwnerEvents, sameReplayRecord } from '../lib/sync/owner-event-replay';
import { classifyLowerRepairFailure } from '../lib/sync/lower-repair-failure';
import { verifyAndRepairOwnerHistory, repairExactLowerOwnerProjections } from '../lib/sync/owner-pull-service';
import { associateSyncTiming, type SyncPhase } from '../lib/sync/sync-phase-timing';
import type { Event } from '../types/db';

const marketId = 'test-market';
const owner = 'test-owner';
function event(id: string, type: Event['type'], timestamp: number, payload: any): Event {
  return { id, type, timestamp, payload: { market_id: marketId, ...payload }, market_id: marketId, actor_id: owner, sync_status: 'synced' };
}
const sale = event('sale', 'deal_closed', 10, {
  items: [{ productId: 'product', quantity: 2, priceAtTimeOfSale: 100, costAtTimeOfSale: 40 }], totalAmount: 200, isBackfill: false, dealDate: '2026-10-22',
});
const source = event('source', 'deal_closed', 30, { items: [], totalAmount: 7, manualRevenue: 7, manualCost: 2, manualDealCount: 2, isManualEntry: true, isBackfill: true, dealDate: '2026-10-22' });
const deletion = event('delete', 'deal_deleted', 20, { eventId: 'source', totalAmount: 7, totalCost: 2, dealCount: 2, productsSold: [], dealDate: '2026-10-22' });
const manual = event('manual', 'deal_closed', 30, { items: [], totalAmount: 150, manualRevenue: 150, manualCost: 30, manualDealCount: 2, isManualEntry: true, isBackfill: true, dealDate: '2026-10-22' });
const rows = [sale, deletion, source, manual];
async function seed() {
  await Promise.all([db.events.clear(), db.markets.clear(), db.products.clear(), db.dailyStats.clear()]);
  await db.markets.put({ id: marketId, owner_id: owner, name: 'Test', dates: ['2026-10-22'], startDate: '2026-10-22', endDate: '2026-10-22', status: 'registered', totalDeals: 0, totalRevenue: 0, totalProfit: 0 } as any);
  await eventHandlers.product_created!(event('product-create', 'product_created', 1, { productId: 'product', name: 'Test', price: 100, cost: 40, stock: 10 }), db);
}
async function totals() {
  const market = await db.markets.get(marketId);
  const product = await db.products.get('product');
  return [market?.totalRevenue, market?.totalProfit, market?.totalDeals, product?.stock];
}

async function snapshotForReplay() {
  return { events: await db.events.toArray(), markets: await db.markets.toArray(), products: await db.products.toArray(), days: await db.dailyStats.toArray() };
}
async function main() {
  try {
    const shared = { value: 7 };
    assert.equal(sameReplayRecord({ a: shared, b: shared }, { a: { value: 7 }, b: { value: 7 } }), true);
    assert.equal(sameReplayRecord({ a: shared, b: shared }, { a: { value: 7 }, b: { value: 8 } }), false);
    assert.equal(sameReplayRecord({ value: NaN }, { value: null }), false);
    // Fresh cloud sale with a real product: the deal handler writes nested
    // snapshot fields. Neither the canonical source nor stored history may change.
    await seed();
    const cloudSale = structuredClone(sale);
    const pristine = structuredClone(cloudSale);
    await replayOwnerEvents([cloudSale]);
    assert.deepEqual(cloudSale, pristine, 'handler must not mutate canonical cloud payload');
    assert.deepEqual(await db.events.get(cloudSale.id!), pristine, 'stored event remains exact cloud history');
    await db.markets.update(marketId, { totalRevenue: 0, totalDeals: 0, totalProfit: 0 });
    await db.dailyStats.clear();
    await repairExactLowerOwnerProjections(owner, [cloudSale], [marketId], () => undefined);
    assert.deepEqual(await db.events.get(cloudSale.id!), pristine);
    const repaired = await snapshotForReplay();
    await replayOwnerEvents([cloudSale], { refreshSyncedPayloads: true });
    assert.deepEqual(await snapshotForReplay(), repaired, 'retry must not apply sale twice');
    await seed();
    assert.deepEqual(orderOwnerReplayEvents(rows).map(e => e.id), ['sale', 'source', 'delete', 'manual']);
    assert.deepEqual(orderOwnerReplayEvents([manual, { ...source, timestamp: 30 }]).map(e => e.id), ['manual', 'source'], 'equal timestamps preserve input order');
    assert.throws(() => orderOwnerReplayEvents([deletion]), /source/);
    assert.throws(() => orderOwnerReplayEvents([{ ...deletion, market_id: 'other' }, source]), /another market/);
    await replayOwnerEvents(rows);
    assert.deepEqual(await totals(), [350, 240, 3, 8]);
    await replayOwnerEvents(rows);
    assert.deepEqual(await totals(), [350, 240, 3, 8], 'repeated IDs do not replay');
    const masked = event('retained-metadata','market_updated',11,{updates:{name:'kept'}});
    await db.events.put(masked);
    const complete = {...masked,payload:{...masked.payload,updates:{name:'kept',totalRevenue:350}}};
    await replayOwnerEvents([complete],{refreshSyncedPayloads:true});
    assert.deepEqual((await db.events.get(masked.id!))?.payload,complete.payload,'restored paid history refreshes a previously masked payload');
    assert.deepEqual(await totals(),[350,240,3,8],'payload refresh does not replay stock or financial projections twice');
    await db.events.update(masked.id!,{sync_status:'pending',payload:{draft:'preserved'}});
    await replayOwnerEvents([complete],{refreshSyncedPayloads:true});
    assert.deepEqual((await db.events.get(masked.id!))?.payload,{draft:'preserved'},'unsubmitted data is never replaced by retained cloud history');
    await replayOwnerEvents([{ ...deletion, id: 'second-delete' }]);
    assert.deepEqual(await totals(), [350, 240, 3, 8], 'repeated deletion target cannot subtract twice');

    await seed();
    await replayOwnerEvents([source]);
    await replayOwnerEvents([deletion]);
    assert.equal((await db.markets.get(marketId))?.totalDeals, 0, 'incremental deletion can depend on an existing original');

    await seed();
    const broken = event('broken', 'operation_schedule_updated', 40, { scheduleId: 'missing', updates: {} });
    await assert.rejects(replayOwnerEvents([...rows, broken]), /not found/);
    assert.equal(await db.events.count(), 0, 'failed batch rolls back IDs');
    assert.deepEqual(await totals(), [0, 0, 0, 10], 'failed batch rolls back projections and stock');
    await replayOwnerEvents(rows);
    assert.deepEqual(await totals(), [350, 240, 3, 8], 'a later retry can recover');
    await seed();
    await assert.rejects(replayOwnerEvents(rows, { assertActive: () => { throw new Error('inactive'); } }), /inactive/);
    assert.equal(await db.events.count(), 0);
    const created = event('market-create', 'market_created', 1, { name: 'outdated metadata' });
    await replayOwnerEvents([created, ...rows]);
    assert.equal((await db.markets.get(marketId))?.name, 'Test', 'hydrated creation is explicitly acknowledged without resetting metadata');
    assert.deepEqual(await totals(), [350, 240, 3, 8]);

    // Real old-cache underflow: timestamp-only replay produces 4 despite correct money.
    await seed();
    for (const row of rows) { await db.events.add(row); await eventHandlers[row.type]!(row, db); }
    assert.deepEqual(await totals(), [350, 240, 4, 8]);
    await verifyAndRepairOwnerHistory(owner, rows);
    assert.deepEqual(await totals(), [350, 240, 3, 8], 'complete cloud history repairs old cache without changing stock');
    await db.markets.update(marketId, { totalDeals: 4 });
    await verifyAndRepairOwnerHistory(owner, rows.slice(1));
    assert.equal((await db.markets.get(marketId))?.totalDeals, 4, 'partial cloud history cannot authorize repair');
    await db.events.update('sale', { sync_status: 'pending' });
    await verifyAndRepairOwnerHistory(owner, rows);
    assert.equal((await db.markets.get(marketId))?.totalDeals, 4, 'pending writes prevent repair');
    await db.events.update('sale', { sync_status: 'synced' });
    await verifyAndRepairOwnerHistory('other-owner', rows);
    assert.equal((await db.markets.get(marketId))?.totalDeals, 4, 'other owners cannot authorize repair');
    await seed();
    for (const row of [deletion, source]) { await db.events.add(row); await eventHandlers[row.type]!(row, db); }
    assert.equal((await db.markets.get(marketId))?.totalDeals, 2);
    await verifyAndRepairOwnerHistory(owner, [deletion, source]);
    assert.deepEqual(await totals(), [0, 0, 0, 10], 'a verified history containing only deleted sales can become empty');
    await seed();
    await replayOwnerEvents([sale, { ...sale, id: 'another-real-sale' }]);
    assert.deepEqual(await totals(), [400, 240, 2, 6], 'different canonical IDs with equal date and amount are distinct sales');
    const productCreation = event('new-product-creation', 'product_created', 100, { productId: 'new-product', name: 'new', price: 100, cost: 40, stock: 10 });
    const oldBackfill = event('old-backfill', 'deal_closed', 50, { ...sale.payload, isBackfill: true, items: [{ productId: 'new-product', quantity: 2, price: 100, cost: 40 }] });
    assert.deepEqual(orderOwnerReplayEvents([oldBackfill, productCreation]).map(e => e.id), ['new-product-creation', 'old-backfill']);
    // Two affected markets share one repair transaction. Abort after the first
    // market has been repaired, then prove the entire snapshot is conserved.
    await seed();
    const second = 'test-market-2';
    await db.markets.put({ ...(await db.markets.get(marketId))!, id: second });
    const pair = [source, deletion];
    const secondPair = pair.map(e => ({ ...e, id: e.id + '-2', market_id: second,
      payload: { ...e.payload, market_id: second, ...(e.type === 'deal_deleted' ? { eventId: 'source-2' } : {}) } }));
    const history = [...pair, ...secondPair];
    await replayOwnerEvents(history);
    await db.markets.update(marketId, { totalDeals: 9 });
    await db.markets.update(second, { totalDeals: 9 });
    const snapshot = async () => ({ markets: await db.markets.toArray(), events: await db.events.toArray(),
      days: await db.dailyStats.toArray(), products: await db.products.toArray(), settings: await db.settings.toArray() });
    const beforeFault = await snapshot();
    let checks = 0;
    await assert.rejects(verifyAndRepairOwnerHistory(owner, history, () => {
      if (++checks === 4) throw new Error('shared transaction fault');
    }), /shared transaction fault/);
    assert.deepEqual(await snapshot(), beforeFault, 'shared repair rolls back earlier market writes');
    assert.equal(await verifyAndRepairOwnerHistory(owner, history), true);
    assert.equal((await db.markets.get(marketId))?.totalDeals, 0);
    assert.equal((await db.markets.get(second))?.totalDeals, 0);
    assert.deepEqual((await snapshot()).events, beforeFault.events);
    assert.deepEqual((await snapshot()).settings, beforeFault.settings);
    console.log('PASS shared history repair rollback and retry');
    await seed();
    await db.events.bulkAdd([manual, source]);
    const diagnostic: {phase: SyncPhase; count?: number; outcome?: string}[] = [];
    const guard = () => undefined;
    associateSyncTiming(guard, phase => (count, outcome) => { diagnostic.push({phase,count,outcome}); });
    const diagnosticBefore = await snapshot();
    await assert.rejects(repairExactLowerOwnerProjections(owner, [manual, {...source, id:'missing'}], [marketId], guard), /history incomplete/);
    assert.deepEqual(await snapshot(), diagnosticBefore);
    assert.equal(diagnostic.find(x=>x.phase==='owner.history-missing')?.count,1);
    assert.equal(diagnostic.find(x=>x.phase==='owner.history-extra')?.count,1);
    diagnostic.length=0;
    await assert.rejects(repairExactLowerOwnerProjections(owner, [manual, {...source,payload:{...source.payload,manualRevenue:999}}], [marketId], guard), /history incomplete/);
    assert.equal(diagnostic.find(x=>x.phase==='owner.history-mismatch')?.count,1);
    assert.deepEqual(await snapshot(), diagnosticBefore);
    for (const size of [783, 850, 1000, 1001, 1501]) {
      await seed();
      await db.markets.put({ ...(await db.markets.get(marketId))!, id: second });
      const history = Array.from({ length: size }, (_, i) => {
        const id = i % 2 ? second : marketId;
        return { ...manual, id: 'lower-' + i, market_id: id, payload: { ...manual.payload, market_id: id } };
      });
      await db.events.bulkAdd(history);
      const before = await snapshot();
      await db.events.update(history[0].id!, { sync_status: 'pending' });
      const pending = await snapshot();
      await assert.rejects(repairExactLowerOwnerProjections(owner, history, [marketId, second], () => undefined), /history incomplete/);
      assert.deepEqual(await snapshot(), pending);
      await db.events.update(history[0].id!, { sync_status: 'synced' });
      await assert.rejects(repairExactLowerOwnerProjections('other-owner', history, [marketId, second], () => undefined), /history incomplete/);
      assert.deepEqual(await snapshot(), before);
      let calls = 0;
      const fault = new Error('synthetic transaction inactive');
      fault.name = 'TransactionInactiveError';
      assert.equal(classifyLowerRepairFailure(fault), 'lower-repair-transaction');
      await assert.rejects(repairExactLowerOwnerProjections(owner, history, [marketId, second], () => {
        if (++calls === 5) throw fault;
      }), /synthetic transaction inactive/);
      assert.deepEqual(await snapshot(), before);
      await repairExactLowerOwnerProjections(owner, history, [marketId, second], () => undefined);
      const after = await snapshot();
      assert.deepEqual(after.events, before.events);
      assert.deepEqual(after.products, before.products);
      assert.deepEqual(after.settings, before.settings);
      assert.equal(after.markets.reduce((n,m)=>n+(m.totalDeals ?? 0),0), size * 2);
      assert.equal(after.days.reduce((n,d)=>n+d.dealCount,0), size * 2);
      await repairExactLowerOwnerProjections(owner, history, [marketId, second], () => undefined);
      assert.deepEqual(await snapshot(), after);
      console.log('PASS lower repair conservation/retry ' + size);
    }
    console.log('PASS owner replay: dependency order, atomic rollback, idempotency, incremental deletes, old-cache verification and pending/owner boundaries');
  } finally { await db.delete(); }
}
void main();
