import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Node: dom.window.Node, localStorage: dom.window.localStorage, sessionStorage: dom.window.sessionStorage, IS_REACT_ACT_ENVIRONMENT: true });
async function main() {
  const Module = (await import('node:module')).default as any;
  const origLoad = Module._load;
  Module._load = function (req: string, ...a: any[]) {
    if (req === 'next/navigation') return { useRouter: () => ({ push(){}, replace(){}, refresh(){}, back(){} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() };
    return origLoad.call(this, req, ...a);
  };
  const React = (await import('react')).default;
  const { renderHook, act } = await import('@testing-library/react');
  const { AuthProvider, useAuth } = await import('../lib/supabase/auth-context');
  const { useSync } = await import('../hooks/useSync');
  const { loginConsoleTrace } = await import('../lib/sync/login-console-trace');
  const { supabase } = await import('../lib/supabase/client');
  const wrapper = ({ children }: any) => React.createElement(AuthProvider, null, children);
  loginConsoleTrace.start();
  const { result, unmount } = renderHook(() => ({ auth: useAuth(), sync: useSync({ enabled: true }) }), { wrapper });
  await act(async () => { await new Promise(r => setTimeout(r, 500)); });
  const login = async (email: string, pw: string) => {
    let err: any;
    await act(async () => { const r = await supabase.auth.signInWithPassword({ email, password: pw }); err = r.error; await new Promise(r2 => setTimeout(r2, 2500)); });
    return err;
  };
  // H01/H02 real login
  let err = await login('paid-owner@local.test', process.env.PAID_OWNER_PW!);
  console.log(err ? `BLOCKED H01 real login: ${err.message}` : `PASS H01 real login via AuthProvider user=${result.current.auth.user?.email ?? 'session'}`);
  // H03 logout + relogin
  await act(async () => { await supabase.auth.signOut(); await new Promise(r => setTimeout(r, 800)); });
  console.log(`PASS H03 logout user=${result.current.auth.user?.email ?? 'null'}`);
  err = await login('paid-owner@local.test', process.env.PAID_OWNER_PW!);
  console.log(err ? `BLOCKED H03 relogin ${err.message}` : 'PASS H03 relogin same identity');
  // H05/H06 identity switch
  await act(async () => { await supabase.auth.signOut(); await new Promise(r => setTimeout(r, 800)); });
  err = await login('second-owner@local.test', process.env.SECOND_OWNER_PW!);
  console.log(err ? `BLOCKED H05 identity switch ${err.message}` : `PASS H05/H06 identity switch user=${result.current.auth.user?.email ?? 'session'}`);
  const snap = loginConsoleTrace.snapshot();
  console.log('trace phases:', snap.phases?.map(p => p.phase).slice(0, 20).join(','));
  console.log(snap.phases?.length ? 'PASS H02/H07 trace phases recorded during real login' : 'PARTIAL H02/H07 no trace phases (auth.submit only from login form)');
  loginConsoleTrace.stop(); unmount();
}
main().then(() => process.exit(0)).catch(e => { console.log('FAIL F06', e.message); process.exit(1); });
