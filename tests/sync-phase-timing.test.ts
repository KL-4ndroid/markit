import assert from 'node:assert/strict';
import { startSyncPhase } from '../lib/sync/sync-phase-timing';

const name = 'markit.sync.owner.event-page';
performance.clearMeasures(name);
try {
  const finish = startSyncPhase('owner.event-page');
  finish(7);
  finish(99);
  const entries = performance.getEntriesByName(name, 'measure') as PerformanceMeasure[];
  assert.equal(entries.length, 1);
  assert.ok(entries[0].duration >= 0);
  assert.deepEqual(entries[0].detail, { rowCount: 7 });
  for (let i = 0; i < 70; i++) startSyncPhase('owner.event-page')(-1);
  const bounded = performance.getEntriesByName(name, 'measure') as PerformanceMeasure[];
  assert.ok(bounded.length > 0 && bounded.length <= 64);
  assert.equal(bounded.at(-1)?.detail, null);
} finally {
  performance.clearMeasures(name);
}
console.log('PASS local sync timing, row count only, idempotence and bounded entries');

// Distinct guards retain their own timing across interleaved asynchronous work.
import { associateSyncTiming, timingForSyncGuard, type SyncTiming } from '../lib/sync/sync-phase-timing';
const guardA = () => {};
const guardB = () => {};
const calls: string[] = [];
const timingA: SyncTiming = phase => () => { calls.push(`A:${phase}`); };
const timingB: SyncTiming = phase => () => { calls.push(`B:${phase}`); };
associateSyncTiming(guardA, timingA);
const finishA = timingForSyncGuard(guardA)('sync.pull');
associateSyncTiming(guardB, timingB);
timingForSyncGuard(guardB)('sync.pull')();
finishA();
assert.deepEqual(calls, ['B:sync.pull', 'A:sync.pull']);
assert.equal(timingForSyncGuard(() => {}), startSyncPhase);
assert.equal(timingForSyncGuard(guardA), timingA);
console.log('PASS guard timing isolation and unbound fallback');
