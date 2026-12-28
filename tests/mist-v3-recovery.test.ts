import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { db } from '@/lib/db';
import { supabase } from '@/lib/supabase/client';
import { recordEvent } from '@/lib/db/events';
import { recordDeal } from '@/lib/db/hooks';
import { prepareSaleWriter, lookupSale, settlePending, verifyPending } from '@/lib/sales/live-sale-checks';
import { assertLiveAmount } from '@/lib/sales/live-sale-amount';
import { saleWorkspace, TransactionDraftStore } from '@/lib/sales/transaction-drafts';
import { SubmissionController, UnknownResultError } from '@/lib/sales/submission-controller';
import { pendingForCashier, putPending, readPending } from '@/lib/platform/pending-sale';
import { assertFreshStaffCapability } from '@/lib/permissions/role-freshness';
import { sameCloudDeal } from '@/lib/sync/deal-identity';
import { bindEventActor } from '@/lib/sync/event-sync-service';
import { syncEventsToIndexedDB } from '@/lib/sync/local-cache-writer';

const day = '2026-12-26';
const owner = '11111111-1111-4111-8111-111111111111';
const marketId = '22222222-2222-4222-8222-222222222222';
const productId = '33333333-3333-4333-8333-333333333333';
const scope = { userId: owner, brandId: owner, marketId, sessionDate: day };
const nextDay = { ...scope, sessionDate: '2026-12-27' };
const item = { productId, quantity: 1, price: 800 };
const order = { marketId, dealDate: day, items: [item], totalAmount: 800, paymentMethod: 'card' as const };
const active = () => true;
const local = new Map<string, string>();
const storage = {
  get length() { return local.size; },
  key: (i: number) => [...local.keys()][i],
  setItem: (k: string, v: string) => { local.set(k, v); },
  getItem: (k: string) => local.get(k) ?? null,
  removeItem: (k: string) => local.delete(k),
};

