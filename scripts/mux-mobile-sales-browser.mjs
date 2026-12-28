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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-sales-'));
const source="import React,{useState} from 'react';\nimport {createRoot} from 'react-dom/client';\nimport {OperatingMarketWorkbench} from './components/markets/OperatingMarketWorkbench';\nimport {installViewportPort} from './lib/platform/viewport-capability';\nlet sample={height:window.innerHeight,top:0};const listeners=new Set();\ninstallViewportPort({subscribe(fn){listeners.add(fn);fn(sample);return()=>listeners.delete(fn);}});\nwindow.__sample=value=>{sample=value;listeners.forEach(fn=>fn(value));};\nwindow.__listeners=()=>listeners.size;\nwindow.__calls=[];window.__lookups=[];window.__results=[];\nfunction Fixture(){const [allowed,setAllowed]=useState(true);return <main className=\"p-4\"><button onClick={()=>setAllowed(false)}>停止營業權限</button><OperatingMarketWorkbench marketId=\"fixture-market\" scope={{userId:'u',brandId:'b',sessionDate:'2026-12-26'}} canRecordDeal={allowed} salesPhotoEvidenceRequired={false} pendingPhotoCount={0} onOpenPendingPhotos={()=>{}} onSalesPhotoEvidenceResult={async result=>{window.__results.push(result);}}/></main>;}\ncreateRoot(document.getElementById('root')).render(<Fixture/>);";
const stubs={"next/link":"import React from 'react';export default function Link({href,children,...props}){return React.createElement('a',{href,...props},children);}","sonner":"export const toast={success(){},error(){},warning(){}};","@/lib/db/hooks":`
  const products=[{id:'p1',name:'測試商品超長名稱ABCDEFGHIJKLMN',price:300,category:'accessory'},
    {id:'p2',name:'第二商品',price:800,category:'other'}].map(p=>({...p,isActive:true,stock:5,owner_id:'b'}));
  window.__changePrice=price=>{products[1].price=price;};
  export function useProductsQuery({ownerId}){if(ownerId!=='b')throw Error('brand missing');return {products,isLoading:false,error:null};}`,
  "@/lib/sales/use-sale-sync-label":"export function useSaleSyncLabel(){return '本機已記 · 待同步';}",
  "@/components/products/ProductCoverPhotoImage":"export function ProductCoverPhotoImage({fallback}){return fallback;}",
  "@/lib/sales/live-sale-checks":`
    export function prepareSaleWriter(){return {eventId:'id-'+(window.__calls.length+1),writer(){throw Error('no real writes');}};}
    export async function settlePending(){return true;}
    export async function verifyPending(scope,id){window.__lookups.push(id);return window.__recovery;}`,
  "@/lib/sales/photo-evidence-runtime-enqueue":`
    import {UnknownResultError} from '@/lib/sales/submission-controller';
    export function recordDealWithOptionalSalesPhotoEvidence(payload,date) {
      if(date!==undefined)throw Error('live should not backfill');
      window.__calls.push(payload);
      const id='id-'+window.__calls.length;
      return new Promise((resolve,reject)=>{
        window.__settle=ok=>{
          window.__settle=undefined;
          const transaction={dealEventId:id,totalAmount:payload.totalAmount,paymentMethod:payload.paymentMethod};
          if(ok==='unknown'){window.__recovery=transaction;reject(new UnknownResultError(id));}
          else if(ok)resolve({dealEventId:id,transaction,evidence:{status:'not_required'}});
          else reject(new Error('synthetic failure'));
        };
      });
    }`};
