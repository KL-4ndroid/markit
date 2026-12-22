import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '');
assert.ok(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname), 'Isolated loopback Supabase required');
assert.ok(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, 'Isolated public key required');
assert.ok(process.env.PAID_OWNER_PW, 'Synthetic owner password required');
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost:3100' });
Object.assign(globalThis,{window:dom.window,document:dom.window.document,HTMLElement:dom.window.HTMLElement,Node:dom.window.Node,localStorage:dom.window.localStorage,sessionStorage:dom.window.sessionStorage,IS_REACT_ACT_ENVIRONMENT:true,ResizeObserver:class{observe(){}unobserve(){}disconnect(){}},matchMedia:()=>({matches:false,addEventListener(){},removeEventListener(){}})});
async function main(){
 const React=(await import('react')).default;
 const {render,fireEvent,waitFor,act}=await import('@testing-library/react');
 const {LoginModal}=await import('../components/auth/LoginModal');
 const {loginConsoleTrace}=await import('../lib/sync/login-console-trace');
 loginConsoleTrace.start();
 let success:any=null;
 const ui=render(React.createElement(LoginModal,{isOpen:true,onClose(){},onLoginSuccess:(id:string,email:string)=>{success={id,email};}}));
 const email=document.querySelector('input[name=email]') as any;
 const pw=document.querySelector('input[name=password]') as any;
 assert.ok(email&&pw,'form inputs rendered');
 // wrong password first (retry path)
 fireEvent.change(email,{target:{value:'paid-owner@local.test'}});
 fireEvent.change(pw,{target:{value:'wrong-password-123'}});
 fireEvent.submit(email.closest('form'));
 await waitFor(()=>assert.ok(document.body.textContent?.includes('不正確')||document.body.textContent?.includes('失敗')),{timeout:10000});
 console.log('PASS F07-A retry wrong-password error shown, T0 recorded:',JSON.stringify(loginConsoleTrace.snapshot().phases?.filter((p:any)=>p.phase.startsWith('auth'))));
 // correct login
 fireEvent.change(pw,{target:{value:process.env.PAID_OWNER_PW}});
 fireEvent.submit(email.closest('form'));
 await waitFor(()=>assert.ok(success),{timeout:15000});
 console.log('PASS F07-A real LoginModal login paid owner id-prefix',success.id.slice(0,8),success.email);
 const phases=loginConsoleTrace.snapshot().phases||[];
 console.log('phases',JSON.stringify(phases));
 assert.ok(phases.some((p:any)=>p.phase==='auth.submit'&&'login'in p));
 assert.ok(phases.some((p:any)=>p.phase==='auth.sign-in'&&p.outcome==='success'));
 // email delay property: remembered_email only if rememberMe (default false) -> not stored
 console.log('remembered_email stored:',dom.window.localStorage.getItem('remembered_email'));
 loginConsoleTrace.stop(); loginConsoleTrace.start();
 assert.equal(loginConsoleTrace.snapshot().phases?.length,0);
 console.log('PASS F07-A trace restart isolation after real login');
 loginConsoleTrace.stop();
}
main().then(()=>process.exit(0)).catch(e=>{console.error('FAIL F07', e instanceof Error ? e.message : 'unknown error');process.exit(1);});