async function run() {
  assert.match(indexedDB.constructor.name, /FDBFactory/);
  globalThis.fetch = async () => { throw new Error('network forbidden'); };
  mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 27, 0, 30).getTime() });
  await db.open();
  Object.defineProperty(globalThis, 'window', {
    configurable: true, value: Object.assign(new EventTarget(), { localStorage: storage }),
  });
  let offline = false;
  mock.method(supabase.auth, 'getUser', async () => {
    if (offline) throw new TypeError('offline');
    return { data: { user: null }, error: { name: 'AuthSessionMissingError' } };
  });
  await db.markets.add({ id: marketId, owner_id: owner, name: '夜市', location: '測試', status: 'paid',
    dates: [day], startDate: day, endDate: day, operatingStartTime: '22:00', operatingEndTime: '02:00',
    registrationFee: 0, boothCost: 0, createdAt: 1, updatedAt: 1 });
  await db.products.add({ id: productId, owner_id: owner, name: '樣品', category: 'handmade', price: 800,
    cost: 100, stock: 5, totalSold: 0, unlimitedStock: false, isActive: true, createdAt: 1, updatedAt: 1 });
  for (const [price, quantity, total] of [[1.5, 2, 3], [2, 1.5, 3], [-1, 1, 0], [1, 1, 99],
    [Number.MAX_SAFE_INTEGER, 2, Number.MAX_SAFE_INTEGER * 2], [0, 0, 0]]) {
    assert.throws(() => assertLiveAmount(false, [{ price, quantity }], total));
  }
  assertLiveAmount(false, [{ price: 0, quantity: 1 }], 0);
  assert.throws(() => assertLiveAmount(true, [], 0));
  assert.throws(() => assertLiveAmount(false, [{ price: Number.MAX_SAFE_INTEGER, quantity: 1 }, item], 800));
  await assert.rejects(prepareSaleWriter(scope, active, 'products').writer(order), /sale-context-changed/);
  assert.equal(local.size, 0);
  offline = true;
  await assert.rejects(prepareSaleWriter(scope, active, 'products').writer({ ...order, totalAmount: 799 }));
  assert.equal(local.size, 0);
  const first = prepareSaleWriter(scope, active, 'products');
  const other = prepareSaleWriter(scope, active, 'products');
  const results = await Promise.allSettled([first.writer(order), other.writer(order)]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  const pending = readPending(scope)!;
  assert.equal(pending.phase, 'committing');
  assert.equal(pending.mode, 'products');
  assert.equal(pending.version, 1);
  assert.deepEqual(Object.keys(pending).sort(), ['createdAt', 'eventId', 'mode', 'phase', 'scope', 'updatedAt', 'version']);
  assert.equal(pendingForCashier('another', owner), '[]');
  assert.equal(pendingForCashier(owner, 'another'), '[]');
  assert.equal(readPending(nextDay), null);
  assert.equal(await db.events.count(), 1);
  assert.equal((await db.products.get(productId))?.stock, 4);
  const event = (await db.events.get(pending.eventId))!;
  assert.equal(event.actor_id, owner);
  await assert.rejects(bindEventActor(event.id!, 'another'));
  await assert.rejects(lookupSale(nextDay, pending.eventId));
  await assert.rejects(verifyPending(scope, pending.eventId, () => false));
  await assert.rejects(verifyPending({ ...scope, userId: 'another' }, pending.eventId, active));
  assert.equal(await settlePending(scope, 'wrong', active, 'cancel'), false);
  assert.equal(await settlePending(scope, pending.eventId, active, 'cancel'), false);
  await db.events.delete(pending.eventId);
  await assert.rejects(verifyPending(scope, pending.eventId, active), UnknownResultError);
  assert.deepEqual(readPending(scope), pending, 'a cache miss is not proof of absence');
  await db.events.add(event);
  db.close();
  await db.open();
  assert.equal((await verifyPending(scope, pending.eventId, active))?.totalAmount, 800);
  assert.equal(local.size, 0);
  assert.equal((await db.products.get(productId))?.stock, 4);
  const late = prepareSaleWriter(scope, active);
  putPending(scope, late.eventId, 'products', 'prepared');
  assert.equal(await verifyPending(scope, late.eventId, active), null);
  await assert.rejects(recordDeal(order, undefined, {
    scope, stillAuthorized: active, eventId: late.eventId, recoveryMode: 'products',
  }), /sale-marker-conflict/);
  assert.equal(await db.events.count(), 1);
  assert.equal((await db.products.get(productId))?.stock, 4);
  assert.equal((await db.markets.get(marketId))?.totalRevenue, 800);
  assert.equal((await db.dailyStats.toArray())[0].dealCount, 1);
  const save = storage.setItem;
  storage.setItem = (k, v) => {
    if (JSON.parse(v).phase === 'committing') throw new Error('QuotaExceededError');
    save(k, v);
  };
  await assert.rejects(prepareSaleWriter(scope, active, 'products').writer(order), /QuotaExceededError/);
  assert.equal(local.size, 0);
  assert.equal((await db.products.get(productId))?.stock, 4);
  assert.equal((await db.markets.get(marketId))?.totalRevenue, 800);
  storage.setItem = () => { throw new Error('QuotaExceededError'); };
  await assert.rejects(prepareSaleWriter(scope, active, 'products').writer(order), /QuotaExceededError/);
  storage.setItem = save;
  assert.equal(await db.events.count(), 1);
  const cloud = { ...event, timestamp: new Date(event.timestamp).toISOString(), payload: JSON.parse(JSON.stringify(event.payload)) };
  assert.equal(sameCloudDeal(event, cloud), true);
  for (const patch of [{ actor_id: 'another' }, { market_id: 'another' }, { id: 'another' },
    { timestamp: 'invalid' }, { payload: { ...cloud.payload, totalAmount: 801 } }]) {
    assert.equal(sameCloudDeal(event, { ...cloud, ...patch }), false);
  }
  await syncEventsToIndexedDB([{ ...cloud, actor_id: 'another' }], 3);
  assert.equal((await db.events.get(event.id!))?.sync_status, 'local_only');
  await syncEventsToIndexedDB([cloud, { ...cloud, id: late.eventId }, { ...cloud, id: late.eventId }], 3);
  assert.equal(await db.events.count(), 2, 'equal-value distinct IDs must both count');
  assert.equal((await db.markets.get(marketId))?.totalRevenue, 1600);
  assert.equal((await db.products.get(productId))?.stock, 3);

  const staff = { userId: 'staff', eventType: 'deal_closed' as const, liveBrandId: owner };
  const cached = (ownerId: string, staffRole: string, age = 0) => JSON.stringify({
    userId: 'staff', timestamp: Date.now() - age, role: { ownerId, isStaff: true, staffRole },
  });
  for (const rawCache of [null, cached('other', 'operator'), cached(owner, 'viewer'), cached(owner, 'operator', 180001)]) {
    assert.throws(() => assertFreshStaffCapability({ ...staff, rawCache }));
  }
  assertFreshStaffCapability({ ...staff, rawCache: cached(owner, 'operator') });

  const drafts = new TransactionDraftStore();
  drafts.bindSession(owner, { brandId: owner, canRecord: true });
  drafts.update(scope, 'quick', { amount: 300 });
  drafts.bindSession(owner);
  assert.equal(drafts.hasDirtyDrafts(), true);
  drafts.bindSession(owner, { brandId: 'changed', canRecord: true });
  assert.equal(drafts.hasDirtyDrafts(), false);
  drafts.update(scope, 'quick', { amount: 400 });
  drafts.confirmOriginal(scope, 'quick', pending.eventId);
  assert.equal(drafts.get(scope, 'quick').amount, 400);
  drafts.bindSession();
  assert.equal(drafts.hasDirtyDrafts(), false);
  const controller = new SubmissionController();
  const a = saleWorkspace(scope), b = saleWorkspace(nextDay);
  controller.activateWorkspace(a);
  controller.restore(a, a + 'products', pending.eventId);
  let resolve!: (v: boolean) => void;
  const stale = controller.verify(() => new Promise<boolean>(done => { resolve = done; }));
  controller.activateWorkspace(b);
  assert.equal(controller.isLocked, false);
  assert.equal(controller.isLockedFor(a), true);
  controller.activateWorkspace(a);
  resolve(true);
  assert.equal(await stale, 'still-unknown');
  assert.equal(controller.unknownDealEventId, pending.eventId);
  assert.equal(await controller.verify(async id => id === pending.eventId), 'recorded');

  const original = await recordEvent('interaction_recorded', { market_id: marketId, type: 'touch' });
  const firstDate = new Date();
  mock.timers.setTime(firstDate.getTime() + 86400000);
  await recordEvent('interaction_recorded', { market_id: marketId, type: 'touch' });
  await recordEvent('interaction_deleted', { market_id: marketId, eventId: original, interactionType: 'touch' });
  assert.deepEqual((await db.dailyStats.toArray()).filter(s => s.date !== day)
    .map(s => [s.date, s.touchCount]).sort(), [['2026-12-27', 0], ['2026-12-28', 1]]);
  const before = await db.events.count();
  await assert.rejects(recordEvent('market_updated', { market_id: productId, updates: { notes: 'missing' } }), /Market not found/);
  await syncEventsToIndexedDB([{ ...cloud, id: 'missing-market', type: 'market_updated',
    market_id: productId, payload: { market_id: productId, updates: { notes: 'missing' } } }], 3);
  assert.equal(await db.events.get('missing-market'), undefined);
  assert.equal(await db.events.count(), before);
  console.log('PASS recovery, late writer rollback, identity, replay, draft isolation and cross-day correction');
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  db.close();
  Reflect.deleteProperty(globalThis, 'window');
  mock.restoreAll();
  mock.timers.reset();
});
