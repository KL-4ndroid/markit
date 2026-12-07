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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-navigation-'));
const source="import React,{StrictMode,useState} from 'react';\nimport {createRoot} from 'react-dom/client';\nimport {BottomNavigation} from './components/BottomNavigation';\nimport {NavigationVisibilityLease} from './components/navigation/NavigationVisibilityLease';\nimport {AddRevenueDialog} from './components/markets/AddRevenueDialog';\nimport {navigationStore} from './lib/navigation-store';\nimport {installViewportPort} from './lib/platform/viewport-capability';\nlet sample={height:innerHeight,top:0};const listeners=new Set();\ninstallViewportPort({subscribe(fn){listeners.add(fn);fn(sample);return()=>listeners.delete(fn);}});\nwindow.__calls=[];window.__events=[];navigationStore.subscribe(v=>window.__events.push(v));window.__visible=()=>navigationStore.getVisible();\nwindow.__listeners=()=>listeners.size;\nfunction Revenue({open,onClose}){return <AddRevenueDialog isOpen={open} onClose={onClose} marketId=\"synthetic-market\" selectedDate=\"2026-12-07\"/>;}\nfunction Fixture(){\n const [mounted,setMounted]=useState(true),[stage,setStage]=useState('closed'),[other,setOther]=useState(false),[revenue,setRevenue]=useState(false),[revenueMounted,setRevenueMounted]=useState(true);\n window.__stage=stage;\n window.__set=(key,value)=>({mounted:setMounted,stage:setStage,other:setOther,revenue:setRevenue,revenueMounted:setRevenueMounted}[key])(value);\n return <div className=\"app-chrome-layout\"><BottomNavigation/><main className=\"app-chrome-content p-4\"><button onClick={()=>setStage('choice')}>開啟選單</button><button onClick={()=>setStage('single')}>單次市集</button><button onClick={()=>setStage('fixed')}>固定安排</button><button onClick={()=>setStage('closed')}>關閉表單</button><button onClick={()=>setOther(v=>!v)}>切換第二視窗</button><button onClick={()=>setRevenue(true)}>開啟補登</button><button onClick={()=>setMounted(v=>!v)}>切換頁面</button>\n {mounted&&<><NavigationVisibilityLease active={stage!=='closed'}/>{other&&<NavigationVisibilityLease active={true}/>}</>}\n {revenueMounted&&<Revenue open={revenue} onClose={()=>setRevenue(false)}/>}\n </main></div>;\n}\nconst root=createRoot(document.getElementById('root'));window.__unmount=()=>root.unmount();\nroot.render(<StrictMode><Fixture/></StrictMode>);";
const stubs={"sonner":"export const toast={success(){},error(){},warning(){}};","@/lib/db/hooks":"export function useProducts(){return [];}","@/lib/sales/photo-evidence-runtime-enqueue":"export function recordDealWithOptionalSalesPhotoEvidence(...args){window.__calls.push(args);throw new Error('fixture must not write');}","next/link":"import React from 'react';export default function Link(props){return React.createElement('a',props);}","next/navigation":"export function usePathname(){return '/markets';}","@/lib/role-context":"export function useRoleContext(){return {isStaff:false,roleRefreshState:{isAuthorizationFresh:true}};}","@/components/subscription/SubscriptionExperienceProvider":"export function useSubscriptionExperience(){return {tier:'advanced',navigationTier:'advanced'};}"};
const isolated={name:'mux-fixture-navigation',setup(b){
 b.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'mux-fixture'}:undefined);
 b.onLoad({filter:/.*/,namespace:'mux-fixture'},args=>({contents:stubs[args.path],loader:'js',resolveDir:root}));
}};
try{
 const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),plugins:[isolated],define:{'process.env.NODE_ENV':'"development"'}});
 const js=bundle.outputFiles[0].text;
 const cssFile=join(temp,'app.css');
 execFileSync(process.execPath,[join(root,'node_modules/tailwindcss/lib/cli.js'),'-c',join(root,'tailwind.config.ts'),'-i',join(root,'app/globals.css'),'-o',cssFile],{cwd:root,stdio:'inherit'});
 const css=readFileSync(cssFile,'utf8');
 const html='<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>';
 for(const [engine,driver] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await driver.launch({headless:true});
  try{
   for(const [width,height] of [[320,568],[390,844],[844,390]]){
    const label=engine+'/'+width;
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    try{
     const page=await context.newPage();page.setDefaultTimeout(8000);
     const errors=[];page.on('pageerror',e=>errors.push(e.message));
     await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!=='https://mux-fixture.invalid')return route.abort();
      const assets={'/':{contentType:'text/html',body:html},'/app.js':{contentType:'application/javascript',body:js},'/app.css':{contentType:'text/css',body:css}};
      return assets[url.pathname]?route.fulfill(assets[url.pathname]):route.abort();
     });
     await page.goto('https://mux-fixture.invalid/');
     await page.waitForFunction(()=>typeof window.__set==='function');
     const action=name=>page.getByRole('button',{name,exact:true});
     const nav=page.locator('nav.fixed[aria-label="主要導覽"]');
     const set=async(key,value)=>page.evaluate(([k,v])=>window.__set(k,v),[key,value]);
     const state=async visible=>{await page.waitForFunction(v=>window.__visible()===v&&document.querySelector('nav.fixed[aria-label="主要導覽"]')?.dataset.navigationVisible===String(v),visible);};
     const stage=async name=>page.waitForFunction(n=>window.__stage===n,name);
     const events=()=>page.evaluate(()=>window.__events.slice());
     await state(true);assert.equal(await nav.getByRole('link').count(),5);assert.equal(await nav.locator('[aria-current="page"]').getAttribute('href'),'/markets');
     await action('開啟選單').click();await state(false);const afterChoice=await events();
     await action('單次市集').click();await stage('single');await state(false);assert.deepEqual(await events(),afterChoice,label+' no visibility change on choice to single');
     await action('固定安排').click();await stage('fixed');await state(false);assert.deepEqual(await events(),afterChoice,label+' no visibility change on single to fixed');
     await action('切換第二視窗').click();await state(false);
     await action('關閉表單').click();await stage('closed');await state(false);
     await action('切換第二視窗').click();await state(true);
     await action('開啟選單').click();await state(false);
     await action('開啟補登').click();const panel=page.locator('.sales-workbench-panel');await panel.waitFor({state:'visible'});await state(false);
     await page.waitForFunction(()=>window.__listeners()===1);
     await panel.getByRole('button',{name:'關閉補登收入視窗'}).click();await panel.waitFor({state:'detached'});await state(false);await page.waitForFunction(()=>window.__listeners()===0);
     await action('開啟補登').click();await panel.waitFor({state:'visible'});await state(false);
     await set('mounted',false);await state(false);await set('revenueMounted',false);await panel.waitFor({state:'detached'});await state(true);await page.waitForFunction(()=>window.__listeners()===0);
     await set('revenue',false);await set('revenueMounted',true);await state(true);
     await set('stage','closed');await set('mounted',true);await stage('closed');await state(true);
     for(let i=0;i<3;i++){await action('開啟選單').click();await state(false);await action('關閉表單').click();await state(true);}
     await action('開啟選單').click();await state(false);await action('切換第二視窗').click();await state(false);
     await page.evaluate(()=>window.__unmount());await page.waitForFunction(()=>window.__visible()&&window.__listeners()===0);
     assert.deepEqual(await page.evaluate(()=>window.__calls),[]);assert.deepEqual(errors,[],label+' browser errors');
     console.log('MUX-05b-1 navigation lifecycle PASS '+label+' strict replay / choice handoff / independent lease / actual revenue / route unmount / repeated reopen / no writes');
    }catch(error){console.error('MUX-05b-1 fixture failed '+label,await context.pages()[0]?.evaluate(()=>({visible:window.__visible?.(),stage:window.__stage,events:window.__events,body:document.body.innerText.slice(0,1200)})).catch(()=>null));throw error;}finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-05b-1 actual React navigation subscription and backfill with synthetic parent surfaces; development StrictMode, no authenticated app or native touch');
}finally{rmSync(temp,{recursive:true,force:true});}
