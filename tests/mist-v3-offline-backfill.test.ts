import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { db } from '@/lib/db';
import { recordDealWithOptionalSalesPhotoEvidence as record } from '@/lib/sales/photo-evidence-runtime-enqueue';
import { supabase } from '@/lib/supabase/client';
import { pushEvents } from '@/lib/sync/sync-push-service';
import type { Event } from '@/types/db';

const owner = '11111111-1111-4111-8111-111111111111';
const marketId = '22222222-2222-4222-8222-222222222222';
const productId = '33333333-3333-4333-8333-333333333333';
const staff = '44444444-4444-4444-8444-444444444444';
const day = '2026-12-26';
const scope = { userId: owner, brandId: owner, marketId, sessionDate: day };
const backfill = { scope, stillAuthorized: () => true };
const simple = { marketId, isBackfill: true, isManualEntry: true, manualRevenue: 500, manualCost: 0,
  manualDealCount: 1, items: [], totalAmount: 500, paymentMethod: 'cash' as const };
const full = { marketId, isBackfill: true, isManualEntry: false,
  items: [{ productId, quantity: 1, price: 800 }], totalAmount: 800, paymentMethod: 'card' as const };
const deps = { isRuntimeEnqueueEnabled: () => false };
let online = false;
let loggedIn: string | null = owner;
let role: string | null = null;
let denied = false;
const sent: string[] = [];
const attempts: string[] = [];

