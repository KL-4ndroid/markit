import assert from 'node:assert/strict';
import { classifyTraceResource, loginConsoleTrace } from '../lib/sync/login-console-trace';
import { startSyncPhase } from '../lib/sync/sync-phase-timing';

assert.equal(classifyTraceResource('https://example.com/rest/v1/owner_accessible_events?token=SECRET&user_id=PRIVATE'), 'rest.owner_accessible_events');
assert.equal(classifyTraceResource('https://example.com/rest/v1/PRIVATE'), 'other');
assert.equal(classifyTraceResource('https://example.com/auth/v1/token?password=SECRET'), 'auth.token');
assert.equal(classifyTraceResource('https://example.com/api/PRIVATE?secret=SECRET'), 'app.api');
assert.equal(classifyTraceResource('PRIVATE'), 'other');
assert.equal(JSON.parse(loginConsoleTrace.report()).error, 'not_started');
const oldLog = console.log, oldInfo = console.info;
try {
  console.log = () => {}; console.info = () => {};
  loginConsoleTrace.start();
  const old = startSyncPhase('owner.event-page');
  loginConsoleTrace.start();
  old(999, 'success');
  const finish = startSyncPhase('owner.event-page');
  finish(12, 'success'); finish(999, 'error');
  startSyncPhase('sync.attempt');
  const report = JSON.parse(loginConsoleTrace.report());
  assert.equal(report.phases.length, 2, 'old captures cannot append to a new capture');
  assert.equal(report.phases[0].rowCount, 12);
  assert.equal(report.phases[0].outcome, 'success');
  assert.equal(report.phases[1].outcome, 'unfinished');
  assert.equal(report.phases[1].endMs, null);
  assert.doesNotMatch(JSON.stringify(report), /SECRET|PRIVATE/);
  for (let i = 0; i < 610; i++) startSyncPhase('owner.event-page')();
  const stopped = JSON.parse(loginConsoleTrace.stop());
  assert.equal(stopped.capture, 'stopped');
  assert.equal(stopped.phases.length, 600);
  assert.equal(stopped.droppedPhases, 12);
  startSyncPhase('auth.sign-in')();
  assert.equal(JSON.parse(loginConsoleTrace.report()).phases.length, 600);
} finally { console.log = oldLog; console.info = oldInfo; }
console.log('PASS console login trace: allowlisted resource labels, capture isolation, unfinished stages and bounded memory');
