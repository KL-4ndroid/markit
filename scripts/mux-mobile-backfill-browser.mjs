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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-backfill-'));
const source="import React,{useState} from 'react';\nimport {createRoot} from 'react-dom/client';\nimport {AddRevenueDialog} from './components/markets/AddRevenueDialog';\nimport {installViewportPort} from './lib/platform/viewport-capability';\nimport {navigationStore} from './lib/navigation-store';\nlet sample={height:window.innerHeight,top:0};const listeners=new Set();\ninstallViewportPort({subscribe(fn){listeners.add(fn);fn(sample);return()=>listeners.delete(fn);}});\nwindow.__sample=value=>{sample=value;listeners.forEach(fn=>fn(value));};\nwindow.__listeners=()=>listeners.size;window.__navigation=()=>navigationStore.getVisible();\nwindow.__calls=[];window.__results=[];\nfunction Fixture(){const [open,setOpen]=useState(false);return <main className=\"p-4\"><button onClick={()=>setOpen(true)}>開啟補登</button><AddRevenueDialog actorId={'actor'} brandId={'brand'} canRecordDeal isOpen={open} onClose={()=>setOpen(false)} marketId=\"fixture-market\" selectedDate=\"2026-12-01\" onSalesPhotoEvidenceResult={async result=>{window.__results.push(result);}}/></main>;}\ncreateRoot(document.getElementById('root')).render(<Fixture/>);";
const stubs={"sonner":"export const toast={success(){},error(){},warning(){}};","@/lib/db/hooks":"const products=[{id:'p1',name:'測試商品超長名稱ABCDEFGHIJKLMN',price:300},{id:'p2',name:'第二商品',price:125}];export function useProducts(){return products;}","@/lib/sales/photo-evidence-runtime-enqueue":"export function recordDealWithOptionalSalesPhotoEvidence(payload,date,options){const b=options.backfill;if(!b?.stillAuthorized()||b.scope.userId!=='actor'||b.scope.brandId!=='brand'||b.scope.sessionDate!==date||b.scope.marketId!==payload.marketId)throw Error('invalid backfill authorization');window.__calls.push({payload,date,evidenceContext:options?.evidenceContext??null});return new Promise((resolve,reject)=>{window.__settle=ok=>{window.__settle=undefined;if(ok)resolve({fixture:true});else reject(new Error('synthetic failure'));};});}"};
const isolated={name:'mux-fixture-backfill',setup(b){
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
     const dialog=page.getByRole('dialog',{name:'補登收入'});
     const panel=dialog.locator('.sales-workbench-panel'),frame=dialog.locator('.sales-workbench-frame');
     const field=id=>dialog.locator('#'+id);
     const confirm=()=>dialog.getByRole('button',{name:'確認補登',exact:true});
     const busy=()=>dialog.getByRole('button',{name:'處理中...',exact:true});
     const open=async()=>{await action('開啟補登').click();await panel.waitFor({state:'visible'});await page.waitForFunction(()=>window.__listeners()===1&&!window.__navigation());};
     const closed=async()=>{await panel.waitFor({state:'detached'});await page.waitForFunction(()=>window.__listeners()===0&&window.__navigation());};
     const shrink=async()=>{await page.evaluate(()=>window.__sample({height:300,top:20}));await page.waitForFunction(()=>{const el=document.querySelector('.sales-workbench-frame');if(!el)return false;const r=el.getBoundingClientRect();return Math.abs(r.height-300)<2&&Math.abs(r.top-20)<2&&el.dataset.viewportCompact==='true';});};
     const restore=async()=>{await page.evaluate(h=>window.__sample({height:h,top:0}),height);};
     const fit=async locator=>{await locator.scrollIntoViewIfNeeded();await locator.click({trial:true});assert.ok(await locator.evaluate(el=>{const r=el.getBoundingClientRect(),f=el.closest('.sales-workbench-frame').getBoundingClientRect();return r.top>=f.top-2&&r.bottom<=f.bottom+2&&r.left>=f.left-1&&r.right<=f.right+1;}),label+' action reachable');};
     const noOverflow=async()=>{assert.ok(await frame.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+' frame width');assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+' panel width');};
     const simple=action('簡化輸入'),full=action('完整輸入'),close=action('關閉補登收入視窗');
     await open();assert.equal(await confirm().isDisabled(),true,label+' empty amount disabled');
     const revenue=field('backfill-revenue'),cost=field('backfill-cost'),count=field('backfill-deal-count'),notes=field('backfill-notes');
     await revenue.fill('1200.5');await cost.fill('200.25');await count.fill('2');await notes.fill('隔離補登測試');
     await shrink();assert.equal(await revenue.inputValue(),'1200.5');assert.equal(await notes.inputValue(),'隔離補登測試');
     assert.equal(await revenue.getAttribute('inputmode'),'decimal');assert.equal(await count.getAttribute('inputmode'),'numeric');
     for(const loc of [revenue,cost,count,notes])assert.ok(await loc.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=16),label+' mobile field font');
     await full.click();assert.equal(await confirm().isDisabled(),true,label+' empty cart disabled');
     await simple.click();assert.equal(await revenue.inputValue(),'1200.5',label+' mode switch retains draft');
     await fit(confirm());await noOverflow();await close.click();await closed();
     assert.equal(await page.evaluate(()=>window.__calls.length),0,label+' cancel zero writes');
     await restore();await open();assert.equal(await revenue.inputValue(),'');await revenue.fill('1200.5');await cost.fill('200.25');await count.fill('2');await notes.fill('隔離補登測試');
     await shrink();const mobile=dialog.getByRole('radio',{name:'行動支付',exact:true});await fit(mobile);await mobile.click();
     await fit(confirm());await confirm().click();await busy().waitFor();
     for(const loc of [busy(),close,simple,full,revenue,cost,count,notes,mobile])assert.equal(await loc.isDisabled(),true,label+' simple controls locked');
     await page.keyboard.press('Escape');assert.equal(await panel.isVisible(),true);
     const expectedSimple={payload:{marketId:'fixture-market',isBackfill:true,isManualEntry:true,manualRevenue:1200.5,manualCost:200.25,manualDealCount:2,items:[],totalAmount:1200.5,paymentMethod:'mobile',notes:'隔離補登測試'},date:'2026-12-01',evidenceContext:null};
     assert.deepEqual(await page.evaluate(()=>window.__calls[0]),expectedSimple);
     await page.evaluate(()=>window.__settle(false));await confirm().waitFor();
     assert.equal(await revenue.inputValue(),'1200.5');assert.equal(await notes.inputValue(),'隔離補登測試');assert.equal(await mobile.getAttribute('aria-checked'),'true');assert.equal(await full.isEnabled(),true);
     assert.equal(await page.evaluate(()=>window.__calls.length),1);assert.equal(await page.evaluate(()=>window.__results.length),0);
     await fit(confirm());await confirm().click();await busy().waitFor();assert.deepEqual(await page.evaluate(()=>window.__calls[1]),expectedSimple);
     await page.evaluate(()=>window.__settle(true));await closed();await page.waitForFunction(()=>window.__results.length===1);
     console.log('MUX-04c-1 simple backfill checkpoint PASS '+label+' cancel / draft / lock / retry / exact payload');
     await restore();await open();await full.click();
     // Anchor to the product card: cart actions prepend 移除/增加/減少 to the same name.
     const product=dialog.getByRole('button',{name:/^測試商品超長名稱ABCDEFGHIJKLMN(?:\s|$)/});
     assert.equal(await product.count(),1,label+' unique product card');await product.click();
     const quantity=field('backfill-quantity-p1'),price=field('backfill-price-p1'),fullNotes=field('backfill-full-notes');
     await quantity.fill('3');await price.fill('250.5');await fullNotes.fill('完整補登測試');
     const plus=dialog.getByRole('button',{name:'增加測試商品超長名稱ABCDEFGHIJKLMN數量',exact:true});
     const minus=dialog.getByRole('button',{name:'減少測試商品超長名稱ABCDEFGHIJKLMN數量',exact:true});
     const remove=dialog.getByRole('button',{name:'移除測試商品超長名稱ABCDEFGHIJKLMN',exact:true});
     await plus.click();await minus.click();
     assert.equal(await quantity.inputValue(),'3');assert.equal(await price.inputValue(),'250.5');
     for(const loc of [plus,minus])assert.ok(await loc.evaluate(el=>{const r=el.getBoundingClientRect();return r.width>=44&&r.height>=44;}));
     await shrink();await noOverflow();assert.equal(await quantity.inputValue(),'3');assert.equal(await fullNotes.inputValue(),'完整補登測試');
     const card=dialog.getByRole('radio',{name:'信用卡／轉帳',exact:true});await fit(card);await card.click();
     await fit(confirm());await confirm().click();await busy().waitFor();
     assert.equal(await product.count(),1,label+' product card stays distinct from cart controls');
     for(const loc of [busy(),close,simple,full,quantity,price,fullNotes,product,plus,minus,remove,card])assert.equal(await loc.isDisabled(),true,label+' full controls locked');
     const expectedFull={payload:{marketId:'fixture-market',isBackfill:true,isManualEntry:false,items:[{productId:'p1',quantity:3,price:250.5}],totalAmount:751.5,paymentMethod:'card',notes:'完整補登測試'},date:'2026-12-01',evidenceContext:null};
     await page.keyboard.press('Escape');assert.equal(await panel.isVisible(),true,label+' full busy Escape does not dismiss');
     assert.deepEqual(await page.evaluate(()=>window.__calls[2]),expectedFull);
     await page.evaluate(()=>window.__settle(true));await closed();await page.waitForFunction(()=>window.__results.length===2);
     assert.equal(await page.evaluate(()=>window.__calls.length),3,label+' explicit attempts only');
     assert.deepEqual(errors,[],label+' page errors');
     console.log('MUX-04c-1 backfill fixture PASS '+label+' simple/full / compact / draft / lock / retry / exact payload / no real writes');
    }catch(error){
     console.error('MUX-04c-1 failure '+label,await context.pages()[0]?.evaluate(()=>({frames:[...document.querySelectorAll('.sales-workbench-frame,.sales-workbench-panel,.sales-workbench-body')].map(el=>{const r=el.getBoundingClientRect();return {className:el.className,width:r.width,height:r.height,top:r.top,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};}),calls:window.__calls?.length,listeners:window.__listeners?.()})).catch(()=>null));throw error;
    }finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-04c-1 actual React fixture passed; synthetic writer, not production backfill or native keyboard');
}finally{rmSync(temp,{recursive:true,force:true});}