const isolated={name:'mux-fixture-sales',setup(b){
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
     const dialog=page.getByRole('dialog');
     const panel=dialog.locator('.sales-workbench-panel');
     const frame=dialog.locator('.sales-workbench-frame');
     // Checkout CTA uses a template literal (NT + amount); product cards use JSX text NT$ followed by an expression.
     const quickDone=()=>dialog.getByRole('button',{name:/^完成收款 NT\d/});
     const productDone=()=>dialog.getByRole('button',{name:/^完成交易 NT\d/});
     const open=async name=>{await action(name).click();await panel.waitFor({state:'visible'});await page.waitForFunction(()=>window.__listeners()===1);};
     const close=async()=>{await action('關閉收款面板').click();await panel.waitFor({state:'detached'});await page.waitForFunction(()=>window.__listeners()===0);};
     const shrink=async()=>{await page.evaluate(()=>window.__sample({height:300,top:20}));await page.waitForFunction(()=>{const el=document.querySelector('.sales-workbench-frame');if(!el)return false;const r=el.getBoundingClientRect();return Math.abs(r.height-300)<2&&Math.abs(r.top-20)<2&&el.dataset.viewportCompact==='true';});};
     const restore=async()=>{await page.evaluate(h=>window.__sample({height:h,top:0}),height);};
     const fit=async locator=>{await locator.scrollIntoViewIfNeeded();await locator.click({trial:true});assert.ok(await locator.evaluate(el=>{const r=el.getBoundingClientRect(),f=el.closest('.sales-workbench-frame').getBoundingClientRect();return r.top>=f.top-2&&r.bottom<=f.bottom+2&&r.left>=f.left-1&&r.right<=f.right+1;}),label+' reachable');};
     const noOverflow=async()=>{assert.ok(await frame.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+' frame width');assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+' panel width');};
     await open('記一筆');
     assert.equal(await quickDone().isDisabled(),true,label+' empty disabled');
     assert.match(await quickDone().innerText(),/完成收款 NT0 · 現金/,label+' empty amount label');
     await action('9').click();for(let i=0;i<6;i++)await action('00').click();
     await noOverflow();
     await action('清除金額').click();
     assert.equal(await quickDone().isDisabled(),true,label+' pointer clear resets amount');
     await action('9').click();
     await action('1').focus();
     await page.keyboard.press('Shift+Tab');
     assert.equal(await action('清除金額').evaluate(el=>el===document.activeElement),true,label+' keyboard reaches clear amount');
     await page.keyboard.press('Space');
     assert.equal(await quickDone().isDisabled(),true,label+' keyboard clear resets amount');
     assert.equal(await page.evaluate(()=>window.__calls.length),0,label+' keyboard clear records nothing');
     await action('3').click();await action('00').click();
     await shrink();
     const mobile=dialog.getByRole('radio',{name:'行動支付',exact:true});
     await fit(mobile);await mobile.click();
     assert.equal(await mobile.getAttribute('aria-checked'),'true');
     assert.match(await quickDone().innerText(),/300.*行動支付/);
     await fit(quickDone());
     assert.equal(await quickDone().evaluate(el=>getComputedStyle(el).position),'static',label+' compact action not sticky');
     await noOverflow();
     await close();
     assert.equal(await page.evaluate(()=>window.__calls.length),0,label+' cancel zero writes');
     await restore();await open('記一筆');
     assert.equal(await quickDone().isEnabled(),true,label+' close retains draft');
     assert.match(await quickDone().innerText(),/300.*行動支付/,label+' amount and payment restored');
     await shrink();await mobile.click();await quickDone().click();
     const busy=dialog.getByRole('button',{name:'正在記錄交易',exact:true});
     await busy.waitFor();
     assert.equal(await busy.isDisabled(),true);assert.equal(await action('關閉收款面板').isDisabled(),true);
     assert.equal(await action('1').isDisabled(),true);assert.equal(await mobile.isDisabled(),true);
     await page.keyboard.press('Escape');assert.equal(await panel.isVisible(),true,label+' busy Escape does not dismiss');
     assert.deepEqual(await page.evaluate(()=>window.__calls),[{marketId:'fixture-market',dealDate:'2026-12-26',items:[],totalAmount:300,paymentMethod:'mobile',isManualEntry:true,manualRevenue:300,manualDealCount:1}]);
     await page.evaluate(()=>window.__settle(true));await panel.waitFor({state:'detached'});
     await page.waitForFunction(()=>window.__results.length===1&&window.__listeners()===0);
     console.log('MUX-04b quick checkout checkpoint PASS '+label+' cancel / compact / lock / exact payload / callback');
     await restore();await open('記一筆');
     const quickTab=dialog.getByRole('tab',{name:/快速記帳/});
     const productsTab=dialog.getByRole('tab',{name:/商品點單/});
     assert.equal(await quickTab.getAttribute('aria-selected'),'true',label+' preference quick');
     await productsTab.click();
     // Select by stable product identity; independently verify the literal currency text.
     const product=dialog.getByRole('button',{name:/測試商品超長名稱ABCDEFGHIJKLMN/}).filter({hasText:'NT$300'});
     assert.match(await product.innerText(),/NT\$300/,label+' product unit price');
     assert.equal(await productDone().isDisabled(),true,label+' empty product cart disabled');
     await product.click();
     const plus=dialog.getByRole('button',{name:/^增加 測試商品超長名稱.* 數量$/});
     const minus=dialog.getByRole('button',{name:/^減少 測試商品超長名稱.* 數量$/});
     await plus.click();await plus.click();await minus.click();
     for(const button of [plus,minus])assert.ok(await button.evaluate(el=>{const r=el.getBoundingClientRect();return r.width>=44&&r.height>=44;}));
     assert.match(await productDone().innerText(),/600.*現金/,label+' quantity controls produce expected total');
     await shrink();await noOverflow();
     const card=dialog.getByRole('radio',{name:'信用卡／轉帳',exact:true});
     await fit(card);await card.click();
     assert.match(await productDone().innerText(),/600.*信用卡／轉帳/);
     await fit(productDone());await productDone().click();
     await busy.waitFor();assert.equal(await plus.isDisabled(),true);
     await page.keyboard.press('Escape');assert.equal(await panel.isVisible(),true);
     const expected={marketId:'fixture-market',dealDate:'2026-12-26',items:[{productId:'p1',quantity:2,price:300}],totalAmount:600,paymentMethod:'card'};
     assert.deepEqual(await page.evaluate(()=>window.__calls[1]),expected);
     await page.evaluate(()=>window.__settle(false));
     await productDone().waitFor();
     assert.equal(await productDone().isEnabled(),true,label+' retry unlocked');
     assert.equal(await action('關閉收款面板').isEnabled(),true,label+' close unlocked after failure');
     assert.equal(await plus.isEnabled(),true,label+' quantity unlocked after failure');
     assert.equal(await page.evaluate(()=>window.__calls.length),2,label+' failure does not automatically resubmit');
     assert.equal(await page.evaluate(()=>window.__results.length),1,label+' failure does not emit completion');
     assert.equal(await card.getAttribute('aria-checked'),'true',label+' retry retains payment');
     assert.match(await productDone().innerText(),/600.*信用卡／轉帳/,label+' retry retains cart');
     await restore();await productDone().click();await busy.waitFor();
     assert.deepEqual(await page.evaluate(()=>window.__calls[2]),expected,label+' exact retry payload');
     await page.evaluate(()=>window.__settle(true));await panel.waitFor({state:'detached'});
     await page.waitForFunction(()=>window.__results.length===2&&window.__listeners()===0);
     assert.equal(await page.evaluate(()=>window.__calls.length),3,label+' one call per explicit attempt');
     await open('記一筆');
     assert.equal(await productsTab.getAttribute('aria-selected'),'true',label+' preferred mode follows last recorded sale');
     assert.equal(await productDone().isDisabled(),true,label+' only committed draft cleared');
     const second=dialog.getByRole('button',{name:/第二商品/}).filter({hasText:'NT$800'});
     await second.click();await second.click();await card.click();
     await quickTab.click();
     await action('8').click();await action('8').click();await action('0').click();await mobile.click();
     await quickDone().click();await busy.waitFor();
     assert.equal(await productsTab.isDisabled(),true,label+' no switch during write');
     await page.evaluate(()=>window.__settle(true));await panel.waitFor({state:'detached'});
     await open('記一筆');
     assert.equal(await quickTab.getAttribute('aria-selected'),'true');
     await productsTab.click();
     assert.match(await productDone().innerText(),/1,600.*信用卡／轉帳/,label+' interrupting quick sale preserved two items and payment');
     if(width===390){
       const other=await context.newPage();
       await other.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<main></main>'}));
       await other.goto('https://mux-fixture.invalid/second');
       const key='mist-v3:pending:'+JSON.stringify(['u','b','fixture-market','2026-12-26']);
       await other.evaluate(k=>localStorage.setItem(k,JSON.stringify({
         version:1,createdAt:1,updatedAt:1,phase:'committing',mode:'quick',eventId:'other-sale',
         scope:{userId:'u',brandId:'b',marketId:'fixture-market',sessionDate:'2026-12-26'},
       })),key);
       await action('核對原交易').waitFor();
       assert.equal(await busy.isDisabled(),true,label+' second tab temporarily locks the checkout action');
       assert.equal(await productsTab.isDisabled(),true,label+' the cart cannot bypass the sibling lock');
       await other.evaluate(k=>localStorage.removeItem(k),key);
       await other.close();await page.bringToFront();
       await action('核對原交易').waitFor({state:'detached'});
       assert.equal(await productDone().isEnabled(),true,label+' second tab finished, workspace unlocked');
       assert.match(await productDone().innerText(),/1,600.*信用卡／轉帳/,label+' another tab cannot clear the cart');
       assert.equal(await page.evaluate(()=>window.__calls.length),4,label+' no submission on storage notification');
     }
     await page.evaluate(()=>window.__changePrice(820));await quickTab.click();await productsTab.click();
     assert.equal(await productDone().isDisabled(),true,label+' changed price requires confirmation');
     await dialog.getByRole('button',{name:/確認套用/}).click();
     assert.match(await productDone().innerText(),/1,640.*信用卡／轉帳/);
     await productDone().click();await busy.waitFor();
     await page.evaluate(()=>window.__settle('unknown'));
     await action('核對原交易').waitFor();
     assert.equal(await quickTab.isDisabled(),true,label+' unresolved order prevents switching');
     assert.equal(await busy.isDisabled(),true,label+' no second submission');
     await close();await open('記一筆');
     await action('核對原交易').click();await panel.waitFor({state:'detached'});
     assert.deepEqual(await page.evaluate(()=>window.__lookups),['id-5'],label+' check original id only');
     assert.equal(await page.evaluate(()=>window.__calls.length),5,label+' no extra record on verification');
     await action('停止營業權限').click();await action('記一筆').waitFor({state:'detached'});
     assert.equal(await dialog.count(),0,label+' capability gate unchanged');
     assert.deepEqual(errors,[],label+' page errors');
     console.log('MUX-04b sales fixture PASS '+label+' compact / cancel / processing / exact payload / retry / no real writes');
    }catch(error){
     console.error('MUX-04b fixture failure '+label,await context.pages()[0]?.evaluate(()=>({frame:[...document.querySelectorAll('.sales-workbench-frame,.sales-workbench-panel,.sales-workbench-body')].map(el=>{const r=el.getBoundingClientRect();return {className:el.className,width:r.width,height:r.height,top:r.top,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};}),buttons:[...document.querySelectorAll('.sales-workbench-panel button')].filter(el=>el.getClientRects().length>0).map(el=>({label:el.getAttribute('aria-label')||el.textContent.trim(),disabled:el.disabled})),calls:window.__calls?.length,listeners:window.__listeners?.()})).catch(()=>null));
     throw error;
    }finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-04b actual React fixture passed; synthetic writer and capability, not authenticated sale or native touch');
}finally{rmSync(temp,{recursive:true,force:true});}