async function run() {
  assert.match(indexedDB.constructor.name, /FDBFactory/);
  globalThis.fetch = async () => { throw new Error('network forbidden'); };
  mock.method(supabase.auth, 'getUser', async () => !online
    ? { data: { user: null }, error: { name: 'AuthRetryableFetchError' } }
    : loggedIn ? { data: { user: { id: loggedIn } }, error: null }
    : { data: { user: null }, error: { name: 'AuthSessionMissingError' } });
  mock.method(supabase, 'rpc', async (name: string) => {
    assert.equal(name, 'read_subscription_data_scope');
    assert.ok(online);
    return { data: { ownerId: loggedIn, scope: 'paid', enforced: true }, error: null };
  });
  mock.method(supabase, 'from', (table: string) => ({
    select() {
      return { eq: () => ({
        single: async () => ({ data: { id: loggedIn } }),
        maybeSingle: async () => ({ data: null, error: null }),
      }) };
    },
    async insert(row: Event) {
      assert.equal(table, 'events');
      assert.equal(row.actor_id, loggedIn);
      assert.equal(row.market_id, marketId);
      assert.equal(row.payload.dealDate, day);
      assert.equal(row.payload.isBackfill, true);
      assert.equal('scope' in row.payload, false);
      attempts.push(row.id!);
      if (denied) return { error: { code: '42501', message: 'denied' } };
      sent.push(row.id!);
      return { error: null };
    },
  }));
  await db.open();
  const storage = { getItem: (key: string) => key === 'user_role_cache' ? role : null };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  Object.defineProperty(globalThis, 'window', {
    configurable: true, value: Object.assign(new EventTarget(), { localStorage: storage }),
  });
  await db.markets.add({ id: marketId, owner_id: owner, name: '夜市', location: '測試', status: 'paid',
    dates: [day], startDate: day, endDate: day, registrationFee: 0, boothCost: 0, createdAt: 1, updatedAt: 1 });
  await db.products.add({ id: productId, owner_id: owner, name: '樣品', category: 'handmade', price: 920, cost: 100,
    stock: 5, totalSold: 0, unlimitedStock: false, isActive: true, createdAt: 1, updatedAt: 1 });
  const totals = async () => {
    const market = await db.markets.get(marketId);
    const product = await db.products.get(productId);
    const days = await db.dailyStats.toArray();
    return [market?.totalRevenue, market?.totalDeals, product?.stock, days.map(s => [s.date, s.dealCount, s.revenue])];
  };
  const first = await record(simple, day, { deps, backfill });
  const second = await record(full, day, { deps, backfill });
  const ids = [first.dealEventId, second.dealEventId];
  assert.notEqual(ids[0], ids[1]);
  const expected = [1300, 2, 5, [[day, 2, 1300]]];
  assert.deepEqual(await totals(), expected);
  const states = async () => (await db.events.bulkGet(ids)).map(e => [e?.actor_id, e?.sync_status]);
  const pending = [[owner, 'local_only'], [owner, 'local_only']];
  assert.deepEqual(await states(), pending);
  db.close();
  await db.open();
  online = true;
  loggedIn = staff;
  assert.equal(await pushEvents(staff), 0);
  assert.deepEqual(attempts, []);
  assert.deepEqual(await states(), pending);
  await assert.rejects(record(simple, day, { deps, backfill }), /sale-context-changed/);
  loggedIn = null;
  await assert.rejects(record(simple, day, { deps, backfill }), /sale-context-changed/);
  loggedIn = owner;
  denied = true;
  assert.equal(await pushEvents(owner), 0);
  assert.deepEqual(await states(), pending);
  denied = false;
  assert.equal(await pushEvents(owner), 2);
  assert.equal(await pushEvents(owner), 0);
  assert.deepEqual([...sent].sort(), [...ids].sort());
  assert.equal(attempts.length, 4);
  assert.deepEqual(await states(), [[owner, 'synced'], [owner, 'synced']]);
  assert.deepEqual(await totals(), expected);

  online = false;
  const employee = { ...backfill, scope: { ...scope, userId: staff } };
  const cache = (ownerId: string, staffRole: string, age = 0) => JSON.stringify({
    userId: staff, timestamp: Date.now() - age, role: { ownerId, isStaff: true, staffRole },
  });
  for (role of [null, cache(staff, 'operator'), cache(owner, 'viewer'), cache(owner, 'operator', 180001)]) {
    await assert.rejects(record(full, day, { deps, backfill: employee }));
  }
  role = cache(owner, 'operator');
  let permitted = true;
  await assert.rejects(record(simple, day, { deps, backfill: { scope: employee.scope, stillAuthorized: () => {
    const result = permitted;
    permitted = false;
    return result;
  } } }), /sale-context-changed/);
  await assert.rejects(record(full, '2026-12-25', { deps, backfill: employee }), /sale-context-changed/);
  await assert.rejects(record(full, day, { deps, backfill: employee, evidenceContext: { ownerId: staff } }));
  await db.products.update(productId, { owner_id: staff });
  await assert.rejects(record(full, day, { deps, backfill: employee }), /sale-products-changed/);
  await db.products.update(productId, { owner_id: owner });
  assert.equal(await db.events.count(), 2);
  assert.deepEqual(await totals(), expected);
  const photos: string[] = [];
  const third = await record(full, day, { backfill: employee,
    evidenceContext: { ownerId: owner, marketId, capturedByStaffId: staff,
      marketRequiresEvidence: true, saleCompletedAt: new Date().toISOString() },
    deps: { isRuntimeEnqueueEnabled: () => true, createPendingEvidence: async draft => {
      photos.push(draft.sale_id);
      throw new Error('synthetic photo failure');
    }, onEvidenceError: () => {} },
  });
  assert.equal(third.evidence.status, 'failed');
  assert.deepEqual(photos, [third.dealEventId]);
  assert.equal((await db.events.get(third.dealEventId))?.actor_id, staff);
  online = true;
  assert.equal(await pushEvents(owner), 0);
  loggedIn = staff;
  assert.equal(await pushEvents(staff), 1);
  assert.equal(await pushEvents(staff), 0);
  assert.equal(sent[2], third.dealEventId);
  assert.equal(sent.length, 3);
  assert.deepEqual(await totals(), [2100, 3, 5, [[day, 3, 2100]]]);
  console.log('PASS offline backfill: 500 + 800, original actor, retry, inventory, staff, revocation and photo failure');
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  db.close();
  Reflect.deleteProperty(globalThis, 'window');
  Reflect.deleteProperty(globalThis, 'localStorage');
  mock.restoreAll();
});
