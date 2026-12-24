import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root=resolve(import.meta.dirname,'..');
const require=createRequire(join(root,'package.json'));
const {build}=require('esbuild');
assert.ok(process.env.MUX_PLAYWRIGHT_ROOT);
const {chromium,webkit}=createRequire(join(process.env.MUX_PLAYWRIGHT_ROOT,'package.json'))('playwright');
const temp=mkdtempSync(join(tmpdir(),'feria-mux-overlays-'));



// Real host, initial sync, PWA prompts and AppDialog. No real SW/auth/cloud.
const source=`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {flushSync} from 'react-dom';
import {GlobalOverlayHost} from './components/global-overlays/GlobalOverlayHost';
import {InitialOwnerSyncGate} from './components/sync/InitialOwnerSyncGate';
import {LoginModal} from './components/auth/LoginModal';
import {installSessionStatePort} from './lib/platform/session-state-capability';
window.__f={mounted:true,actor:'fixture-owner',invitation:false,online:false,status:'offline',pendingCount:2,stage:'ready',retry:0,writes:[],messages:[],listeners:0,removals:0};
const f=window.__f;
const sessions=new Map();
installSessionStatePort({read:k=>sessions.get(k)??null,write(k,v){sessions.set(k,v);f.writes.push([k,v]);}});
class FakeTarget extends EventTarget{
 addEventListener(...args){f.listeners++;super.addEventListener(...args);}
 removeEventListener(...args){f.removals++;super.removeEventListener(...args);}
}
const worker=new FakeTarget();worker.state='installed';worker.postMessage=message=>f.messages.push(message);
const reg=new FakeTarget();reg.waiting=worker;reg.installing=null;reg.update=async()=>{};
const sw=new FakeTarget();sw.controller={};sw.ready=Promise.resolve(reg);
Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:sw});
Object.defineProperty(navigator,'userAgent',{configurable:true,value:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'});
localStorage.removeItem('pwa-install-first-shown');
function Fixture(){
 const [,render]=useState(0);
 const [loginOpen,setLoginOpen]=useState(false);
 window.__patch=p=>{Object.assign(f,p);flushSync(()=>render(n=>n+1));};
 return <><button id="background">隔離背景操作</button>{f.mounted?<><GlobalOverlayHost/><InitialOwnerSyncGate showStatus><button id="protected">資料操作</button></InitialOwnerSyncGate></>:<>
   <button type="button" onClick={()=>setLoginOpen(true)}>開啟測試登入</button>
   <LoginModal isOpen={loginOpen} onClose={()=>setLoginOpen(false)} onLoginSuccess={()=>{f.loggedIn=true;setLoginOpen(false);}}/>
 </>}</>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`;
