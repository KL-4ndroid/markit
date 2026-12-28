import assert from 'node:assert/strict';
import { SubmissionController, UnknownResultError, pendingSyncLabel, shouldRestoreStock } from '@/lib/sales/submission-controller';
import { resolveDealModeFlags } from '@/lib/db/hooks';
let pass = 0; const ok = async (n: string, fn: () => void | Promise<void>) => { await fn(); pass++; console.log('ok -', n); };
async function main() {
await ok('T06 single in-flight submit across modes', async () => {
  const c = new SubmissionController(); let release!: () => void;
  const p = c.submit(() => new Promise<{ dealEventId: string; pendingSync: boolean }>(r => { release = () => r({ dealEventId: 'e1', pendingSync: true }); }));
  await assert.rejects(c.submit(async () => ({ dealEventId: 'e2', pendingSync: true })), /submit-in-progress/);
  release(); assert.equal((await p).dealEventId, 'e1');
});
await ok('T06 locks before async role revalidation, releases on rejection', async () => {
  const c = new SubmissionController(); let calls = 0;
  const record = async () => ({dealEventId: String(++calls), pendingSync: true});
  const gate = { revalidate: async () => true };
  const results = await Promise.allSettled([c.submit(record, gate), c.submit(record, gate)]);
  assert.deepEqual(results.map(x => x.status), ['fulfilled', 'rejected']);
  assert.equal(calls, 1);
  await assert.rejects(c.submit(record, { revalidate: async () => { throw Error('denied'); } }), /denied/);
  assert.equal(c.isLocked, false);
  assert.equal(calls, 1);
});
await ok('T07 uncertainty is scoped, lookup failure cannot permit a duplicate', async () => {
  const c = new SubmissionController();
  await assert.rejects(c.submit(async () => { throw new UnknownResultError('original'); }, {scopeKey:'u1'}));
  assert.equal(c.isUnresolvedFor('u1'), true);
  assert.equal(c.isUnresolvedFor('u2'), false);
  assert.equal(await c.verify(async () => { throw Error('unreadable'); }), 'still-unknown');
  assert.equal(c.isLocked, true);
  assert.equal(await c.verify(async id => {assert.equal(id, 'original'); return false;}), 'not-recorded');
  assert.equal(c.isLocked, false);
});
await ok('T07 unknown locks, verify by dealEventId, no re-record; same amount distinct IDs ok', async () => {
  const c = new SubmissionController();
  await assert.rejects(c.submit(async () => { throw new UnknownResultError('e-880-a'); }), /unknown/);
  assert.equal(c.unknownDealEventId, 'e-880-a');
  await assert.rejects(c.submit(async () => ({ dealEventId: 'e-880-b', pendingSync: true })), /in-progress/);
  assert.equal(await c.verify(async id => id === 'e-880-a'), 'recorded');
  const c2 = new SubmissionController();
  await assert.rejects(c2.submit(async () => { throw new UnknownResultError(); }), /unknown/);
  assert.equal(await c2.verify(async () => true), 'still-unknown'); // no ID: stay locked
  const c3 = new SubmissionController();
  await assert.rejects(c3.submit(async () => { throw new Error('rejected-before-write'); }));
  assert.equal(c3.isLocked, false); // known failure retryable
});
await ok('T07 retained unknown lock does not expose data to another cashier', async () => {
  const c = new SubmissionController();
  c.activateWorkspace('A');
  await assert.rejects(c.submit(async () => { throw new UnknownResultError('a1'); }, {scopeKey:'A-quick'}));
  c.activateWorkspace('B');
  assert.equal(c.isLocked, false);
  assert.equal(c.unknownDealEventId, null);
  await c.submit(async () => ({dealEventId:'b1', pendingSync:true}));
  c.activateWorkspace('A');
  assert.equal(c.isUnresolvedFor('A-quick'), true);
  assert.equal(await c.verify(async id => id === 'a1'), 'recorded');
  c.activateWorkspace('B'); c.activateWorkspace('A');
  assert.equal(c.isLocked, false);
});
await ok('T08/T10 live sessionDate not backfill; explicit backfill preserved; legacy date-only backfill', () => {
  assert.deepEqual(resolveDealModeFlags({ isBackfill: false, isManualEntry: false }, '2026-12-26'), { isBackfill: true, isManualEntry: false });
  assert.deepEqual(resolveDealModeFlags({ isBackfill: false, isManualEntry: false }), { isBackfill: false, isManualEntry: false });
  assert.deepEqual(resolveDealModeFlags({ isBackfill: true, isManualEntry: false }, '2026-12-20'), { isBackfill: true, isManualEntry: false });
  assert.deepEqual(resolveDealModeFlags({ isManualEntry: true }, '2026-12-20'), { isBackfill: true, isManualEntry: true });
});
await ok('T11 deletion restores only originally-deducted finite stock', () => {
  assert.equal(shouldRestoreStock({ canDetermineBackfill: true, wasBackfill: false, stock: 3 }), true);
  assert.equal(shouldRestoreStock({ canDetermineBackfill: true, wasBackfill: true, stock: 3 }), false);
  assert.equal(shouldRestoreStock({ canDetermineBackfill: false, wasBackfill: false, stock: 3 }), false);
  assert.equal(shouldRestoreStock({ canDetermineBackfill: true, wasBackfill: false, unlimitedStock: true, stock: 3 }), false);
});
await ok('T12/O02 session revalidation blocks write when expired/revoked', async () => {
  const c = new SubmissionController(); let wrote = false;
  await assert.rejects(c.submit(async () => { wrote = true; return { dealEventId: 'x', pendingSync: true }; },
    { revalidate: () => false }), /revalidation/);
  assert.equal(wrote, false);
});
await ok('O01/O05 pending-sync label distinct, never fake recorded', () => {
  assert.equal(pendingSyncLabel({ dealEventId: 'e', pendingSync: true }, true), '本機已記 · 待同步');
  assert.equal(pendingSyncLabel({ dealEventId: 'e', pendingSync: false }, false), '本機已記 · 待同步');
  assert.equal(pendingSyncLabel(null, true), '');
});
await ok('O03/O04 photo retry isolated: only photo fn runs with original ID', async () => {
  const c = new SubmissionController(); const calls: string[] = [];
  await c.retryPhotoOnly('e1', async id => { calls.push(`photo:${id}`); });
  assert.deepEqual(calls, ['photo:e1']);
  await assert.rejects(c.retryPhotoOnly('', async () => {}), /deal-event-id/);
});
await ok('O06 recorded outcome retained for replay comparison by ID', async () => {
  const c = new SubmissionController();
  const o = await c.submit(async () => ({ dealEventId: 'e9', pendingSync: true }));
  assert.equal(c.outcome?.dealEventId, o.dealEventId);
});
console.log(`PASS mist-v3 phase2b (${pass})`);
}
main();
