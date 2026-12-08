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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-status-banners-'));

// Real status banners, RoleGuard, network capability and compiled product CSS.
// Reproduce AuthGuard's banner order; isolate auth/role and the network source.
const source=`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {OfflineBanner} from './components/auth/OfflineBanner';
import {RoleStatusBanner} from './components/auth/RoleStatusBanner';
import {RoleGuard} from './components/auth/RoleGuard';
import {StatusBannerStack} from './components/auth/StatusBannerStack';
import {installNetworkPort} from './lib/platform/network-capability';
const listeners=new Set();
window.__f={online:true,stage:'ready',mounted:true,readOnly:false,retryCalls:0,protectedCalls:0,subscriptions:0,unsubscriptions:0};
const status=()=>({connected:window.__f.online,connectionType:window.__f.online?'wifi':'none'});
installNetworkPort({
 getCurrentStatus:status,
 subscribe(listener){listeners.add(listener);window.__f.subscriptions++;return ()=>{listeners.delete(listener);window.__f.unsubscriptions++;};}
});
function Fixture(){
 const [,render]=useState(0);
 window.__patch=patch=>{Object.assign(window.__f,patch);for(const listener of listeners)listener(status());render(n=>n+1);};
 const f=window.__f;
 if(!f.mounted)return <p>隔離元件已卸載</p>;
 return <>
  <StatusBannerStack>
   {!f.readOnly&&<RoleStatusBanner/>}
   <OfflineBanner readOnly={f.readOnly}/>
  </StatusBannerStack>
  <RoleGuard>
   <main className="app-chrome-content min-w-0" data-fixture-content="true">
    <h1 className="px-4 py-4 text-lg">隔離操作頁</h1>
    <button className="min-h-11 px-4" onClick={()=>f.protectedCalls++}>隔離寫入操作</button>
    {Array.from({length:24},(_,i)=><p key={i} className="mx-4 my-3 min-h-20 rounded-card border p-4">隔離清單 {i+1}</p>)}
   </main>
  </RoleGuard>
 </>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`;
