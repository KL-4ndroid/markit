import assert from 'node:assert/strict';
import { resolveWorkspace, sanitizeWorkspaceTask } from '@/lib/markets/workspace-resolver';
import { buildTodayViewModel } from '@/lib/home/today-view-model';
import { buildMarketDetailHref, resolveMarketDetailReturn } from '@/lib/navigation/market-detail-route';
import type { Market } from '@/types/db';

let pass = 0;
function ok(name: string, fn: () => void) { fn(); pass++; console.log('ok -', name); }
const mkt = (o: Partial<Market>): Market => ({
  id: 'm1', name: '測試市集', owner_id: 'a', location: '廣場', status: 'paid',
  startDate: '2026-12-27', endDate: '2026-12-27', startTime: '10:00', endTime: '20:00',
  registrationFee: 0, boothCost: 0, createdAt: 1, updatedAt: 1, ...o,
} as Market);
const at = (s: string) => new Date(s + '+08:00');
const noon = at('2026-12-27T12:00:00');

ok('A01 dual entry same resolution', () => {
  const a = resolveWorkspace({ market: mkt({}), now: noon, task: 'quick-checkout', returnTo: 'today', canRecord: true });
  const b = resolveWorkspace({ market: mkt({}), now: noon, task: 'quick-checkout', returnTo: 'markets', canRecord: true });
  assert.equal(a.sessionDate, b.sessionDate); assert.equal(a.zone, 'live'); assert.ok(a.taskAllowed);
  assert.equal(a.safeReturn.href, '/'); assert.equal(b.safeReturn.href, '/markets');
});
ok('R01 cross-midnight sessionDate is business day, today includes it', () => {
  const m = mkt({ startTime: '18:00', endTime: '02:00' });
  const r = resolveWorkspace({ market: m, now: at('2026-12-28T01:00:00'), canRecord: true });
  assert.equal(r.sessionDate, '2026-12-27'); assert.equal(r.zone, 'live');
  const vm = buildTodayViewModel([m], at('2026-12-28T01:00:00'));
  assert.equal(vm.todayMarkets.length, 1); assert.equal(vm.todayMarkets[0].sessionDate, '2026-12-27');
  assert.equal(vm.todayMarkets[0].phase, 'operating');
});
ok('P01 free owner: arrangement zone, quick denied, journal allowed', () => {
  const r = resolveWorkspace({ market: mkt({}), now: noon, task: 'quick-checkout', canRecord: false });
  assert.equal(r.zone, 'arrangement'); assert.equal(r.taskAllowed, false); assert.ok(r.disabledReason);
  assert.ok(resolveWorkspace({ market: mkt({}), now: noon, task: 'journal', canRecord: false }).taskAllowed);
});
ok('staff zones live/records/tasks, staff quick not judged by owner tier', () => {
  assert.equal(resolveWorkspace({ market: mkt({}), now: noon, isStaff: true }).zone, 'live');
  assert.ok(resolveWorkspace({ market: mkt({}), now: noon, task: 'quick-checkout', isStaff: true, canRecord: false }).taskAllowed);
  assert.equal(resolveWorkspace({ market: mkt({}), now: at('2026-12-27T08:00:00'), isStaff: true }).zone, 'tasks');
});
ok('task whitelist, URL carries no transaction/auth data', () => {
  assert.equal(sanitizeWorkspaceTask('evil'), null);
  assert.ok(!buildMarketDetailHref('m1', { task: 'amount=999' }).includes('999'));
  assert.ok(buildMarketDetailHref('m1', { task: 'quick-checkout', returnTo: 'products' }).includes('returnTo=products'));
});
ok('nested returns whitelist incl products/account/analytics/journals', () => {
  assert.equal(resolveMarketDetailReturn('products').href, '/products');
  assert.equal(resolveMarketDetailReturn('account').href, '/settings/account');
  assert.equal(resolveMarketDetailReturn('https://evil.example').href, '/markets');
});
ok('viewDate must belong to market, never becomes sessionDate', () => {
  const m = mkt({ endDate: '2026-12-28' });
  assert.equal(resolveWorkspace({ market: m, now: noon, canRecord: true, viewDate: '2026-12-28' }).viewDate, '2026-12-28');
  assert.equal(resolveWorkspace({ market: m, now: noon, canRecord: true, viewDate: '2027-01-01' }).viewDate, null);
});
ok('not-live quick denied with reason', () => {
  const r = resolveWorkspace({ market: mkt({}), now: at('2026-12-27T08:00:00'), task: 'quick-checkout', canRecord: true });
  assert.equal(r.taskAllowed, false); assert.ok(r.disabledReason);
});
console.log(`\nPhase1B workspace: ${pass} pass`);
