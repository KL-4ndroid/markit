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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-home-loading-'));

// Real home, route fallback, theme accent, planning and today view models.
// Isolate auth, role, sync, DB, remote brand and photos; no real writes.
const source=`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import HomePage from './app/page';
import HomeLoading from './app/loading';
import {toLocalDateKey} from './lib/home/today-view-model';
const today=toLocalDateKey(new Date());
const row={id:'m1',name:'隔離今日市集',owner_id:'a',location:'測試廣場',status:'registered',startDate:today,endDate:today,startTime:'10:00',endTime:'20:00',registrationFee:0,boothCost:0,createdAt:1,updatedAt:1};
window.__f={routeLoading:true,staff:false,query:'loading',status:'syncing',lastSyncAt:null,online:true,pendingCount:0,rows:[],sample:[row],syncCalls:0,routes:[],writeAttempts:0};
function Fixture(){
 const [,render]=useState(0);
 window.__patch=patch=>{Object.assign(window.__f,patch);render(n=>n+1);};
 return <main className="app-chrome-content min-w-0">{window.__f.routeLoading?<HomeLoading/>:<HomePage/>}</main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`;
const stubs={
 'next/navigation': "const router={push(href){window.__f.routes.push(href);},prefetch(){},replace(){}};export function useRouter(){return router;}",
 '@/lib/role-context': "export function useRoleContext(){const f=window.__f;return {userRole:{ownerId:'a',ownerEmail:'fixture@example.invalid',isStaff:f.staff,staffRole:f.staff?(f.role??'viewer'):null},isStaff:f.staff,isOwner:!f.staff,roleRefreshState:{stage:'ready',syncInfoLevel:f.staff?2:3,shouldMountProtectedChildren:true,isAuthorizationFresh:true,permissions:{isOwner:!f.staff}}};}",
 '@/lib/supabase/auth-context': "export function useAuth(){return {user:{id:window.__f.staff?'b':'a'}};}",
 '@/components/subscription/SubscriptionExperienceProvider': "export function useSubscriptionExperience(){const paid=!window.__f.staff&&!window.__f.free;return {canAnalyze:paid,canRecord:paid};}",
 '@/hooks/useHomePhotoReminders': "export function useHomePhotoReminders(){return {items:[],loading:false,warning:null,canRefresh:false,refresh(){}};}",
 '@/hooks/useSync': "export const SyncStatus={IDLE:'idle',SYNCING:'syncing',SUCCESS:'success',ERROR:'error',OFFLINE:'offline'};",
 '@/lib/sync-context': "export function useSyncContext(){const f=window.__f;return {status:f.status,pendingCount:f.pendingCount,lastSyncAt:f.lastSyncAt,isOnline:f.online,sync(){f.syncCalls++;}};}",
 '@/lib/db/hooks': "export function useMarketsQuery({ownerId}){const f=window.__f;return {markets:f.query==='ready'?f.rows.filter(row=>row.owner_id===ownerId):[],isLoading:f.query==='loading',error:f.query==='error'?'隔離市集資料讀取失敗':null};}export async function startMarket(){window.__f.writeAttempts++;throw Error('fixture must not write');}export async function recordInteraction(){window.__f.writeAttempts++;throw Error('fixture must not write');}",
 '@/lib/owner-brand': "export const OWNER_BRAND_NAME_UPDATED_EVENT='fixture-brand-update';export function readCachedOwnerBrandName(){return '隔離品牌';}export async function loadOwnerBrandName(){return '隔離品牌';}",
 '@/lib/recurring-operations': "export {canStartScheduledMarket} from './lib/recurring-operations/scheduled-market-start';",
 'sonner': "export const toast={success(){},error(){}};"
};
const isolated={name:'mux-home-loading-isolation',setup(b){
 b.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'mux-fixture'}:undefined);
 b.onLoad({filter:/.*/,namespace:'mux-fixture'},args=>({contents:stubs[args.path],loader:'js',resolveDir:root}));
}};
try{
 // next/link also reads __NEXT_ROUTER_BASEPATH. Keep this fixture independent
 // of both the Next runtime and the environment of the host running esbuild.
 const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),plugins:[isolated],define:{'process.env':'{}','process.env.NODE_ENV':'"production"'}});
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
     const errors=[];page.on('pageerror',e=>{ errors.push(e.message); console.error(label, e.stack ?? e.message); });
     await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!=='https://mux-fixture.invalid')return route.abort();
      const assets={'/':{contentType:'text/html',body:html},'/app.js':{contentType:'application/javascript',body:js},'/app.css':{contentType:'text/css',body:css}};
      return assets[url.pathname]?route.fulfill(assets[url.pathname]):route.abort();
     });
     // Pin local time for all themes and the foreground cross-day test.
     await page.clock.setFixedTime(new Date('2026-12-08T08:00:00+08:00'));
     await page.goto('https://mux-fixture.invalid/');
     await page.waitForFunction(()=>typeof window.__patch==='function');
     const patch=async value=>page.evaluate(p=>window.__patch(p),value);
     const status=page.getByText('正在載入市集資料…',{exact:true});
     const retry=page.getByRole('button',{name:'重新載入'});
     const today=page.getByRole('heading',{name:'今天的營運重點'});
     const staffToday=page.getByRole('heading',{name:'你的今日工作'});
     const empty=page.getByText('今天沒有排定市集',{exact:true});
     const error=page.getByText('隔離市集資料讀取失敗',{exact:true});
     const offline=page.getByText('資料尚未載入完成，請連線後重試。',{exact:true});
     const rect=async()=>page.evaluate(()=>{
      const h=document.querySelector('main header'),s=document.querySelector('main section'),brand=h.querySelector('.home-appearance-brand'),accent=h.querySelector('.home-appearance-accent');
      const box=el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};};
      return {header:box(h),section:box(s),brand:box(brand),accent:getComputedStyle(accent).display,scrollWidth:document.documentElement.scrollWidth,clientWidth:document.documentElement.clientWidth};
     });
     const geometry=async()=>{const r=await rect();assert.ok(r.scrollWidth<=r.clientWidth+1,'document horizontal overflow '+JSON.stringify(r));return r;};
     const sameFrame=(a,b,desc)=>{
      for(const key of ['x','w'])assert.ok(Math.abs(a.section[key]-b.section[key])<=1,desc+' content '+key);
      for(const key of ['x','y','w','h'])assert.ok(Math.abs(a.header[key]-b.header[key])<=1,desc+' header '+key+' '+JSON.stringify({a:a.header,b:b.header}));
      assert.ok(Math.abs(a.section.y-b.section.y)<=1,desc+' content top');
     };
     const metrics=[];
     for(const theme of ['default','coastal-breeze','forest-lifestyle']){
      await page.evaluate(t=>{if(t==='default')delete document.documentElement.dataset.appearanceStyle;else document.documentElement.dataset.appearanceStyle=t;},theme);
      await patch({routeLoading:true,staff:false,query:'loading',status:'syncing',lastSyncAt:null,online:true,rows:[]});
      await status.waitFor({state:'attached'});assert.ok(await page.locator('.animate-pulse').count()>0,'skeleton background');
      // Switching route/data states renders identical shared geometry.
      const routeFrame=await geometry();
      assert.equal(routeFrame.accent,theme==='default'||width<=360?'none':'block');
      assert.equal(await retry.count(),0);assert.equal(await empty.count(),0);
      await patch({routeLoading:false});
      await page.waitForFunction(()=>!window.__f.routeLoading);
      // Ensure React has committed, not just the mutable fixture state.
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      await status.waitFor({state:'attached'});const dataFrame=await geometry();
      sameFrame(routeFrame,dataFrame,theme+' route/data');
      await patch({query:'ready'});await status.waitFor({state:'attached'});
      assert.equal(await empty.count(),0,'initial empty query is not confirmed empty until first sync');
      await patch({query:'error'});await error.waitFor();assert.equal(await retry.count(),1);
      sameFrame(dataFrame,await geometry(),theme+' data/error');
      const r=await retry.boundingBox();assert.ok(r&&r.height>=44);
      const calls=await page.evaluate(()=>window.__f.syncCalls);
      await retry.focus();await retry.press('Enter');
      assert.equal(await page.evaluate(()=>window.__f.syncCalls),calls+1);
      await patch({query:'ready',status:'offline',online:false});
      await offline.waitFor();assert.equal(await empty.count(),0);
      sameFrame(dataFrame,await geometry(),theme+' data/offline');
      await patch({status:'success',online:true,lastSyncAt:Date.now()});
      await today.waitFor();await empty.waitFor();await page.getByText('隔離品牌',{exact:true}).waitFor();
      const ownerFrame=await geometry();sameFrame(dataFrame,ownerFrame,theme+' loading/ready owner');
      assert.equal(await page.getByRole('heading',{name:'報名與出攤準備'}).count(),1);
      // Existing local rows remain usable when offline; no fake empty.
      await page.evaluate(()=>window.__patch({rows:window.__f.sample,status:'offline',online:false,lastSyncAt:null,pendingCount:2}));
      await page.getByRole('heading',{name:'隔離今日市集'}).waitFor();
      await page.getByText('目前離線',{exact:true}).waitFor();
      assert.equal(await offline.count(),0);assert.equal(await empty.count(),0);await geometry();
      await page.getByRole('button',{name:'查看開場準備'}).click();
      assert.ok((await page.evaluate(()=>window.__f.routes)).some(x=>x==='/markets/detail/?id=m1&returnTo=today'));
      // Role-known staff fallback reserves the badge space, and owner
      // planning is not exposed in the rendered staff view.
      await patch({staff:true,query:'loading',rows:[],status:'syncing',online:true,pendingCount:0,lastSyncAt:null});
      await status.waitFor({state:'attached'});const staffLoading=await geometry();
      // Assert on the actual shared badge, not its aria-hidden parent.
      const hiddenBadge=page.locator('header div[aria-hidden="true"].inline-flex').filter({hasText:'員工模式'});
      assert.equal(await hiddenBadge.count(),1);
      assert.equal(await hiddenBadge.evaluate(el=>getComputedStyle(el).color),'rgba(0, 0, 0, 0)');
      const placeholderBox=await hiddenBadge.boundingBox();
      assert.ok(placeholderBox&&placeholderBox.height>0);

      await patch({query:'ready',status:'success',lastSyncAt:Date.now()});
      await staffToday.waitFor();await page.getByText('員工模式',{exact:true}).waitFor();
      const staffFrame=await geometry();sameFrame(staffLoading,staffFrame,theme+' loading/ready staff');
      const realBadge=page.locator('header div.inline-flex').filter({hasText:'員工模式'});
      const realBadgeBox=await realBadge.boundingBox();
      assert.ok(realBadgeBox&&Math.abs(realBadgeBox.height-placeholderBox.height)<=1,'shared badge height');
      assert.equal(await realBadge.getAttribute('aria-hidden'),null);
      assert.equal(await page.getByRole('heading',{name:'報名與出攤準備'}).count(),0);
      metrics.push({theme,routeFrame,dataFrame,ownerFrame,staffLoading,staffFrame,placeholderBadgeHeight:placeholderBox.height,realBadgeHeight:realBadgeBox.height});
      console.log('MUX-05d-1b theme PASS '+label+' '+theme);
     }
     // Mount the actual homepage across roles. An older version granted
     // every staff member the shortcuts even with canRecord=false.
     const active = await page.evaluate(() => ({
       ...window.__f.sample[0], status:'paid', startTime:'07:00', endTime:'20:00',
     }));
     const checkout=page.getByRole('button',{name:'記一筆',exact:true});
     for (const [staff,role,free,allowed] of [
       [false,null,false,true],[false,null,true,false],
       [true,'operator',false,true],[true,'viewer',false,false],
     ]) {
       const name='現場驗收 '+(role??(free?'免費':'進階'));
       await patch({staff,role,free,rows:[{...active,name}]});
       await page.getByRole('heading',{name,exact:true}).waitFor();
       assert.equal(await checkout.count(),allowed?1:0,name+' checkout gate');
       const card=page.locator('article').filter({hasText:name});
       const interactions=card.getByRole('region',{name:'記錄互動'});
       // InteractionButtons loads the device's button definitions in an effect.
       // Synchronize with the first real control, not just the heading paint.
       assert.equal(await interactions.count(),allowed?1:0,name+' interaction region');
       if (allowed) await interactions.getByRole('button').first().waitFor({state:'visible'});
       assert.equal(await card.locator('section button').count()>0,allowed,name+' interaction gate');
       assert.doesNotMatch(await card.innerText(),/NT\$|營收|收入/);
       if (allowed) {
         const box=await checkout.boundingBox();
         assert.ok(box&&box.height>=48&&box.width>=44);
         await checkout.click();
         const url=new URL(await page.evaluate(()=>window.__f.routes.at(-1)),'https://mux-fixture.invalid');
         assert.equal(url.searchParams.get('task'),'checkout');
         assert.equal(url.searchParams.get('id'),'m1');
         assert.equal(url.searchParams.get('returnTo'),'today');
       }
       await geometry();
     }
     // Exercise the real web lifecycle adapter, not a replacement hook.
     // Hold the mounted homepage in a synthetic background over midnight;
     // no route navigation, DB refresh or 60-second wait may be needed.
     await page.evaluate(()=>{
      window.__patch({staff:false,query:'ready',rows:window.__f.sample,status:'success',online:true,pendingCount:0,lastSyncAt:Date.now()});
     });
     const morning=page.getByRole('heading',{name:'早安，慢慢準備好今天'});
     const evening=page.getByRole('heading',{name:'晚安，今天也辛苦了'});
     const oldMarket=page.getByRole('heading',{name:'隔離今日市集'});
     await morning.waitFor();await oldMarket.waitFor();
     const originalDate=await page.locator('header h1 + p').innerText();
     await page.evaluate(()=>{
      window.__f.visibility='hidden';
      Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>window.__f.visibility});
      document.dispatchEvent(new Event('visibilitychange'));
     });
     await page.clock.setFixedTime(new Date('2026-12-09T18:00:00+08:00'));
     assert.equal(await morning.count(),1);
     assert.equal(await oldMarket.count(),1);
     const syncCallsBeforeResume=await page.evaluate(()=>window.__f.syncCalls);
     const routesBeforeResume=await page.evaluate(()=>window.__f.routes.length);
     await page.evaluate(()=>{
      window.__f.visibility='visible';
      document.dispatchEvent(new Event('visibilitychange'));
     });
     await evening.waitFor();await empty.waitFor();
     await oldMarket.waitFor({state:'hidden'});
     const newDate=await page.locator('header h1 + p').innerText();
     assert.notEqual(newDate,originalDate);
     assert.match(newDate,/12月9日/);
     assert.equal(await page.evaluate(()=>window.__f.syncCalls),syncCallsBeforeResume,'home clock must not trigger sync');
     assert.equal(await page.evaluate(()=>window.__f.routes.length),routesBeforeResume,'home clock must not navigate');
     await geometry();
     // Route unmount should detach old subscription; remount in active
     // state must start with the current date rather than old cached time.
     await patch({routeLoading:true});await status.waitFor({state:'attached'});
     await patch({routeLoading:false});await evening.waitFor();await empty.waitFor();
     assert.equal(await page.locator('header h1 + p').innerText(),newDate);
     console.log('MUX-05d-2 foreground clock PASS '+label+' '+JSON.stringify({originalDate,newDate}));
     assert.equal(await page.evaluate(()=>window.__f.writeAttempts),0);
     assert.deepEqual(errors,[],label+' browser errors');
     console.log('MUX-05d-1b home geometry '+label+' '+JSON.stringify(metrics));
     passed++;console.log('MUX-05d-1b home loading PASS '+label+' default/coastal/forest route/query/first-sync/error/retry/offline/ready owner/staff');
    }catch(error){
     const diagnostic=await page?.evaluate(()=>({body:document.body.innerText.slice(0,600),scroll:scrollY,theme:document.documentElement.dataset.appearanceStyle,f:window.__f,header:document.querySelector('main header')?.getBoundingClientRect().toJSON()})).catch(()=>null);
     failures.push({label,message:error instanceof Error?error.message:String(error)});
     console.error('MUX-05d-1b failed '+label,diagnostic,error);
    }finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-05d-1b matrix summary '+JSON.stringify({passed,failed:failures.length,failures}));
 assert.equal(passed+failures.length,6);
 assert.equal(failures.length,0,JSON.stringify(failures));
 console.log('Actual home and route fallback, synthetic auth/role/query/sync/brand/photo; no real auth, cloud, native device or actual CLS claim.');
}finally{rmSync(temp,{recursive:true,force:true});}
