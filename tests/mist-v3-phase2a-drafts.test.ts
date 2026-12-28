import assert from 'node:assert/strict';
import { TransactionDraftStore, parseModePreference, preferenceKey } from '@/lib/sales/transaction-drafts';
let pass = 0; const ok = async (n: string, fn: () => void | Promise<void>) => { await fn(); pass++; console.log('ok -', n); };
const scope = { userId: 'u1', brandId: 'b1', marketId: 'm1', sessionDate: '2026-12-27' };
async function main() {
await ok('T01 default quick, bad preference falls back quick', () => {
  assert.equal(parseModePreference(undefined), 'quick');
  assert.equal(parseModePreference('garbage'), 'quick');
  assert.equal(parseModePreference('products'), 'products');
  assert.ok(preferenceKey('u1', 'b1', 'd1').includes('u1|b1|d1'));
});
await ok('T02/T04 two drafts independent payment/items/amount', () => {
  const s = new TransactionDraftStore();
  s.update(scope, 'products', { items: [{ productId: 'x', quantity: 2 }], paymentMethod: 'card' });
  s.update(scope, 'quick', { amount: 880, paymentMethod: 'mobile' });
  assert.equal(s.get(scope, 'products').paymentMethod, 'card');
  assert.equal(s.get(scope, 'products').items[0].quantity, 2);
  assert.equal(s.get(scope, 'quick').amount, 880);
});
await ok('T03 success clears only submitted draft', async () => {
  const s = new TransactionDraftStore();
  s.update(scope, 'products', { items: [{ productId: 'x', quantity: 2 }], paymentMethod: 'card' });
  s.update(scope, 'quick', { amount: 880, paymentMethod: 'mobile' });
  await s.submit(scope, 'quick', async () => 'deal1');
  assert.equal(s.get(scope, 'quick').amount, null);
  assert.equal(s.get(scope, 'products').items.length, 1);
  assert.equal(s.get(scope, 'products').paymentMethod, 'card');
});
await ok('T05 price-lookup return keeps draft (no clear on switch)', () => {
  const s = new TransactionDraftStore();
  s.update(scope, 'products', { items: [{ productId: 'x', quantity: 1, unitPrice: 800 }] });
  assert.equal(s.get(scope, 'products').items[0].unitPrice, 800);
  assert.equal(s.isDirty(scope), true);
});
await ok('submit lock rejects double submit, failure retains', async () => {
  const s = new TransactionDraftStore();
  s.update(scope, 'quick', { amount: 100 });
  const p = s.submit(scope, 'quick', async () => { throw new Error('rejected'); }).catch(e => e);
  await assert.rejects(s.submit(scope, 'products', async () => 1), /submit-in-progress/);
  await p;
  assert.equal(s.get(scope, 'quick').amount, 100);
  assert.equal(s.get(scope, 'quick').error, 'rejected');
});
await ok('T09 observable snapshots and sign-out cleanup', async () => {
  const s = new TransactionDraftStore();
  const initial = s.get(scope, 'quick');
  let updates = 0;
  const stop = s.subscribe(() => updates++);
  s.update(scope, 'quick', { amount: 800, note: 'A' });
  assert.equal(initial.amount, null);
  assert.equal(s.hasDirtyDrafts(), true);
  const pending = s.submit(scope, 'quick', async () => { throw Error('old user'); });
  s.clearAll();
  await assert.rejects(pending);
  assert.equal(s.hasDirtyDrafts(), false);
  assert.deepEqual(s.get(scope, 'quick'), initial);
  assert.equal(updates, 2);
  stop();
});
await ok('T09 scope isolation user/brand/market/date', () => {
  const s = new TransactionDraftStore();
  s.update(scope, 'quick', { amount: 880 });
  assert.equal(s.get({ ...scope, userId: 'u2' }, 'quick').amount, null);
  assert.equal(s.get({ ...scope, brandId: 'b2' }, 'quick').amount, null);
  assert.equal(s.get({ ...scope, marketId: 'm2' }, 'quick').amount, null);
  assert.equal(s.get({ ...scope, sessionDate: '2026-12-28' }, 'quick').amount, null);
});
console.log(`\nPhase2A drafts: ${pass} pass`);
}
main().catch(e=>{console.error(e);process.exit(1)});
