import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { deflateSync } from 'node:zlib';
import { join, resolve } from 'node:path';
const root=resolve(import.meta.dirname,'..');
const require=createRequire(join(root,'package.json'));
const {build}=require('esbuild');
assert.ok(process.env.MUX_PLAYWRIGHT_ROOT);
const {chromium,webkit}=createRequire(join(process.env.MUX_PLAYWRIGHT_ROOT,'package.json'))('playwright');
const temp=mkdtempSync(join(tmpdir(),'feria-mux-photo-flow-'));
// A small deterministic raster, not SVG intrinsic sizing or a remote image.
function pngChunk(name,data){
 const type=Buffer.from(name,'ascii'), bytes=Buffer.concat([type,data]);
 let crc=0xffffffff;
 for(const byte of bytes){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
 const len=Buffer.alloc(4),checksum=Buffer.alloc(4);len.writeUInt32BE(data.length);checksum.writeUInt32BE((crc^0xffffffff)>>>0);
 return Buffer.concat([len,bytes,checksum]);
}
const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(160,0);ihdr.writeUInt32BE(120,4);ihdr[8]=8;ihdr[9]=2;
const pixels=Buffer.alloc((1+160*3)*120,128);
for(let y=0;y<120;y++)pixels[y*(1+160*3)]=0;
const pngBase64=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),pngChunk('IHDR',ihdr),pngChunk('IDAT',deflateSync(pixels)),pngChunk('IEND',Buffer.alloc(0))]).toString('base64');
const source="import React,{useReducer} from 'react';\nimport {createRoot} from 'react-dom/client';\nimport {SalesPhotoEvidenceFlowDialog} from './components/markets/SalesPhotoEvidenceFlowDialog';\nimport {reduceSaleCompletionFlow} from './lib/sales/sale-completion-flow';\nimport {installViewportPort} from './lib/platform/viewport-capability';\nconst item={queueId:'photo-1',saleEventId:'sale-1',ownerId:'synthetic-owner',marketId:'synthetic-market',status:'failed_retryable',saleCompletedAt:'2026-12-07T10:00:00Z'};\nconst other={...item,queueId:'photo-2',saleEventId:'sale-2'};\nconst summary={totalAmount:1234567890123,paymentMethod:'cash',itemLabel:'LongSyntheticItem'.repeat(24)};\nconst blob=new Blob([Uint8Array.from(atob('__FIXTURE_PNG_BASE64__'),c=>c.charCodeAt(0))],{type:'image/png'});\nconst payload={queueId:item.queueId,saleEventId:item.saleEventId,image:{blob,width:160,height:120,fileSizeBytes:blob.size},thumbnail:{blob,width:160,height:120,fileSizeBytes:blob.size}};\nwindow.__payload=payload;\nlet sample={height:innerHeight,top:0};const listeners=new Set();\ninstallViewportPort({subscribe(fn){listeners.add(fn);fn(sample);return()=>listeners.delete(fn);}});\nwindow.__sample=v=>{sample=v;listeners.forEach(fn=>fn(v));};window.__listeners=()=>listeners.size;window.__calls=[];window.__refresh=0;window.__back=0;window.__close=0;\nfunction Fixture(){\n const [state,dispatch]=useReducer(reduceSaleCompletionFlow,{view:'closed'});\n const tasks=[{...item,transaction:summary},{...other,transaction:{...summary,itemLabel:'NoLocalImage'}}];\n window.__view=state.view;window.__dispatch=dispatch;\n const open=()=>dispatch({type:'OPEN_PHOTO_TASK',item,summary,returnTo:'closed'});\n function capture(target,source){window.__calls.push(['capture',target.queueId,source]); if(state.view==='pending_list')dispatch({type:'OPEN_PHOTO_TASK',item:target,summary,returnTo:'pending_list'});dispatch({type:'START_CAPTURE'});}\n function preview(target,data){dispatch({type:'OPEN_PREVIEW_TASK',item:target,summary,returnTo:'pending_list',payload:data});}\n function upload(target,data){window.__calls.push(['upload',target.queueId,data===payload]);if(state.view==='pending_list')preview(target,data);dispatch({type:'START_UPLOAD'});}\n return <main className=\"p-4\"><button onClick={open}>開啟拍照流程</button><button onClick={()=>dispatch({type:'OPEN_PENDING_LIST'})}>開啟待補清單</button><SalesPhotoEvidenceFlowDialog state={state} pendingItems={tasks} canHandleItem={it=>it.queueId===item.queueId} onCapture={capture} onPreview={preview} onUpload={upload} onRefresh={()=>window.__refresh++} onBack={()=>{window.__back++;dispatch({type:'BACK'});}} onClose={()=>{window.__close++;dispatch({type:'CLOSE'});}}/></main>;\n}\ncreateRoot(document.getElementById('root')).render(<Fixture/>);".replace('__FIXTURE_PNG_BASE64__',pngBase64);
const stubs={"@/lib/sales/photo-evidence-pending-payload-storage":"export async function getPendingSalesPhotoEvidencePayload(id){return id==='photo-1'?window.__payload:null;}","@/lib/sales/photo-evidence-pending-creation":"export function createLocalPendingSalesPhotoEvidenceCreation(){throw new Error('fixture cannot create records');}","next/image":"import React from 'react';export default function FixtureImage({fill,unoptimized,sizes,style,...props}){if(!unoptimized)throw new Error('private fixture image must be unoptimized');return React.createElement('img',{...props,sizes,style:fill?{position:'absolute',inset:0,width:'100%',height:'100%',...style}:style});}"};
const isolated={name:'mux-fixture-photo-flow',setup(b){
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
     const errors=[];page.on('pageerror',e=>{errors.push(e.stack||e.message);console.error('MUX-04d-1 pageerror '+label,e.stack||e.message);});
     const failedRequests=[];
     page.on('requestfailed',request=>failedRequests.push({scheme:new URL(request.url()).protocol,origin:new URL(request.url()).origin,error:request.failure()?.errorText}));
     // Intercept network requests only. Blob URLs are local object URLs, not network access.
     await page.route(/^https?:\/\//,route=>{
      const url=new URL(route.request().url());
      if(url.origin!=='https://mux-fixture.invalid')return route.abort();
      const assets={'/':{contentType:'text/html',body:html},'/app.js':{contentType:'application/javascript',body:js},'/app.css':{contentType:'text/css',body:css}};
      return assets[url.pathname]?route.fulfill(assets[url.pathname]):route.abort();
     });
     await page.goto('https://mux-fixture.invalid/');
     await page.waitForFunction(()=>window.__view==='closed'&&typeof window.__dispatch==='function').catch(async error=>{console.error('MUX-04d-1 initial mount failed',label,JSON.stringify({errors,body:await page.locator('body').innerText().catch(()=>''),root:await page.locator('#root').innerHTML().catch(()=>'' )}));throw error;});
     assert.deepEqual(errors,[],label+' initial render errors');
     console.log('MUX-04d-1 initial mount PASS '+label);
     const action=name=>page.getByRole('button',{name,exact:true});
     const panel=page.locator('.sales-workbench-panel'),frame=page.locator('.sales-workbench-frame');
     const view=async name=>{await page.waitForFunction(v=>window.__view===v,name);};
     const fit=async loc=>{await loc.scrollIntoViewIfNeeded();await loc.click({trial:true});assert.ok(await loc.evaluate(el=>{const r=el.getBoundingClientRect(),f=el.closest('.sales-workbench-frame').getBoundingClientRect();return r.top>=f.top-2&&r.bottom<=f.bottom+2&&r.left>=f.left-1&&r.right<=f.right+1&&r.height>=44;}),label+' reachable');};
     const shrink=async()=>{await page.evaluate(()=>window.__sample({height:300,top:20}));await page.waitForFunction(()=>{const el=document.querySelector('.sales-workbench-frame');if(!el)return false;const r=el.getBoundingClientRect();return Math.abs(r.height-300)<2&&Math.abs(r.top-20)<2&&el.dataset.viewportCompact==='true';});};
     const noOverflow=async()=>{for(const loc of [frame,panel,panel.locator('.sales-workbench-body')])assert.ok(await loc.evaluate(e=>e.scrollWidth<=e.clientWidth+1),label+' no horizontal overflow');};
     const verifyBlobImage=async alt=>{
      const image=panel.getByRole('img',{name:alt,exact:true});
      await image.waitFor({state:'visible'});await image.scrollIntoViewIfNeeded();
      await page.waitForFunction(alt=>{const img=Array.from(document.images).find(x=>x.alt===alt);return img?.complete&&img.naturalWidth===160&&img.naturalHeight===120&&img.currentSrc.startsWith('blob:');},alt).catch(async error=>{console.error('MUX-04d-1 image decode failed',label,alt,await image.evaluate(img=>({complete:img.complete,width:img.naturalWidth,height:img.naturalHeight,sourceProtocol:img.currentSrc.split(':')[0],loading:img.loading,rect:img.getBoundingClientRect().toJSON()})).catch(()=>null),failedRequests);throw error;});
     };
     const dispatch=async type=>page.evaluate(type=>window.__dispatch(type==='CAPTURE_SELECTED'?{type,payload:window.__payload}:type==='UPLOAD_FAILED'?{type,message:'SyntheticUploadError'.repeat(20)}:{type}),type);
     await action('開啟拍照流程').click();await panel.waitFor({state:'visible'});await view('photo_required');await shrink();await noOverflow();
     await fit(action('稍後補'));await action('稍後補').click();await view('closed');await panel.waitFor({state:'detached'});assert.deepEqual(await page.evaluate(()=>window.__calls),[]);
     await action('開啟待補清單').click();await view('pending_list');await shrink();await noOverflow();
     const cards=panel.locator('article');await cards.nth(0).getByRole('button',{name:'查看這筆成交照片'}).waitFor();
     await verifyBlobImage('待上傳的成交照片');
     const blocked=cards.nth(1).getByRole('button',{name:'稍後再試'});await blocked.waitFor();assert.equal(await blocked.isDisabled(),true);assert.equal(await cards.nth(1).getByRole('button',{name:'從相簿選擇',exact:true}).isDisabled(),true);
     await fit(action('重新整理待補照片'));await action('重新整理待補照片').click();assert.equal(await page.evaluate(()=>window.__refresh),1);
     const preview=cards.nth(0).getByRole('button',{name:'查看這筆成交照片'});await preview.scrollIntoViewIfNeeded();await preview.click();await view('previewing');await noOverflow();await verifyBlobImage('準備上傳的成交照片');
     await fit(action('重新拍照'));await action('重新拍照').click();await view('processing_photo');await dispatch('CAPTURE_CANCELLED');await view('photo_required');
     await fit(action('從相簿選擇'));await action('從相簿選擇').click();await view('processing_photo');await dispatch('CAPTURE_SELECTED');await view('previewing');await verifyBlobImage('準備上傳的成交照片');
     await fit(action('使用這張照片'));await action('使用這張照片').click();await view('uploading');
     for(const name of ['返回待補照片','關閉成交照片視窗','正在儲存照片'])assert.equal(await action(name).isDisabled(),true,label+' upload lock '+name);
     const counters=await page.evaluate(()=>[window.__back,window.__close]);await page.keyboard.press('Escape');assert.deepEqual(await page.evaluate(()=>[window.__back,window.__close]),counters);assert.equal(await page.evaluate(()=>window.__view),'uploading');
     await dispatch('UPLOAD_FAILED');await view('upload_failed');await noOverflow();assert.match(await panel.innerText(),/SyntheticUploadError/);assert.equal(await page.evaluate(()=>window.__calls.filter(x=>x[0]==='upload').length),1,label+' no automatic retry');
     await fit(action('重新上傳'));await action('重新上傳').click();await view('uploading');await dispatch('UPLOAD_SUCCEEDED');await view('completed');await dispatch('DISMISS_COMPLETED');await view('pending_list');
     await page.evaluate(h=>window.__sample({height:h,top:0}),height);await fit(action('關閉成交照片視窗'));await action('關閉成交照片視窗').click();await view('closed');await panel.waitFor({state:'detached'});await page.waitForFunction(()=>window.__listeners()===0);
     assert.deepEqual(await page.evaluate(()=>window.__calls),[['capture','photo-1','camera'],['capture','photo-1','library'],['upload','photo-1',true],['upload','photo-1',true]],label+' exact synthetic callback sequence and payload');
     assert.deepEqual(errors,[],label+' browser errors');
     console.log('MUX-04d-1 photo flow fixture PASS '+label+' compact / cancel / permission / preview / lock / retry / same payload / no real writes');
    }catch(error){console.error('MUX-04d-1 fixture failed '+label,await context.pages()[0]?.evaluate(()=>({view:window.__view,calls:window.__calls,body:document.body.innerText.slice(0,2000),frame:document.querySelector('.sales-workbench-frame')?.getBoundingClientRect().toJSON()})).catch(()=>null));throw error;}finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-04d-1 real React fixture with production reducer; mocked payload read, camera/upload callbacks and Next image wrapper (actual blob image decode); no authenticated or native media operation');
}finally{rmSync(temp,{recursive:true,force:true});}