const stubs={
 'next/navigation': "export function usePathname(){return '/';}",
 '@/lib/role-context': "export function useRoleContext(){const f=window.__f;return {isStaff:!f.readOnly,roleRefreshState:{stage:f.stage,isRefreshing:f.stage==='background_refreshing',isAuthorizationFresh:f.stage==='ready',shouldShowBlockingFallback:false,needsRetry:f.stage==='background_refresh_failed'},refreshRole(){f.retryCalls++;}};}",
 './RoleLoadingFallback': "export function RoleLoadingFallback(){return null;}"
};
const isolated={name:'mux-status-banners-isolation',setup(b){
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
     await page.goto('https://mux-fixture.invalid/');
     const patch=async value=>page.evaluate(p=>window.__patch(p),value);
     const offline=page.getByText('離線，雲端同步已暫停',{exact:true});
     const checking=page.getByText('正在確認你的員工權限，寫入操作會暫時鎖住。',{exact:true});
     const warning=page.getByText('暫時無法確認最新權限。敏感操作與同步已暫停，請重試。',{exact:true});
     const action=page.getByRole('button',{name:'隔離寫入操作'});
     const frames=async()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
     const geometry=async()=>page.evaluate(()=>{
      const offline=document.querySelector('[data-status-banner="offline"]');
      const role=document.querySelector('[data-status-banner="role"]');
      const stack=document.querySelector('[data-status-banner-stack]');
      const content=document.querySelector('[data-fixture-content]');
      const retry=role?.querySelector('button');
      const box=el=>{if(!el)return null;const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom,right:r.right};};
      const a=box(offline),b=box(role),r=box(retry);
      const overlap=a&&b?Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.y,b.y)):0;
      const hit=r?document.elementFromPoint(r.x+r.w/2,r.y+r.h/2):null;
      return {offline:a,role:b,stack:box(stack),stackScrollHeight:stack?.scrollHeight,stackClientHeight:stack?.clientHeight,viewportHeight:innerHeight,content:box(content),retry:r,retryReachable:!!(retry&&hit&&retry.contains(hit)),overlap,scrollY,scrollWidth:document.documentElement.scrollWidth,clientWidth:document.documentElement.clientWidth,inert:!!content?.closest('[inert]'),inertProperty:content?.parentElement?.inert===true,ariaBusy:content?.parentElement?.getAttribute('aria-busy')};
     });
     const metrics=[];
     const checkFrame=(g,phase)=>{
      assert.ok(g.overlap<=1,phase+' banner overlap '+JSON.stringify(g));
      assert.ok(g.scrollWidth<=g.clientWidth+1,phase+' document overflow');
      assert.ok(g.stack.h<=g.viewportHeight/2+1,phase+' bounded status stack');
     };
     await action.waitFor();
     // Keep separate observations for top and a long scrolled list.
     for(const rootSize of [16,32]){
      await page.evaluate(n=>{document.documentElement.style.fontSize=n+'px';window.scrollTo(0,0);},rootSize);
      await frames();const online=await geometry();
      assert.equal(online.offline,null);assert.equal(online.role,null);assert.equal(online.inert,false);assert.equal(online.stack.h,0);
      await patch({online:false});await offline.waitFor();await frames();
      const offlineOnly=await geometry();checkFrame(offlineOnly,'offline');
      await patch({stage:'background_refreshing'});await checking.waitFor();await frames();
      const bothChecking=await geometry();checkFrame(bothChecking,'checking');
      assert.equal(bothChecking.inert,true);
      assert.equal(bothChecking.inertProperty,true);
      assert.equal(bothChecking.ariaBusy,'true');
      // Focus cannot enter a native inert subtree. Never use JS click to
      // simulate a protected user action, since it bypasses native inert.
      await action.evaluate(el=>el.focus());
      assert.equal(await action.evaluate(el=>document.activeElement===el),false);
      const protectedBefore=await page.evaluate(()=>window.__f.protectedCalls);
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(()=>window.__f.protectedCalls),protectedBefore);
      await patch({stage:'background_refresh_failed'});await warning.waitFor();await frames();
      const failed=await geometry();checkFrame(failed,'failed');assert.equal(failed.inert,true);
      assert.ok(failed.retry.h>=44&&failed.retry.w>=44,'retry touch target');
      assert.equal(failed.inertProperty,true);assert.equal(failed.ariaBusy,'true');
      const retry=page.getByRole('button',{name:'重試',exact:true});
      const before=await page.evaluate(()=>window.__f.retryCalls);
      await retry.focus();await frames();assert.equal((await geometry()).retryReachable,true);await retry.press('Enter');
      assert.equal(await page.evaluate(()=>window.__f.retryCalls),before+1);
      assert.equal(await page.evaluate(()=>window.__f.protectedCalls),0);
      await page.evaluate(()=>window.scrollTo(0,500));await frames();
      const scrolled=await geometry();checkFrame(scrolled,'scrolled');
      await patch({stage:'ready',online:true});await offline.waitFor({state:'hidden'});await warning.waitFor({state:'hidden'});await frames();
      const recovered=await geometry();assert.equal(recovered.inert,false);assert.equal(recovered.stack.h,0);
      assert.equal(recovered.inertProperty,false);assert.equal(recovered.ariaBusy,null);
      await action.focus();assert.equal(await action.evaluate(el=>document.activeElement===el),true);
      await page.keyboard.press('Enter');
      assert.equal(await page.evaluate(()=>window.__f.protectedCalls),protectedBefore+1);
      await page.evaluate(()=>{window.__f.protectedCalls=0;document.activeElement?.blur();});
      metrics.push({rootSize,online,offlineOnly,bothChecking,failed,scrolled,recovered});
     }
     // Read-only wording and subscription cleanup; no real account/data.
     await patch({readOnly:true,online:false});
     await page.getByText('離線唯讀模式',{exact:true}).waitFor();
     await page.getByText('尚未登入，目前僅能查看這台裝置的資料，無法編輯或同步。',{exact:true}).waitFor();
     await patch({mounted:false});await page.getByText('隔離元件已卸載').waitFor();
     await page.waitForFunction(()=>window.__f.subscriptions===window.__f.unsubscriptions);
     assert.deepEqual(errors,[],label+' browser errors');
     console.log('MUX-05d-4a banner geometry '+label+' '+JSON.stringify(metrics));
     passed++;console.log('MUX-05d-4a banner stack PASS '+label+' no overlap, bounded stack, retry target, role inert/recovery and network cleanup checked');
    }catch(error){
     const diagnostic=await page?.evaluate(()=>({body:document.body.innerText.slice(0,600),scroll:scrollY,f:window.__f})).catch(()=>null);
     failures.push({label,message:error instanceof Error?error.message:String(error)});
     console.error('MUX-05d-4a failed '+label,diagnostic,error);
    }finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-05d-4a matrix summary '+JSON.stringify({passed,failed:failures.length,failures}));
 assert.equal(passed+failures.length,6);
 assert.equal(failures.length,0,JSON.stringify(failures));
 console.log('Real status banners and RoleGuard; synthetic network and role state. Isolated layout and interaction assertions, not actual device or CLS evidence.');
}finally{rmSync(temp,{recursive:true,force:true});}
