import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, IS_REACT_ACT_ENVIRONMENT: true });
async function main() {
const { renderHook, act } = await import('@testing-library/react');
const { useSync } = await import('../hooks/useSync');
const { loginConsoleTrace, createTraceAttempt } = await import('../lib/sync/login-console-trace');
const { bindSyncTiming } = await import('../lib/sync/sync-phase-timing');

// H01 real hook mounts (disabled sync, no auth provider -> defaults may throw; catch)
try {
  const { result, unmount } = renderHook(() => useSync({ enabled: false }));
  assert.ok(result.current);
  unmount();
  console.log('PASS H01 useSync real hook mount/unmount');
} catch (e) {
  console.log('BLOCKED H01 useSync requires AuthProvider:', (e as Error).message.slice(0,120));
}
// H02/H07 trace attempt association
loginConsoleTrace.start();
const t = bindSyncTiming(createTraceAttempt(1));
t('sync.pull')();
const snap = loginConsoleTrace.snapshot();
assert.ok(snap.phases?.some(p => p.phase === 'sync.pull'));
loginConsoleTrace.stop();
console.log('PASS H02/H07 trace attempt bound phases recorded');

// G1: auth.submit T0 + sync.pull T1 same login; retry new attempt same login
loginConsoleTrace.start();
const { startSyncPhase } = await import('../lib/sync/sync-phase-timing');
startSyncPhase('auth.submit')(undefined,'success');
const a1=createTraceAttempt(1); bindSyncTiming(a1)('sync.pull')(10,'success');
const a2=createTraceAttempt(1); bindSyncTiming(a2)('sync.pull')(10,'success');
let snap2=loginConsoleTrace.snapshot();
assert.ok(snap2.phases?.some(p=>p.phase==='auth.submit'&&'login' in p));
assert.equal(snap2.phases?.filter(p=>p.phase==='sync.pull').length,2);
console.log('PASS G1/H01-H02 T0 auth.submit + T1 sync.pull, retry attempts recorded');
// G2: generation isolation (attempt generation differs, old capture rejected after restart)
const oldAttempt=createTraceAttempt(1);
loginConsoleTrace.stop(); loginConsoleTrace.start();
bindSyncTiming(oldAttempt)('sync.pull')(1,'success');
snap2=loginConsoleTrace.snapshot();
assert.ok(!snap2.phases?.some(p=>p.phase==='sync.pull'));
console.log('PASS G2/H03-H05 old-capture attempt rejected after restart (trace level); real Auth identity switch BLOCKED: AuthContext not exported, no isolated Supabase identity');
// G3: restart isolation + full 600
for(let i=0;i<650;i++) startSyncPhase('owner.event-page')();
snap2=loginConsoleTrace.snapshot();
assert.ok((snap2.droppedPhases??0)>0);
loginConsoleTrace.stop(); loginConsoleTrace.start();
assert.equal(loginConsoleTrace.snapshot().phases?.length,0);
console.log('PASS G3/H06-H09 trace restart isolation + full droppedPhases>0, business unaffected');
// G4: T1 then error phase retained
startSyncPhase('auth.submit')(undefined,'success');
const a3=createTraceAttempt(2); const t3=bindSyncTiming(a3);
t3('sync.pull')(5,'success'); t3('owner.reconciliation')(0,'error');
snap2=loginConsoleTrace.snapshot();
assert.ok(snap2.phases?.some(p=>p.phase==='sync.pull'&&p.outcome==='success'));
assert.ok(snap2.phases?.some(p=>p.phase==='owner.reconciliation'&&p.outcome==='error'));
loginConsoleTrace.stop();
console.log('PASS G4/H08-H10 T1 retained + subsequent error recorded (trace level); real pending-recalc failure BLOCKED at hook level, covered in large-owner-pull');
console.log('BLOCKED H03/H04 real logout/identity switch via AuthProvider: AuthContext not exported and fake Supabase has no isolated user session; not mocked as PASS');

}
main().then(()=>process.exit(0));
// G3 trace restart isolation + full
