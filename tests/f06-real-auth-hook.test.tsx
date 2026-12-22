import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '');
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname), 'Isolated loopback Supabase required');
assert.ok(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, 'Isolated public key required');
assert.ok(process.env.PAID_OWNER_PW && process.env.SECOND_OWNER_PW, 'Synthetic owner passwords required');
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
Object.defineProperty(dom.window.navigator, 'onLine', { value: true, configurable: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, localStorage: dom.window.localStorage, sessionStorage: dom.window.sessionStorage, IS_REACT_ACT_ENVIRONMENT: true });
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
async function main() {
  const fakeIdb: any = await import('fake-indexeddb'); (globalThis as any).indexedDB = fakeIdb.indexedDB; (globalThis as any).IDBKeyRange = fakeIdb.IDBKeyRange; (window as any).indexedDB = fakeIdb.indexedDB; (window as any).IDBKeyRange = fakeIdb.IDBKeyRange;
  const Module = (await import('node:module')).default as any;
  const origLoad = Module._load;
  Module._load = function (req: string, ...a: any[]) {
    if (req === 'next/navigation') return { useRouter: () => ({ push(){}, replace(){}, refresh(){}, back(){} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() };
    return origLoad.call(this, req, ...a);
  };
  const React = (await import('react')).default;
  const { renderHook, act, waitFor } = await import('@testing-library/react');
  const { AuthProvider, useAuth } = await import('../lib/supabase/auth-context');
  const { useSync } = await import('../hooks/useSync');
  const { loginConsoleTrace } = await import('../lib/sync/login-console-trace');
  const { supabase } = await import('../lib/supabase/client');
  const { getLocalPendingWriteReport } = await import('../lib/sync/local-pending-write-report');
  const wrapper = ({ children }: any) => React.createElement(AuthProvider, null, children);
  loginConsoleTrace.start();
  const { result, unmount } = renderHook(() => ({ auth: useAuth(), sync: useSync({ enabled: true }) }), { wrapper });
  await act(async () => { await new Promise(r => setTimeout(r, 500)); });
  const login = async (email: string, pw: string) => {
    let err: any;
    await act(async () => { const r = await supabase.auth.signInWithPassword({ email, password: pw }); err = r.error; await new Promise(r2 => setTimeout(r2, 2500)); });
    return err;
  };
  const waitSyncSettled = async (label: string) => { const deadline = Date.now() + 60000; let stable = 0; let last = ''; while (Date.now() < deadline) { const report = await getLocalPendingWriteReport(); const s: any = result.current.sync; last = 'status=' + s.status + ' pendingCount=' + s.pendingCount + ' isClean=' + report.isClean + ' blocking=' + JSON.stringify(report.blockingReasonCodes) + ' report=' + JSON.stringify(report); if (s.status === 'error') throw new Error('sync error before ' + label + ': ' + last); if (s.status === 'success' && s.pendingCount === 0 && report.isClean) { stable += 1; if (stable >= 3) { console.log('PASS sync settled before ' + label + ': ' + last); return; } } else { stable = 0; if ((s.status === 'idle' || s.status === 'offline') && s.syncNow) await act(async () => { await s.syncNow(); }); } await act(async () => { await new Promise(r => setTimeout(r, 250)); }); } throw new Error('sync did not settle before ' + label + ' within 60s: ' + last); };
  // H01/H02 real login
  let err = await login('paid-owner@local.test', process.env.PAID_OWNER_PW!);
  assert.ifError(err);
  await waitFor(() => assert.equal(result.current.auth.user?.email, 'paid-owner@local.test'), { timeout: 10000 });
  // H03 logout + relogin
  await waitSyncSettled('H03 logout');
  await act(async () => { await supabase.auth.signOut(); await new Promise(r => setTimeout(r, 800)); });
  await waitFor(() => assert.equal(result.current.auth.user, null), { timeout: 10000 });
  err = await login('paid-owner@local.test', process.env.PAID_OWNER_PW!);
  assert.ifError(err);
  await waitFor(() => assert.equal(result.current.auth.user?.email, 'paid-owner@local.test'), { timeout: 10000 });
  // H05/H06 identity switch
  await waitSyncSettled('H05 identity switch');
  await act(async () => { await supabase.auth.signOut(); await new Promise(r => setTimeout(r, 800)); });
  err = await login('second-owner@local.test', process.env.SECOND_OWNER_PW!);
  assert.ifError(err);
  await waitFor(() => assert.equal(result.current.auth.user?.email, 'second-owner@local.test'), { timeout: 10000 });
  const snap = loginConsoleTrace.snapshot();
  console.log('trace phases:', snap.phases?.map(p => p.phase).slice(0, 20).join(','));
  assert.ok(snap.phases?.length, 'Expected trace phases during real login');
  loginConsoleTrace.stop(); unmount();
}
main().then(() => process.exit(0)).catch(e => { console.log('FAIL F06', e.message); process.exit(1); });
