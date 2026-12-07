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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-photo-album-'));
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
const source="import React,{useState} from 'react';\nimport {createRoot} from 'react-dom/client';\nimport {SalesPhotoEvidenceOwnerAlbumRouteSection} from './components/markets/SalesPhotoEvidenceOwnerAlbumRouteSection';\nimport {installViewportPort} from './lib/platform/viewport-capability';\nlet sample={height:innerHeight,top:0};const listeners=new Set();\ninstallViewportPort({subscribe(fn){listeners.add(fn);fn(sample);return()=>listeners.delete(fn);}});\nwindow.__sample=v=>{sample=v;listeners.forEach(fn=>fn(v));};window.__listeners=()=>listeners.size;\nwindow.__images=[];window.__deletes=[];window.__failFull=false;window.__revoked=[];window.__created=[];\nconst realCreate=URL.createObjectURL.bind(URL),realRevoke=URL.revokeObjectURL.bind(URL);\nURL.createObjectURL=blob=>{const url=realCreate(blob);window.__created.push(url);return url;};\nURL.revokeObjectURL=url=>{window.__revoked.push(url);realRevoke(url);};\nwindow.__blob=new Blob([Uint8Array.from(atob('__FIXTURE_PNG_BASE64__'),c=>c.charCodeAt(0))],{type:'image/png'});\nconst common={owner_id:'synthetic-owner',market_id:'synthetic-market',sale_completed_at:'2026-12-07T10:00:00Z'};\nconst initial=[{...common,id:'uploaded',sale_id:'sale-1',status:'uploaded',r2_object_key:'synthetic-image',r2_thumbnail_key:'synthetic-thumbnail',expires_at:'2099-01-01T00:00:00Z'},{...common,id:'expired',sale_id:'sale-2',status:'expired',r2_object_key:'expired-image',expires_at:'2020-01-01T00:00:00Z'},{...common,id:'pending',sale_id:'sale-3',status:'pending_capture'},{...common,id:'foreign',owner_id:'other-owner',status:'uploaded',r2_object_key:'foreign-image'}];\nconst dealEvents=['sale-1','sale-2','sale-3'].map(id=>({id,type:'deal_closed',timestamp:Date.parse(common.sale_completed_at),payload:{market_id:'synthetic-market',totalAmount:1234567890123,paymentMethod:'card',items:[]}}));\nfunction Fixture(){const [role,setRole]=useState('staff');const [enabled,setEnabled]=useState(false);const [rows,setRows]=useState(initial);window.__role=role;\nreturn <main className=\"mx-auto max-w-5xl p-2\"><button onClick={()=>setRole('owner')}>切換店主</button><button onClick={()=>setRole('staff')}>切換員工</button><button onClick={()=>setEnabled(true)}>開啟模擬刪除能力</button><SalesPhotoEvidenceOwnerAlbumRouteSection actorRole={role} ownerId=\"synthetic-owner\" marketId=\"synthetic-market\" rows={rows} dealEvents={dealEvents} marketRequiresEvidence deleteCapability={enabled?{status:'enabled'}:{status:'disabled',message:'模擬禁止刪除'}} onDelete={id=>{window.__deletes.push(id);return new Promise(resolve=>{window.__settle=ok=>{window.__settle=undefined;if(ok)setRows(old=>old.filter(row=>row.id!==id));resolve(ok);};});}} onRefresh={()=>{}}/></main>;}\ncreateRoot(document.getElementById('root')).render(<Fixture/>);".replace('__FIXTURE_PNG_BASE64__',pngBase64);
const stubs={"@/lib/sales/photo-evidence-owner-image-client":"export async function fetchSalesPhotoEvidenceOwnerImageObjectUrl(input){window.__images.push(input);if(input.variant==='image'&&window.__failFull)return {ok:false,message:'SyntheticFullImageError'.repeat(18)};return {ok:true,objectUrl:URL.createObjectURL(window.__blob)};}"};
const isolated={name:'mux-fixture-photo-album',setup(b){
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
     const errors=[];page.on('pageerror',e=>{errors.push(e.stack||e.message);console.error('MUX-04d-2 pageerror '+label,e.stack||e.message);});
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
     await page.waitForFunction(()=>window.__role==='staff');
     const action=name=>page.getByRole('button',{name,exact:true});
     const photo=action('放大查看成交照片'),remove=action('刪除成交照片');
     const viewer=page.getByRole('dialog',{name:'成交照片',exact:true});
     const vf=viewer.locator('.sales-photo-viewer-frame'),vp=viewer.locator('.sales-photo-viewer-panel');
     const confirm=page.getByRole('dialog',{name:'刪除成交照片？',exact:true});
     const fit=async(loc,frameSelector)=>{await loc.scrollIntoViewIfNeeded();await loc.click({trial:true});assert.ok(await loc.evaluate((el,selector)=>{const r=el.getBoundingClientRect(),f=el.closest(selector).getBoundingClientRect();return r.height>=44&&r.top>=f.top-2&&r.bottom<=f.bottom+2&&r.left>=f.left-1&&r.right<=f.right+1;},frameSelector),label+' reachable');};
     const size=async(h,top=0)=>page.evaluate(v=>window.__sample(v),{height:h,top});
     const checkDocument=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' document overflow');
     const checkFrame=async(loc,h,top)=>{await loc.waitFor({state:'visible'});await page.waitForFunction(({selector,h,top})=>{const e=document.querySelector(selector);if(!e)return false;const r=e.getBoundingClientRect();return Math.abs(r.height-h)<2&&Math.abs(r.top-top)<2;},{selector:loc===vf?'.sales-photo-viewer-frame':'.mobile-dialog-fit-frame',h,top});assert.ok(await loc.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+' frame overflow');};
     const waitImage=async loc=>{await loc.waitFor({state:'visible'});await loc.scrollIntoViewIfNeeded();await loc.evaluate(img=>img.decode());assert.deepEqual(await loc.evaluate(img=>[img.naturalWidth,img.naturalHeight]),[160,120]);};
     assert.equal(await page.getByRole('heading',{name:'成交照片',exact:true}).count(),0);assert.deepEqual(await page.evaluate(()=>window.__images),[]);
     await action('切換店主').click();await photo.waitFor();await waitImage(photo.getByRole('img',{name:'成交照片'}));await checkDocument();
     assert.deepEqual(await page.evaluate(()=>window.__images),[{evidenceId:'uploaded',variant:'thumbnail'}]);assert.equal(await remove.isDisabled(),true);
     await page.evaluate(()=>window.__failFull=true);await photo.click();await vp.waitFor({state:'visible'});await size(300,20);await checkFrame(vf,300,20);
     await viewer.getByRole('status').filter({hasText:/SyntheticFullImageError/}).waitFor();await waitImage(viewer.getByRole('img',{name:'成交照片'}));
     assert.deepEqual(await page.evaluate(()=>window.__images.at(-1)),{evidenceId:'uploaded',variant:'image'});
     const close=viewer.getByRole('button',{name:'關閉照片檢視'});await fit(close,'.sales-photo-viewer-frame');await close.click();await vp.waitFor({state:'detached'});await page.waitForFunction(()=>window.__listeners()===0);
     await size(height);await page.evaluate(()=>window.__failFull=false);await photo.click();await vp.waitFor({state:'visible'});await page.waitForFunction(()=>window.__created.length===2);
     await waitImage(viewer.getByRole('img',{name:'成交照片'}));await page.waitForFunction(()=>{const img=document.querySelector('.sales-photo-viewer-panel img');return img?.currentSrc===window.__created[1];});
     await size(300,20);await checkFrame(vf,300,20);await fit(close,'.sales-photo-viewer-frame');await close.click();await vp.waitFor({state:'detached'});await page.waitForFunction(()=>window.__revoked.includes(window.__created[1]));
     await size(height);const expired=page.getByRole('button',{name:/^已過期\s*1$/});await expired.click();await page.locator('details').filter({hasText:'雲端檔案已清理'}).waitFor();await page.locator('details summary').click();await checkDocument();assert.equal(await photo.count(),0);assert.equal(await remove.count(),0);assert.equal(await page.evaluate(()=>window.__images.length),3);
     await page.getByRole('button',{name:/^已上傳\s*1$/}).click();await photo.waitFor();await waitImage(photo.getByRole('img'));await action('開啟模擬刪除能力').click();await remove.click();await confirm.locator('.mobile-dialog-fit-panel').waitFor({state:'visible'});await size(280,20);await checkFrame(confirm.locator('.mobile-dialog-fit-frame'),280,20);
     const accept=confirm.getByRole('button',{name:'永久移除照片',exact:true}),cancel=confirm.getByRole('button',{name:'取消',exact:true}),input=confirm.getByRole('textbox');
     assert.equal(await accept.isDisabled(),true);await input.fill('永久移除錯');assert.equal(await accept.isDisabled(),true);
     await fit(cancel,'.mobile-dialog-fit-frame');await cancel.click();await confirm.locator('.mobile-dialog-fit-panel').waitFor({state:'detached'});assert.deepEqual(await page.evaluate(()=>window.__deletes),[]);
     await size(height);await remove.click();await confirm.locator('.mobile-dialog-fit-panel').waitFor({state:'visible'});await size(280,20);await checkFrame(confirm.locator('.mobile-dialog-fit-frame'),280,20);
     assert.equal(await input.inputValue(),'');await input.fill('永久移除');await fit(accept,'.mobile-dialog-fit-frame');await accept.click();
     await page.waitForFunction(()=>typeof window.__settle==='function');assert.equal(await accept.isDisabled(),true);assert.equal(await cancel.isDisabled(),true);assert.equal(await input.isDisabled(),true);
     await page.keyboard.press('Escape');assert.equal(await confirm.locator('.mobile-dialog-fit-panel').isVisible(),true);
     await page.evaluate(()=>window.__settle(false));await page.waitForFunction(()=>!window.__settle);await accept.waitFor();await fit(accept,'.mobile-dialog-fit-frame');await accept.click();await page.waitForFunction(()=>typeof window.__settle==='function');await page.evaluate(()=>window.__settle(true));
     await confirm.locator('.mobile-dialog-fit-panel').waitFor({state:'detached'});assert.deepEqual(await page.evaluate(()=>window.__deletes),['uploaded','uploaded']);await page.waitForFunction(()=>window.__created.every(url=>window.__revoked.includes(url)));await page.waitForFunction(()=>window.__listeners()===0);
     assert.equal(await photo.count(),0);assert.deepEqual(errors,[],label+' browser errors');
     console.log('MUX-04d-2 album fixture PASS '+label+' owner gate / variants / full error fallback / compact / expired / capability / typed confirmation / cancel / retry / blob cleanup / no real deletion');
    }catch(error){console.error('MUX-04d-2 fixture failed '+label,await context.pages()[0]?.evaluate(()=>({role:window.__role,images:window.__images,deletes:window.__deletes,body:document.body.innerText.slice(0,1800)})).catch(()=>null));throw error;}finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-04d-2 real route section, album, viewer and confirmation fixture passed; synthetic private image and deletion callbacks only');
}finally{rmSync(temp,{recursive:true,force:true});}
