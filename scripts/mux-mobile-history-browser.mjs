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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-history-'));
const source="import React,{useState} from 'react';import {createRoot} from 'react-dom/client';import {DailyDealsModal} from './components/markets/DailyDealsModal';import {DailyTransactionLog} from './components/markets/DailyTransactionLog';import {installViewportPort} from './lib/platform/viewport-capability';\nconst longName='LongUnbrokenSyntheticProduct'.repeat(12);const deals=[{id:'d-old',type:'deal_closed',timestamp:1000,payload:{totalAmount:1234567890123,paymentMethod:'cash',items:[{productId:'p1',productName:longName,quantity:1,price:1234567890123}]}},{id:'d-new',type:'deal_closed',timestamp:2000,payload:{totalAmount:300,paymentMethod:'mobile',items:[],isManualEntry:true,manualDealCount:2}}];\nlet sample={height:innerHeight,top:0};const listeners=new Set();installViewportPort({subscribe(fn){listeners.add(fn);fn(sample);return()=>listeners.delete(fn);}});window.__sample=v=>{sample=v;listeners.forEach(fn=>fn(v));};window.__listeners=()=>listeners.size;window.__calls=[];window.__selected=[];\nfunction Fixture(){const [open,setOpen]=useState(false);const [allowed,setAllowed]=useState(false);return <main className=\"p-4\"><button onClick={()=>setOpen(true)}>開啟成交列表</button><button onClick={()=>setAllowed(true)}>允許測試刪除</button><DailyDealsModal isOpen={open} onClose={()=>setOpen(false)} date=\"2026-12-01\" deals={deals} highlightedDealId=\"d-old\" onDealClick={d=>window.__selected.push(d.id)}/><DailyTransactionLog marketId=\"fixture-market\" date=\"2026-12-01\" allowDelete={allowed} deleteActorId=\"fixture-actor\" deleteSameDayOnly={true}/></main>;}createRoot(document.getElementById('root')).render(<Fixture/>);";
const stubs={"sonner":"export const toast={success(){},error(){}};","@/lib/events/active-event-service":"const longName='LongUnbrokenSyntheticProduct'.repeat(12);const deals=[{id:'d-old',type:'deal_closed',timestamp:1000,payload:{totalAmount:1234567890123,paymentMethod:'cash',items:[{productId:'p1',productName:longName,quantity:1,price:1234567890123}]}},{id:'d-new',type:'deal_closed',timestamp:2000,payload:{totalAmount:300,paymentMethod:'mobile',items:[],isManualEntry:true,manualDealCount:2}}];export async function getActiveDealEventsForDate(){return deals;} export async function getActiveInteractionEventsForDate(){return [{id:'i-one',type:'interaction_recorded',timestamp:3000,payload:{interactionType:'test'}}];}","@/lib/interaction-buttons-store":"export function getInteractionButtons(){return [{id:'test',label:'測試互動'+ 'LongUnbrokenText'.repeat(20),emoji:'📝'}];}","@/lib/markets/event-deletion-service":"function remove(type,id,options){window.__calls.push({type,id,options});return new Promise((resolve,reject)=>{window.__settle=ok=>{window.__settle=undefined;ok?resolve():reject(new Error('synthetic failure'));};});}export function deleteDealEventById(id,opts){return remove('deal',id,opts);}export function deleteInteractionEventById(id,opts){return remove('interaction',id,opts);}"};
const isolated={name:'mux-fixture-history',setup(b){
 b.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'mux-fixture'}:undefined);
 b.onLoad({filter:/.*/,namespace:'mux-fixture'},args=>({contents:stubs[args.path],loader:'js',resolveDir:root}));
}};
try{
 const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),plugins:[isolated],define:{'process.env.NODE_ENV':'"production"'}});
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
     const action=name=>page.getByRole('button',{name,exact:true});
     const dialog=page.getByRole('dialog'),panel=dialog.locator('.sales-workbench-panel'),frame=dialog.locator('.sales-workbench-frame');
     const shrink=async()=>{await page.evaluate(()=>window.__sample({height:300,top:20}));await page.waitForFunction(()=>{const el=document.querySelector('.sales-workbench-frame');if(!el)return false;const r=el.getBoundingClientRect();return Math.abs(r.height-300)<2&&Math.abs(r.top-20)<2&&el.dataset.viewportCompact==='true';});};
     const fit=async locator=>{await locator.scrollIntoViewIfNeeded();await locator.click({trial:true});assert.ok(await locator.evaluate(el=>{const r=el.getBoundingClientRect(),f=el.closest('.sales-workbench-frame').getBoundingClientRect();return r.top>=f.top-2&&r.bottom<=f.bottom+2&&r.left>=f.left-1&&r.right<=f.right+1;}),label+' action reachable');};
     const noOverflow=async()=>{assert.ok(await frame.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+' frame width');assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+' panel width');};
     const closed=async()=>{await panel.waitFor({state:'detached'});await page.waitForFunction(()=>window.__listeners()===0);};
     await page.getByText(/測試互動LongUnbrokenText/).waitFor();
     const deletes=page.getByRole('button',{name:'刪除記錄',exact:true});
     assert.equal(await deletes.count(),0,label+' denied delete invisible');
     await action('開啟成交列表').click();await panel.waitFor({state:'visible'});await page.waitForFunction(()=>window.__listeners()===1);
     const highlighted=dialog.getByText('剛新增',{exact:true});
     assert.equal(await highlighted.count(),1);const highlightedCard=highlighted.locator('..').getByRole('button');
     assert.match(await highlightedCard.innerText(),/LongUnbrokenSyntheticProduct/);
     await shrink();await noOverflow();
     const second=dialog.getByRole('button',{name:/總額紀錄（無商品明細）/});
     await fit(second);await second.click();assert.deepEqual(await page.evaluate(()=>window.__selected),['d-new']);
     const close=dialog.getByRole('button',{name:'關閉',exact:true});await fit(close);await close.click();await closed();
     assert.equal(await page.evaluate(()=>window.__calls.length),0);
     await action('允許測試刪除').click();await deletes.first().waitFor();
     assert.equal(await deletes.count(),3);
     for(const size of await deletes.evaluateAll(els=>els.map(el=>{const r=el.getBoundingClientRect();return [r.width,r.height]})))assert.ok(size.every(v=>v>=44),label+' delete touch size');
     const interaction=page.getByText(/測試互動LongUnbrokenText/).locator('xpath=ancestor::div[contains(@class,"group")][1]').getByRole('button',{name:'刪除記錄'});
     const deal=page.getByText('手動輸入 - 2 筆',{exact:true}).locator('xpath=ancestor::div[contains(@class,"group")][1]').getByRole('button',{name:'刪除記錄'});
     await deal.click();await panel.waitFor({state:'visible'});await shrink();await noOverflow();
     const cancel=dialog.getByRole('button',{name:'取消',exact:true}),confirm=dialog.getByRole('button',{name:'確認刪除',exact:true});
     await fit(cancel);await cancel.click();await closed();assert.equal(await page.evaluate(()=>window.__calls.length),0,label+' cancel no delete');
     await interaction.click();await panel.waitFor({state:'visible'});await shrink();await noOverflow();
     await page.keyboard.press('Escape');await closed();assert.equal(await page.evaluate(()=>window.__calls.length),0,label+' Escape no delete');
     await deal.click();await panel.waitFor({state:'visible'});await shrink();await fit(confirm);await confirm.click();
     const busy=dialog.getByRole('button',{name:'刪除中...',exact:true});await busy.waitFor();assert.equal(await busy.isDisabled(),true);assert.equal(await cancel.isDisabled(),true);
     await page.keyboard.press('Escape');assert.equal(await panel.isVisible(),true,label+' pending Escape guard');
     // Click outside the panel, in the viewport top margin. Headless UI must not dismiss a pending deletion.
     await page.mouse.click(2,22);assert.equal(await panel.isVisible(),true,label+' pending outside guard');
     const expected={type:'deal',id:'d-new',options:{allowDelete:true,ownActorId:'fixture-actor',sameDayOnly:true}};
     assert.deepEqual(await page.evaluate(()=>window.__calls),[expected]);
     await page.evaluate(()=>window.__settle(false));await confirm.waitFor();assert.equal(await cancel.isEnabled(),true);assert.equal(await page.evaluate(()=>window.__calls.length),1,label+' no auto retry');
     await fit(confirm);await confirm.click();await busy.waitFor();assert.deepEqual(await page.evaluate(()=>window.__calls),[expected,expected]);
     await page.evaluate(()=>window.__settle(true));await closed();await page.getByText('手動輸入 - 2 筆',{exact:true}).waitFor();
     await interaction.click();await panel.waitFor({state:'visible'});await shrink();await fit(confirm);await confirm.click();await busy.waitFor();
     assert.deepEqual(await page.evaluate(()=>window.__calls[2]),{type:'interaction',id:'i-one',options:{allowDelete:true,ownActorId:'fixture-actor',sameDayOnly:true}});
     await page.evaluate(()=>window.__settle(true));await closed();assert.equal(await page.evaluate(()=>window.__calls.length),3);
     assert.deepEqual(errors,[],label+' page errors');
     console.log('MUX-04c-2a history fixture PASS '+label+' highlight / compact / permissions / cancel / lock / retry / exact delete options / no real deletion');
    }catch(error){console.error('MUX-04c-2a failure '+label,await context.pages()[0]?.evaluate(()=>({frames:[...document.querySelectorAll('.sales-workbench-frame,.sales-workbench-panel')].map(el=>{const r=el.getBoundingClientRect();return {width:r.width,height:r.height,top:r.top,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};}),calls:window.__calls?.length,listeners:window.__listeners?.()})).catch(()=>null));throw error;}
    finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-04c-2a real React fixture passed; synthetic read/delete services, not production deletion');
}finally{rmSync(temp,{recursive:true,force:true});}
