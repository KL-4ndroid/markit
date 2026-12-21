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
