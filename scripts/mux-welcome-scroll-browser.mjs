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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-welcome-'));
const source=`
import React from 'react';
import {createRoot} from 'react-dom/client';
import {AuthGuard} from './components/auth/AuthGuard';
import {AuthManager} from './components/auth/AuthManager';
import {RoleGuard} from './components/auth/RoleGuard';
import {installNetworkPort} from './lib/platform/network-capability';
const user={id:'fixture-user',email:'fixture@example.invalid'};
const root=createRoot(document.getElementById('root'));
const listeners=new Set();
const networkStatus=()=>({connected:window.__flow.online,connectionType:window.__flow.online?'wifi':'none'});
window.__flow={loading:true,user:null,stage:'loading',online:true,reads:0,requests:0,retries:0};
function render(){root.render(<><AuthGuard><RoleGuard><main><button>工作區操作</button></main></RoleGuard></AuthGuard><AuthManager/></>);}
window.__patch=patch=>{Object.assign(window.__flow,patch);for(const listener of listeners)listener(networkStatus());render();};
window.__completeLogin=ok=>{if(ok)window.__patch({user,stage:'loading'});window.__finishLogin(ok?{data:{user},error:null}:{data:{user:null},error:new Error('Invalid login credentials')});};
installNetworkPort({getCurrentStatus:networkStatus,subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener);}});
render();`;
const stubs={
 'next/link':"import React from 'react';export default function Link({href,children,...props}){return React.createElement('a',{href,...props},children);}",
 'next/navigation':"export const usePathname=()=>'/';export const useRouter=()=>({replace(){}});",
 '@/lib/supabase/auth-context':"export const useAuth=()=>window.__flow;",
 '@/lib/supabase/client':"export const supabase={auth:{signInWithPassword(){window.__flow.requests++;return new Promise(resolve=>{window.__finishLogin=resolve;});}}};",
 '@/lib/supabase/migration':"export async function detectAnonymousData(){return {hasAnonymousData:false};}",
 '@/lib/supabase/staff-invitations':"export async function acceptInvitationAndBind(){throw Error('unexpected invitation write');}",
 '@/hooks/useUserRole':"export function invalidateRoleCache(){};",
 '@/lib/db':"export const db={markets:{count(){window.__flow.reads++;return 1;}}};",
 '@/lib/role-context':"export function useRoleContext(){const {stage}=window.__flow;return {roleRefreshState:{stage,shouldShowBlockingFallback:stage!=='ready',isAuthorizationFresh:stage==='ready',needsRetry:stage==='error'},refreshRole(){window.__flow.retries++;window.__patch({stage:'loading'});}};}",
 '@/components/markets/MarketDetailLoadingShell':"export const MarketDetailLoadingShell=()=>null;",
 './StaffStatusMonitor':"export const StaffStatusMonitor=()=>null;",
 './RoleStatusBanner':"export const RoleStatusBanner=()=>null;",
 './MigrationModal':"export const MigrationModal=()=>null;",
};
const isolation={name:'fixture-login-isolation',setup(b){
 b.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'fixture'}:undefined);
 b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:stubs[args.path],loader:'js',resolveDir:root}));
}};
try{
 const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),plugins:[isolation],define:{'process.env.NODE_ENV':'"production"'}});
 const cssFile=join(temp,'app.css');
 execFileSync(process.execPath,[join(root,'node_modules/tailwindcss/lib/cli.js'),'-c',join(root,'tailwind.config.ts'),'-i',join(root,'app/globals.css'),'-o',cssFile],{cwd:root,stdio:'inherit'});
 const assets={'/':{contentType:'text/html',body:'<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>'},'/app.js':{contentType:'application/javascript',body:bundle.outputFiles[0].text},'/app.css':{contentType:'text/css',body:readFileSync(cssFile,'utf8')},'/icons/icon-192x192.png':{contentType:'image/png',body:readFileSync(join(root,'public/icons/icon-192x192.png'))}};
 const cases=[{width:320,height:568,scroll:true},{width:390,height:844},{width:844,height:390,scroll:true},{width:320,height:300,scroll:true},{width:320,height:568,scale:1.25,scroll:true},{width:1280,height:1000,desktop:true}];
 for(const [engine,driver] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await driver.launch({headless:true});
  try{
   for(const {width,height,scroll,desktop,scale=1} of cases){
    const label=engine+'/'+width+'x'+height+'/text-'+scale;
    const context=await browser.newContext({viewport:{width,height},isMobile:!desktop,hasTouch:!desktop,deviceScaleFactor:1});
    try{
     const page=await context.newPage();page.setDefaultTimeout(8000);
     const errors=[];page.on('pageerror',e=>errors.push(e.message));
     await page.route('**/*',route=>{const url=new URL(route.request().url());return url.origin==='https://mux-fixture.invalid'&&assets[url.pathname]?route.fulfill(assets[url.pathname]):route.abort();});
     await page.goto('https://mux-fixture.invalid/');
     const main=page.getByRole('main'),start=page.getByRole('button',{name:'開始使用',exact:true});
     await page.getByRole('status').filter({hasText:'正在確認登入狀態'}).waitFor();
     assert.equal(await main.count(),0,label+' no protected main during authentication');
     await page.evaluate(()=>window.__patch({loading:false}));
     await start.waitFor();
     assert.equal(await page.evaluate(()=>window.__flow.reads),0,label+' online welcome skips offline lookup');
     if(scale!==1) await page.evaluate(scale=>{document.documentElement.style.fontSize=(16*scale)+'px';},scale);
     await page.evaluate(()=>window.scrollTo(0,0));
     const geometry=await main.evaluate(el=>{const doc=document.scrollingElement,inner=el.children[1],r=inner.getBoundingClientRect(),style=getComputedStyle(el);return {position:style.position,top:r.top,bottom:r.bottom,scrollHeight:doc.scrollHeight,clientHeight:doc.clientHeight,scrollWidth:doc.scrollWidth,clientWidth:doc.clientWidth,mainHeight:el.getBoundingClientRect().height};});
     assert.notEqual(geometry.position,'fixed',label+' document flow');
     assert.ok(geometry.top>=-1,label+' first content not clipped '+JSON.stringify(geometry));
     assert.ok(geometry.scrollWidth<=geometry.clientWidth+1,label+' horizontal overflow '+JSON.stringify(geometry));
     if(scroll) assert.ok(geometry.scrollHeight>geometry.clientHeight,label+' document must scroll '+JSON.stringify(geometry));
     if(desktop){assert.ok(Math.abs(geometry.top-(geometry.clientHeight-geometry.bottom))<3,label+' center on tall desktop');assert.ok(geometry.scrollHeight<=geometry.clientHeight+1,label+' desktop no unnecessary scrolling');}
     await page.evaluate(()=>window.scrollTo(0,document.scrollingElement.scrollHeight));
     await page.waitForFunction(()=>{const d=document.scrollingElement;return Math.abs(d.scrollHeight-d.clientHeight-d.scrollTop)<2;});
     if(scroll) assert.ok(await page.evaluate(()=>window.scrollY>0),label+' scroll offset');
     for(const [name,href] of [['關於','/about'],['隱私','/privacy'],['條款','/terms']]){
      const link=page.getByRole('link',{name,exact:true});
      assert.equal(await link.getAttribute('href'),href,label+' legal href');
      assert.ok(await link.evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=-1&&r.bottom<=innerHeight+1&&r.left>=-1&&r.right<=innerWidth+1&&r.height>=44;}),label+' visible footer '+name);
      await link.click({trial:true});
     }
     await page.evaluate(()=>window.scrollTo(0,0));
     await page.waitForFunction(()=>window.scrollY===0);
     assert.ok(await main.locator('h1').evaluate(el=>el.getBoundingClientRect().top>=0),label+' top returns');
     if(width===320 && height===568 && scale===1){
      await page.evaluate(()=>{document.documentElement.style.fontSize='32px';});
     }
     await start.scrollIntoViewIfNeeded();await start.click();
     const login=page.getByRole('dialog',{name:/登入拾光日子/});
     const submit=login.getByRole('button',{name:'登入',exact:true});
     await login.waitFor({state:'attached'});
     const panel=login.locator('[id^="headlessui-dialog-panel-"]');
     const loginGeometry=await panel.evaluate(el=>({width:el.clientWidth,scrollWidth:el.scrollWidth,overflows:[...el.querySelectorAll('*')].filter(child=>child.scrollWidth>child.clientWidth+1 && child.clientWidth>0).map(child=>({tag:child.tagName,className:String(child.className),width:child.clientWidth,scrollWidth:child.scrollWidth})).slice(0,12)}));
     assert.ok(loginGeometry.scrollWidth<=loginGeometry.width+1,label+' login panel has no sideways overflow '+JSON.stringify(loginGeometry));
     await login.getByLabel('Email',{exact:true}).fill('fixture@example.invalid');
     await login.locator('input[name="password"]').fill('fixture-password');
     await submit.click();
     await page.waitForFunction(()=>window.__flow.requests===1);
     await page.keyboard.press('Escape');
     assert.equal(await login.count(),1,label+' pending login keeps its dialog');
     assert.equal(await login.getByRole('button',{name:/登入中/}).isEnabled(),false);
     await page.evaluate(()=>window.__completeLogin(false));
     await login.getByRole('alert').filter({hasText:'Email 或密碼不正確'}).waitFor();
     await submit.click();
     await page.waitForFunction(()=>window.__flow.requests===2);
     await page.evaluate(()=>window.__completeLogin(true));
     await login.waitFor({state:'detached'});
     await page.getByRole('status').filter({hasText:'正在確認使用權限'}).waitFor();
     const action=page.getByRole('button',{name:'工作區操作'});
     assert.equal(await action.count(),0,label+' protected children wait for role');
     await page.evaluate(()=>window.__patch({stage:'error'}));
     await page.getByRole('button',{name:'重新確認權限'}).click();
     assert.equal(await page.evaluate(()=>window.__flow.retries),1);
     await page.evaluate(()=>window.__patch({stage:'ready'}));
     await action.waitFor();
     assert.equal(await page.evaluate(()=>window.__flow.reads),0,label+' signed-in flow skips offline lookup');
     await page.evaluate(()=>window.__patch({user:null,online:false}));
     await page.getByText('離線唯讀模式',{exact:true}).waitFor();
     assert.equal(await page.evaluate(()=>window.__flow.reads),1,label+' offline fallback checks local data');
     await page.evaluate(()=>window.__patch({online:true}));
     await start.waitFor();
     assert.equal(await action.count(),0,label+' reconnect requires sign-in');
     assert.deepEqual(errors,[],label+' browser errors');
     console.log('MUX-WELCOME login PASS '+label+' scroll / submit / retry / role gate / offline');
    }finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-WELCOME real welcome, login and access guards passed with isolated auth, role and network inputs');
}finally{rmSync(temp,{recursive:true,force:true});}
