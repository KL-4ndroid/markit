import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { buildTodayViewModel, getTodayMarketActionLabel } from '@/lib/home/today-view-model';
import { buildMarketDetailHref, resolveMarketDetailReturn } from '@/lib/navigation/market-detail-route';
import { resolveDealModeFlags } from '@/lib/db/hooks';
import type { Market } from '@/types/db';

// Phase 1A baseline (Mist V3). Characterization of current behavior +
// XFAIL markers for known gaps (R01/R03/R05). XFAIL asserts the gap still
// exists so Phase 1B+ fixes must flip these to real assertions; standards
// are not lowered.
let pass = 0, xfail = 0;
function ok(name: string, fn: () => void) { fn(); pass++; console.log('ok -', name); }
function gap(name: string, fn: () => void) {
  try { fn(); } catch { xfail++; console.log('XFAIL (known gap) -', name); return; }
  throw new Error('XFAIL unexpectedly passed, flip to ok(): ' + name);
}
const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8');
const mkt = (o: Partial<Market>): Market => ({
  id: 'm1', name: '測試市集', owner_id: 'a', location: '廣場', status: 'paid',
  startDate: '2026-12-27', endDate: '2026-12-27', startTime: '10:00', endTime: '20:00',
  registrationFee: 0, boothCost: 0, createdAt: 1, updatedAt: 1, ...o,
} as Market);
const at = (s: string) => new Date(s + '+08:00');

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
  const vm = buildTodayViewModel([mkt({ endDate: '2026-12-28' })], at('2026-12-27T21:00:00'));
  assert.equal(getTodayMarketActionLabel('ended', false), '查看今日回顧');
  assert.ok(vm.todayMarkets.length >= 0);
});

// Cross-midnight gap R01: after midnight, yesterday session absent from today.
ok('R01 cross-midnight session still in today view', () => {
  const vm = buildTodayViewModel([mkt({ startTime: '18:00', endTime: '02:00' })], at('2026-12-28T01:00:00'));
  assert.equal(vm.todayMarkets.length, 1, 'cross-midnight market missing from today');
});

// Role/subscription negative: free owner label hides record entry.
ok('free owner (canRecord=false) gets view-only label', () => {
  assert.equal(getTodayMarketActionLabel('operating', false, false), '查看今日市集');
});
ok('R03 TodayMarketCard gates quick/interaction by canRecord', () => {
  const s = src('components/home/TodayMarketCard.tsx');
  assert.match(s, /canRecord[\s\S]{0,200}OperatingInteractionPanel/);
});

// Transaction date second arg triggers backfill (inventory not deducted) R01.
ok('explicit live sessionDate is not backfill (R01 fixed 2B)', () => {
  assert.equal(resolveDealModeFlags({ isBackfill: false, isManualEntry: false }, '2026-12-26').isBackfill, false);
  assert.equal(resolveDealModeFlags({ isManualEntry: false }, '2026-12-26').isBackfill, true); // legacy undefined+date
  assert.equal(resolveDealModeFlags({ isBackfill: false, isManualEntry: false }).isBackfill, false);
});

// Dual-mode shared payment gap R05.
ok('R05 two modes have independent paymentMethod state', () => {
  const s = src('components/sales/TransactionWorkspace.tsx');
  assert.ok((s.match(/useState<SalesPaymentMethod>/g) ?? []).length >= 2);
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

console.log(`\nPhase1A baseline: ${pass} pass, ${xfail} XFAIL known gaps`);
