import assert from 'node:assert/strict';
import { resolveWorkspace, sanitizeWorkspaceTask } from '@/lib/markets/workspace-resolver';
import { buildTodayViewModel } from '@/lib/home/today-view-model';
import { buildMarketListGroups } from '@/lib/markets/market-list-view-model';
import { buildMarketDetailHref, resolveMarketDetailReturn } from '@/lib/navigation/market-detail-route';
import type { Market } from '@/types/db';

let pass = 0;
function ok(name: string, fn: () => void) { fn(); pass++; console.log('ok -', name); }
const mkt = (o: Partial<Market>): Market => ({
  id: 'm1', name: '測試市集', owner_id: 'a', location: '廣場', status: 'paid',
  startDate: '2026-12-27', endDate: '2026-12-27', startTime: '10:00', endTime: '20:00',
  registrationFee: 0, boothCost: 0, createdAt: 1, updatedAt: 1, ...o,
} as Market);
// Operating hours use the device's local wall clock. Exercise identical local
// instants regardless of the CI machine's zone.
const at = (s: string) => new Date(s);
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
  const groups = buildMarketListGroups([m], at('2026-12-28T01:00:00'));
  assert.equal(groups.active.length, 1);
  assert.equal(groups.ended.length, 0);
  assert.equal(groups.active[0].displayDate, r.sessionDate);
});
ok('one checkout intent, explicit legacy modes, staff must have the deal capability', () => {
  for (const [task, mode] of [['checkout','preferred'],['products','products'],['quick-checkout','quick']] as const) {
    const entry = { market: mkt({}), now: noon, task };
    for (const returnTo of ['markets', 'today']) {
      assert.equal(resolveWorkspace({ ...entry, returnTo, canRecord: true }).transactionMode, mode);
      assert.equal(resolveWorkspace({ ...entry, returnTo, isStaff: true, staffCanRecordDeal: true }).transactionMode, mode);
      const viewer = resolveWorkspace({ ...entry, returnTo, isStaff: true, canRecord: true });
      assert.equal(viewer.taskAllowed, false);
      assert.equal(viewer.transactionMode, undefined);
    }
  }
});
ok('first day closed manually or automatically opens today review, keeps next preparation', () => {
  for (const manual of [false,true]) {
    const m = mkt({ endDate:'2026-12-28', dates:['2026-12-27','2026-12-28'],
      ...(manual ? { operationPhase:'closing' as const, operationSessionDate:'2026-12-27' } : {}) });
    const now = at(manual ? '2026-12-27T17:00:00' : '2026-12-27T22:00:00');
    const item = buildTodayViewModel([m], now).primaryMarket!;
    assert.equal(item.phase, 'ended');
    assert.equal(item.sessionDate, '2026-12-27');
    const list = buildMarketListGroups([m], now).preparing[0];
    assert.equal(list.displayDate, '2026-12-28');
    assert.equal(list.closedSessionDate, item.sessionDate);
    const entry = { market: m, now, viewDate: item.sessionDate, task: 'day-review' };
    assert.equal(resolveWorkspace({ ...entry, canRecord:true }).zone, 'overview');
    assert.equal(resolveWorkspace({ ...entry, isStaff:true, staffCanReadSales:true }).zone, 'records');
    assert.equal(resolveWorkspace({ ...entry, isStaff:true }).taskAllowed, false);
    assert.equal(resolveWorkspace({ ...entry, canRecord:true, task: 'checkout' }).taskAllowed, false);
  }
});
ok('near-midnight early open is discoverable but cannot take a sale', () => {
  const market = mkt({ startTime: '00:20', endTime: '08:00' });
  const now = at('2026-12-26T23:50:00');
  assert.equal(buildTodayViewModel([market], now).primaryMarket?.phaseLabel, '可提前營業');
  assert.equal(resolveWorkspace({ market, now, canRecord:true, task:'checkout' }).transactionMode, undefined);
});
ok('P01 free owner: arrangement zone, quick denied, journal allowed', () => {
  const r = resolveWorkspace({ market: mkt({}), now: noon, task: 'quick-checkout', canRecord: false });
  assert.equal(r.zone, 'arrangement'); assert.equal(r.taskAllowed, false); assert.ok(r.disabledReason);
  assert.ok(resolveWorkspace({ market: mkt({}), now: noon, task: 'journal', canRecord: false }).taskAllowed);
});
ok('staff zones live/records/tasks, staff quick not judged by owner tier', () => {
  assert.equal(resolveWorkspace({ market: mkt({}), now: noon, isStaff: true }).zone, 'live');
  assert.ok(resolveWorkspace({ market: mkt({}), now: noon, task: 'quick-checkout', isStaff: true, staffCanRecordDeal:true, canRecord: false }).taskAllowed);
  assert.equal(resolveWorkspace({ market: mkt({}), now: at('2026-12-27T08:00:00'), isStaff: true }).zone, 'tasks');
});
ok('task whitelist, URL carries no transaction/auth data', () => {
  assert.equal(sanitizeWorkspaceTask('evil'), null);
  assert.equal(sanitizeWorkspaceTask('pending photos'), 'pending-photos');
  assert.equal(sanitizeWorkspaceTask('pending-photos'), 'pending-photos');
  assert.equal(resolveWorkspace({market: mkt({}), now: noon, task: 'pending-photos'}).taskAllowed, false);
  assert.equal(resolveWorkspace({market: mkt({}), now: noon, task: 'pending-photos', canOpenPhotos: true}).taskAllowed, true);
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
  assert.equal(resolveWorkspace({ market: m, now: noon, canRecord: true, task:'day-review', viewDate: '2026-12-27T10' }).taskAllowed, false);
});
ok('not-live quick denied with reason', () => {
  const r = resolveWorkspace({ market: mkt({}), now: at('2026-12-27T08:00:00'), task: 'quick-checkout', canRecord: true });
  assert.equal(r.taskAllowed, false); assert.ok(r.disabledReason);
});
console.log(`\nPhase1B workspace: ${pass} pass`);