const stubs={
 '@/lib/supabase/client':"export const supabase={auth:{async signInWithPassword(){if(window.__f.failLogin)throw Error('Failed to fetch');return {data:{user:{id:'fixture-owner',email:'fixture@example.test'}},error:null};}}};",
 'next/dynamic':"import React from 'react';export default function dynamic(load){const Lazy=React.lazy(()=>load().then(defaultExport=>({default:defaultExport})));return props=>React.createElement(React.Suspense,{fallback:null},React.createElement(Lazy,props));}",
 '@/components/staff/StaffInvitationDialog':"import React,{useEffect} from 'react';import {AppDialog} from '@/components/ui/AppDialog';export function StaffInvitationDialog({isSuppressed,onVisibilityChange}){const open=window.__f.invitation;useEffect(()=>{onVisibilityChange?.(open);return()=>onVisibilityChange?.(false);},[open,onVisibilityChange]);return React.createElement(AppDialog,{open:open&&!isSuppressed,title:'隔離邀請',onClose:()=>window.__patch({invitation:false}),fitVisibleViewport:true},React.createElement('button',{onClick:()=>window.__patch({invitation:false})},'稍後處理邀請'));}",
 '@/lib/supabase/auth-context':"const users={'fixture-owner':{id:'fixture-owner'},'fixture-other':{id:'fixture-other'}};export function useAuth(){return {user:users[window.__f.actor],isConfigured:true};}",
 '@/lib/role-context':"export function useRoleContext(){return {isOwner:true,userRole:{isStaff:false},roleRefreshState:{stage:window.__f.stage}};}",
 '@/hooks/useSync':"export {SyncStatus} from './lib/sync/sync-runtime-state';",
 '@/lib/sync-context':"export function useSyncContext(){const f=window.__f;return {hasCompletedCurrentIdentitySync:f.completedActor===f.actor,status:f.status,pendingCount:f.pendingCount,isOnline:f.online,error:f.status==='error'?'隔離同步失敗':null,sync(){f.retry++;}};}",
 '@/lib/platform':"export function getAppPlatform(){return {kind:'web'};}"
};
const isolated={name:'mux-overlay-isolation',setup(b){
 b.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'mux-fixture'}:undefined);
 b.onLoad({filter:/.*/,namespace:'mux-fixture'},args=>({contents:stubs[args.path],loader:'js',resolveDir:root}));
}};
try{
 const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),plugins:[isolated],define:{'process.env.NODE_ENV':'"production"'}});
 const cssFile=join(temp,'app.css');
 execFileSync(process.execPath,[join(root,'node_modules/tailwindcss/lib/cli.js'),'-c',join(root,'tailwind.config.ts'),'-i',join(root,'app/globals.css'),'-o',cssFile],{cwd:root,stdio:'inherit'});
 const css=readFileSync(cssFile,'utf8'),js=bundle.outputFiles[0].text;
 const html='<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>';
 const failures=[];let passed=0;
 for(const [engine,driver] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await driver.launch({headless:true});
  try{
   for(const [width,height] of [[320,568],[390,844],[844,390]]){
    const label=engine+'/'+width;
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,timezoneId:'Asia/Taipei'});
    let page;
    try{
     page=await context.newPage();page.setDefaultTimeout(12000);
     const errors=[];page.on('pageerror',e=>errors.push(e.message));
     await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!=='https://mux-fixture.invalid')return route.abort();
      const assets={'/':{contentType:'text/html',body:html},'/app.js':{contentType:'application/javascript',body:js},'/app.css':{contentType:'text/css',body:css}};
      return assets[url.pathname]?route.fulfill(assets[url.pathname]):route.abort();
     });
     await page.clock.install();
     await page.goto('https://mux-fixture.invalid/');
     const patch=p=>page.evaluate(p=>window.__patch(p),p);
     const dialog=page.getByRole('dialog');
     const expectDialog=async name=>{
      // Headless UI's semantic root has fixed-position children and may
      // have zero height. Assert attachment and the actual visible panel.
      const named=page.getByRole('dialog',{name,...(typeof name==='string'?{exact:true}:{})});
      await named.waitFor({state:'attached'});
      const panel=named.locator('.mobile-dialog-fit-panel');
      await panel.waitFor({state:'visible'});
      await page.waitForFunction(()=>document.querySelectorAll('[role=dialog]').length===1);
      const rect=await panel.boundingBox();
      assert.ok(rect&&rect.width>0&&rect.height>0&&rect.x>=-1&&rect.x+rect.width<=width+1&&rect.y>=-1&&rect.y+rect.height<=height+1,'dialog panel viewport '+JSON.stringify(rect));
      assert.equal(await named.getAttribute('aria-modal'),'true');
      console.log('MUX-05d-4b panel '+label+' '+JSON.stringify({name:String(name),rect}));
     };
     await expectDialog('已登入，目前無法連線');
     // The modal must prevent focus from entering the background.
     await page.locator('#background').evaluate(el=>el.focus());
     assert.equal(await page.locator('#background').evaluate(el=>document.activeElement===el),false);
     await patch({invitation:true});
     await expectDialog('隔離邀請');
     await dialog.getByRole('button',{name:'稍後處理邀請'}).click();
     await expectDialog('已登入，目前無法連線');
     assert.equal(await page.evaluate(()=>window.__f.writes.length),0);
     await patch({online:true,status:'error'});
     await expectDialog('已登入，資料尚未準備完成');
     await dialog.getByRole('button',{name:'重新載入'}).click();
     assert.equal(await page.evaluate(()=>window.__f.retry),1);
     await patch({status:'syncing'});
     await expectDialog('已登入，正在準備資料');
     const continueLocal=dialog.getByRole('button',{name:'在背景繼續同步'});
     await page.clock.fastForward(14000);
     await patch({status:'idle'});
     await page.clock.runFor(100);
     assert.equal(await continueLocal.count(),0,label+' no early bypass');
     await patch({status:'syncing'});
     await page.clock.runFor(100);
     await page.clock.fastForward(17000);
     await continueLocal.waitFor();
     assert.equal(await page.evaluate(()=>window.__f.writes.length),0);
     await patch({status:'success',pendingCount:2});
     await expectDialog('已登入，資料尚未準備完成');
     assert.equal(await page.evaluate(()=>window.__f.writes.length),0);
     // Observe the actual dialog DOM during the handoff, not only the final PWA prompt.
     await page.evaluate(()=>{
      const flashes=[];
      const inspect=()=>{for(const el of document.querySelectorAll('[role="dialog"]'))if(el.textContent?.includes('本次紀錄同步完成'))flashes.push('completion dialog');};
      const observer=new MutationObserver(inspect);
      observer.observe(document.body,{childList:true,subtree:true,characterData:true});
      window.__stopCompletionProbe=()=>{inspect();observer.disconnect();return flashes;};
     });
     await patch({status:'success',pendingCount:0,completedActor:'fixture-owner'});
     await page.locator('#protected').waitFor({state:'attached'});
     assert.equal(await page.getByRole('dialog',{name:'本次紀錄同步完成'}).count(),0);
     await expectDialog('發現新版本！');
     assert.deepEqual(await page.evaluate(()=>window.__stopCompletionProbe()),[],label+' no completion dialog during handoff');
     await page.waitForFunction(()=>window.__f.writes.length===1);
     assert.deepEqual(await page.evaluate(()=>window.__f.writes),[['hasCompletedInitialSync:fixture-owner:owner','true']]);
     await dialog.getByRole('button',{name:'稍後提醒'}).click();
     await expectDialog(/加到主畫面/);
     await dialog.getByRole('button',{name:'我知道了'}).click();
     await page.waitForFunction(()=>document.querySelectorAll('[role=dialog]').length===0);
     // Reopening for another actor requires the current role to be ready.
     // Stub status is reset explicitly; this is not a cloud identity test.
     await patch({actor:'fixture-other',stage:'background_refreshing',status:'offline',online:false,pendingCount:1});
     await page.clock.fastForward(1200);
     assert.equal(await page.locator('[role=dialog]').count(),0);
     await patch({stage:'ready'});
     assert.equal(await page.locator('#protected').count(),0,label+' other identity blocked');
     await expectDialog('已登入，目前無法連線');
     assert.deepEqual(await page.evaluate(()=>window.__f.writes),[['hasCompletedInitialSync:fixture-owner:owner','true']]);
     await dialog.getByRole('button',{name:'在背景繼續同步'}).click();
     await page.waitForFunction(()=>document.querySelectorAll('[role=dialog]').length===0);
     // Exercise signed-out → same-account return without reloading the tab.
     await patch({actor:null,stage:'background_refreshing',status:'idle'});
     await page.clock.runFor(100);
     await patch({actor:'fixture-other',stage:'ready',status:'syncing',online:true});
     await expectDialog('已登入，正在準備資料');
     await continueLocal.waitFor();
     await page.clock.fastForward(31000);
     await continueLocal.click();
     await page.waitForFunction(()=>document.querySelectorAll('[role=dialog]').length===0);
     assert.equal(await page.locator('#protected').count(),0,label+' incomplete data blocked');
     await page.getByLabel('市集資料載入').waitFor();assert.equal(await page.getByRole('heading',{name:'歷史資料尚未完整'}).count(),0,label+' background is skeleton, not duplicate loading screen');
     await page.locator('#background').click();
     await page.locator('#background').focus();
     assert.equal(await page.locator('#background').evaluate(el=>document.activeElement===el),true,label+' background focus returns');
     assert.deepEqual(await page.evaluate(()=>window.__f.writes),[['hasCompletedInitialSync:fixture-owner:owner','true']],label+' leaving wait must not mark sync complete');
     await patch({mounted:false});
     await page.waitForFunction(()=>window.__f.listeners===window.__f.removals);
     assert.deepEqual(await page.evaluate(()=>window.__f.messages),[]);
     await page.evaluate(()=>{
      const originalSet=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){
       if(this===localStorage&&key==='remembered_email')throw new DOMException('Fixture blocked optional preference','QuotaExceededError');
       return originalSet.call(this,key,value);
      };
     });
     await page.getByRole('button',{name:'開啟測試登入'}).click();
     const login=page.getByRole('dialog',{name:/^登入/});
     const email=login.getByLabel('Email',{exact:true});
     const password=login.getByLabel('密碼',{exact:true});
     const submit=login.locator('button[type=submit]');
     await submit.click();
     await login.getByText('請輸入 Email 和密碼。',{exact:true}).waitFor();
     assert.equal(await email.evaluate(el=>document.activeElement===el),true,label+' empty email gets focus');
     await email.fill('fixture@example.test');
     await submit.click();
     assert.equal(await password.evaluate(el=>document.activeElement===el),true,label+' empty password gets focus');
     await password.fill('synthetic-fixture-password');
     await login.getByRole('checkbox',{name:'記住 Email'}).check();
     await patch({failLogin:true});
     await submit.click();
     await login.getByText('暫時無法連上登入服務，請確認網路後重試。',{exact:true}).waitFor();
     assert.equal(await email.inputValue(),'fixture@example.test');
     await patch({failLogin:false});
     await submit.click();
     await page.waitForFunction(()=>window.__f.loggedIn||document.querySelector('form [role=alert]'));
     assert.equal(await page.evaluate(()=>window.__f.loggedIn),true,label+' optional preference failure must not block login');
     await login.waitFor({state:'detached'});
     assert.deepEqual(errors,[],label+' browser errors');
     passed++;console.log('MUX-05d-4b overlay priority/lifecycle PASS '+label);
    }catch(error){
     const diagnostic=await page?.evaluate(()=>({body:document.body.innerText.slice(0,600),scroll:scrollY,f:window.__f,dialogs:[...document.querySelectorAll('[role=dialog]')].map(el=>({text:el.innerText.slice(0,300),root:el.getBoundingClientRect().toJSON(),panel:el.querySelector('.mobile-dialog-fit-panel')?.getBoundingClientRect().toJSON()}))})).catch(()=>null);
     failures.push({label,message:error instanceof Error?error.message:String(error)});
     console.error('MUX-05d-4b failed '+label,diagnostic,error);
    }finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-05d-4b matrix summary '+JSON.stringify({passed,failed:failures.length,failures}));
 assert.equal(passed+failures.length,6);
 assert.equal(failures.length,0,JSON.stringify(failures));
 console.log('Real host, initial sync and PWA prompts; isolated invitation and fake SW, no native install, reload or cloud writes.');
}finally{rmSync(temp,{recursive:true,force:true});}
