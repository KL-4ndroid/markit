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
const temp=mkdtempSync(join(tmpdir(),'stallight-fdr-home-'));
const source="import React from 'react';import {createRoot} from 'react-dom/client';import HomePage from './app/page';window.__calls=[];window.__scenario='owner';const root=createRoot(document.getElementById('root'));let rev=0;window.__render=scenario=>{window.__scenario=scenario;root.render(<HomePage key={++rev}/>);};window.__render('owner');";
const stubs={"next/navigation":"export function useRouter(){return {push(href){window.__calls.push(['push',href])}};}","sonner":"export const toast={error(){},success(){}};","@/components/subscription/SubscriptionExperienceProvider":"export function useSubscriptionExperience(){return {canAnalyze:window.__scenario!=='staff',canRecord:true};}","@/hooks/useHomePhotoReminders":"export function useHomePhotoReminders({canRead}){return {items:canRead&&window.__scenario==='owner'?[{marketId:'fixture-live'}]:[],loading:false,warning:null,canRefresh:false,refresh(){window.__calls.push(['photos'])}};}","@/lib/role-context":"export function useRoleContext(){const staff=window.__scenario==='staff';return {userRole:{ownerId:'fixture-owner',ownerEmail:'fixture@example.invalid',staffRole:staff?'operator':null},isStaff:staff,isOwner:!staff,roleRefreshState:{stage:'ready',isAuthorizationFresh:true,shouldMountProtectedChildren:true,permissions:{isOwner:!staff}}};}","@/lib/supabase/auth-context":"export function useAuth(){return {user:{id:'fixture-actor'}};}","@/lib/sync-context":"export function useSyncContext(){return {status:'synced',pendingCount:0,lastSyncAt:1,isOnline:true,sync(){window.__calls.push(['sync'])}};}","@/hooks/useSync":"export const SyncStatus={SYNCING:'syncing',OFFLINE:'offline',ERROR:'error'};","@/lib/owner-brand":"export const OWNER_BRAND_NAME_UPDATED_EVENT='fixture-brand';export const readCachedOwnerBrandName=()=>null;export const loadOwnerBrandName=async()=> '拾光日子';","@/lib/recurring-operations":"export function canStartScheduledMarket(){return false;}","@/lib/db/hooks":"const base={location:'嘉義公園',status:'paid',startDate:'2026-12-12',endDate:'2026-12-12',operatingStartTime:'10:00',operatingEndTime:'18:00',registrationFee:0,boothCost:0,createdAt:1,updatedAt:1};const markets=[{...base,id:'fixture-live',name:'冬日咖啡小集'},{...base,id:'fixture-pay',name:'冬日手作市集',status:'accepted',startDate:'2026-12-19',endDate:'2026-12-20'},{...base,id:'fixture-wait',name:'森之聖誕市集',status:'registered',startDate:'2026-12-24',endDate:'2026-12-27',location:'非常長的地點地址測試'.repeat(6)}];export function useMarketsQuery(){return {markets:window.__scenario==='empty'||window.__scenario==='error'?[]:markets,isLoading:false,error:window.__scenario==='error'?'測試讀取失敗':null};}export function startMarket(){window.__calls.push(['write']);throw Error('fixture must not write');}"};
const plugin={name:'fdr-fixture',setup(b){b.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'fixture'}:undefined);b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:stubs[args.path],loader:'js',resolveDir:root}));}};
try {
 const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),plugins:[plugin],define:{'process.env.NODE_ENV':'"production"'}});
 const cssFile=join(temp,'app.css');
 execFileSync(process.execPath,[join(root,'node_modules/tailwindcss/lib/cli.js'),'-c',join(root,'tailwind.config.ts'),'-i',join(root,'app/globals.css'),'-o',cssFile],{cwd:root,stdio:'inherit'});
 const assets={'/':{contentType:'text/html',body:'<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><main class="japanese-app" id="root"></main><script src="/app.js"></script></body></html>'},'/app.js':{contentType:'application/javascript',body:bundle.outputFiles[0].text},'/app.css':{contentType:'text/css',body:readFileSync(cssFile,'utf8')}};
 const cases=[[320,568,16],[390,844,16],[844,390,16],[1440,1000,16],[320,568,32],[390,844,32]];
 for(const [engine,driver] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await driver.launch({headless:true});
  try{for(const [width,height,font] of cases){
   const label=engine+'/'+width+'/'+font,context=await browser.newContext({viewport:{width,height},timezoneId:'Asia/Taipei',isMobile:width<1024,hasTouch:width<1024,deviceScaleFactor:1});
   try{
    const page=await context.newPage(),errors=[];page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
    await page.clock.setFixedTime(new Date('2026-12-12T04:00:00Z'));
    await page.route(/^https?:\/\//,route=>{const url=new URL(route.request().url());return url.origin==='https://fdr-fixture.invalid'&&assets[url.pathname]?route.fulfill(assets[url.pathname]):route.abort();});
    await page.goto('https://fdr-fixture.invalid/');
    await page.locator('.coastal-home-hero').waitFor();
    await page.evaluate(f=>document.documentElement.style.fontSize=f+'px',font);
    const check=async()=>{const g=await page.locator('.coastal-home').evaluate(el=>({w:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth,local:el.scrollWidth,client:el.clientWidth}));assert.ok(g.scroll<=g.w+1&&g.local<=g.client+1,label+' overflow '+JSON.stringify(g));};
    await check();
    const cta=page.getByRole('button',{name:'進入現場',exact:true});await cta.waitFor();await cta.scrollIntoViewIfNeeded();assert.ok((await cta.boundingBox()).height>=44);await cta.click();
    const pay=page.getByRole('button',{name:/待繳費 1 場/});await pay.click();
    await page.getByRole('button',{name:/待補照片 1 筆/}).click();
    await page.getByRole('button',{name:'查看全部',exact:true}).click();
    const calls=await page.evaluate(()=>window.__calls);assert.equal(calls.length,4);assert.ok(calls[0][1].includes('fixture-live'));assert.ok(calls[1][1].includes('progress=payment_due'));assert.ok(calls[2][1].includes('pending-photos'));assert.deepEqual(calls[3],['push','/markets']);
    await page.evaluate(()=>window.__render('staff'));await page.getByRole('heading',{name:'你的今日工作'}).waitFor();assert.equal(await page.getByRole('heading',{name:'報名與出攤準備'}).count(),0);assert.equal(await page.getByRole('button',{name:'開始交易',exact:true}).count(),1);await check();
    await page.evaluate(()=>window.__render('empty'));await page.getByRole('button',{name:/今天沒有排定市集/}).waitFor();await check();
    await page.evaluate(()=>window.__render('error'));await page.getByRole('status').filter({hasText:'測試讀取失敗'}).waitFor();await page.getByRole('button',{name:'重新載入'}).click();assert.deepEqual((await page.evaluate(()=>window.__calls)).at(-1),['sync']);await check();
    assert.equal(await page.evaluate(()=>window.__calls.some(x=>x[0]==='write')),false);assert.deepEqual(errors,[],label+' browser errors');
    console.log('FDR coastal home PASS '+label+' owner/staff/empty/error, real HomePage, fake adapters, no writes');
   }finally{await context.close();}
  }}finally{await browser.close();}
 }
}finally{rmSync(temp,{recursive:true,force:true});}
