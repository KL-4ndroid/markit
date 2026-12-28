import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildTodayViewModel, getTodayMarketActionLabel } from '@/lib/home/today-view-model';
import { buildMarketDetailHref, resolveMarketDetailReturn } from '@/lib/navigation/market-detail-route';
import { resolveDealModeFlags } from '@/lib/db/hooks';
import type { Market } from '@/types/db';

import { TransactionDraftStore } from '@/lib/sales/transaction-drafts';
import { deriveRoleCapabilities } from '@/lib/permissions/role-capabilities';
import { resolveWorkspace } from '@/lib/markets/workspace-resolver';

let pass = 0;
function ok(name: string, fn: () => void) { fn(); pass++; console.log('ok -', name); }
const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const mkt = (o: Partial<Market>): Market => ({
  id: 'm1', name: '測試市集', owner_id: 'a', location: '廣場', status: 'paid',
  startDate: '2026-12-27', endDate: '2026-12-27', startTime: '10:00', endTime: '20:00',
  registrationFee: 0, boothCost: 0, createdAt: 1, updatedAt: 1, ...o,
} as Market);
// Business times in this fixture are local wall-clock values in each TZ.
const at = (s: string) => new Date(s);

// Dual entry: today & markets converge on same detail route; return whitelist.
ok('dual-entry same market href, return whitelist', () => {
  const a = buildMarketDetailHref('m1', { task: 'quick-checkout', returnTo: 'today' });
  const b = buildMarketDetailHref('m1', { returnTo: 'markets' });
  assert.ok(a.includes('m1') && b.includes('m1'));
  assert.equal(resolveMarketDetailReturn('https://evil.example').href, '/markets');
});

// Same-day multiple markets both listed, operating first.
ok('same-day two markets listed', () => {
  const vm = buildTodayViewModel([mkt({ id: 'm1' }), mkt({ id: 'm2', name: '第二攤' })], at('2026-12-27T12:00:00'));
  assert.equal(vm.todayMarkets.length, 2);
});

// Multi-day: day1 ended label is today-review, market not completed.
ok('multi-day day1 ended label, upcoming kept', () => {
  const market = mkt({ endDate: '2026-12-28', dates: ['2026-12-27', '2026-12-28'],
    operationPhase: 'closing', operationSessionDate: '2026-12-27' });
  const vm = buildTodayViewModel([market], at('2026-12-27T21:00:00'));
  assert.equal(getTodayMarketActionLabel('ended', false), '查看今日回顧');
  assert.equal(vm.primaryMarket?.sessionDate, '2026-12-27');
  assert.equal(vm.focusState, 'ended');
  assert.equal(buildTodayViewModel([market], at('2026-12-28T12:00:00')).focusState, 'operating');
});

// R01: yesterday's session must remain actionable after midnight.
ok('R01 cross-midnight session still in today view', () => {
  const vm = buildTodayViewModel([mkt({ startTime: '18:00', endTime: '02:00' })], at('2026-12-28T01:00:00'));
  assert.equal(vm.todayMarkets.length, 1, 'cross-midnight market missing from today');
  assert.equal(vm.primaryMarket?.sessionDate, '2026-12-27');
  assert.equal(vm.focusState, 'operating');
});

// Role/subscription negative: free owner label hides record entry.
ok('free owner (canRecord=false) gets view-only label', () => {
  assert.equal(getTodayMarketActionLabel('operating', false, false), '查看今日市集');
});
ok('R03 viewer cannot enter checkout, staff with deal access can', () => {
  for (const staffRole of ['viewer','operator','manager'] as const) {
    const rights = deriveRoleCapabilities({ isOwner: false, staffRole });
    const route = resolveWorkspace({ market: mkt({}), now: at('2026-12-27T12:00:00'),
      task: 'checkout', isStaff: true, staffCanRecordDeal: rights.canRecordDeal });
    assert.equal(route.taskAllowed, staffRole !== 'viewer');
    assert.equal(rights.canRecordInteraction, staffRole !== 'viewer');
  }
});

// Transaction date second arg triggers backfill (inventory not deducted) R01.
ok('date parameter stays historical, live payload does not set this parameter', () => {
  assert.equal(resolveDealModeFlags({ isBackfill: false, isManualEntry: false }, '2026-12-26').isBackfill, true);
  assert.equal(resolveDealModeFlags({ isManualEntry: false }, '2026-12-26').isBackfill, true); // legacy undefined+date
  assert.equal(resolveDealModeFlags({ isBackfill: false, isManualEntry: false }).isBackfill, false);
});

ok('R05 two drafts retain independent payment, quantity and amount', () => {
  const store = new TransactionDraftStore();
  const scope = { userId:'staff', brandId:'owner', marketId:'m1', sessionDate:'2026-12-27' };
  store.update(scope, 'products', { items:[{productId:'p',quantity:2,unitPrice:800}],paymentMethod:'card' });
  store.update(scope, 'quick', { amount:880, paymentMethod:'mobile' });
  assert.equal(store.get(scope,'products').paymentMethod,'card');
  assert.equal(store.get(scope,'products').items[0].quantity,2);
  assert.equal(store.get(scope,'quick').amount,880);
  assert.equal(store.get(scope,'quick').paymentMethod,'mobile');
  for (const key of Object.keys(scope)) assert.equal(store.isDirty({ ...scope, [key]:'other' }),false,key);
  store.clearAll();
  assert.equal(store.hasDirtyDrafts(),false);
});

// Offline/photo preservation guards exist in source (no clearing pending).
ok('photo evidence + pending sync not cleared by workspace', () => {
  const s = src('components/sales/TransactionWorkspace.tsx');
  assert.doesNotMatch(s, /indexedDB\.deleteDatabase|clearPending|deletePending/);
});

// Home fixture stub rejects writes incl. recordInteraction (R12).
ok('R12 home fixture stub has rejecting recordInteraction', () => {
  const s = src('scripts/mux-mobile-home-loading-browser.mjs');
  assert.match(s, /recordInteraction\(\)\{window\.__f\.writeAttempts\+\+;throw/);
});

console.log(`\nPhase1A baseline: ${pass} pass`);
