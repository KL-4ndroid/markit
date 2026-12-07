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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-detail-'));
const source="import React,{useState} from 'react';\nimport {createRoot} from 'react-dom/client';\nimport {DealDetailModal} from './components/markets/DealDetailModal';\nimport {InteractionDetailModal} from './components/markets/InteractionDetailModal';\nimport {installViewportPort} from './lib/platform/viewport-capability';\nconst deal={id:'fixture-sale',type:'deal_closed',timestamp:Date.parse('2026-12-01T10:30:00Z'),payload:{totalAmount:1234567890123,paymentMethod:'mobile',isBackfill:true,items:[{productId:'p1',productName:'LongSyntheticProduct'.repeat(16),quantity:3,price:411522630041}],notes:'LongSyntheticNote'.repeat(24)}};\nconst events=[{id:'older',timestamp:Date.parse('2026-12-01T10:00:00Z'),payload:{interactionType:'test',notes:'OlderSyntheticNote'.repeat(22)}},{id:'newer',timestamp:Date.parse('2026-12-01T11:00:00Z'),payload:{interactionType:'test',notes:'NewerSyntheticNote'}},{id:'other',timestamp:Date.parse('2026-12-01T12:00:00Z'),payload:{interactionType:'other',notes:'UnrelatedSyntheticNote'}}];\nlet sample={height:innerHeight,top:0};const listeners=new Set();\ninstallViewportPort({subscribe(fn){listeners.add(fn);fn(sample);return()=>listeners.delete(fn);}});\nwindow.__sample=v=>{sample=v;listeners.forEach(fn=>fn(v));};window.__listeners=()=>listeners.size;window.__calls=[];window.__edits=[];window.__images=[];\nfunction Fixture(){const [view,setView]=useState('');const [canEdit,setCanEdit]=useState(false);const close=()=>setView('');const isDeal=view==='readonly'||view==='expired'||view==='owner';return <main className=\"p-4\"><button onClick={()=>setView('readonly')}>唯讀成交</button><button onClick={()=>setView('expired')}>過期照片成交</button><button onClick={()=>{setCanEdit(true);setView('owner');}}>管理成交</button><button onClick={()=>setView('interaction')}>互動詳情入口</button><DealDetailModal isOpen={isDeal} deal={isDeal?deal:null} onClose={close} onEdit={view==='owner'&&canEdit?d=>window.__edits.push(d.id):undefined} onDelete={view==='owner'?d=>{window.__calls.push(d.id);return new Promise((resolve,reject)=>{window.__settle=ok=>{window.__settle=undefined;ok?resolve():reject(new Error('synthetic rejection'));};});}:undefined} photoEvidence={view==='readonly'?{evidenceId:'synthetic-evidence',previewVariant:'thumbnail',fullVariant:'image'}:null} expiredPhotoEvidence={view==='expired'?{expiresAt:'2026-12-01T00:00:00Z',cleanupCompleted:true}:null}/><InteractionDetailModal isOpen={view==='interaction'} onClose={close} interactionType=\"test\" label=\"長標籤SyntheticInteractionLabel\" role=\"interest\" events={events}/></main>;}\ncreateRoot(document.getElementById('root')).render(<Fixture/>);";
const stubs={"@/lib/sales/photo-evidence-owner-image-client":"export async function fetchSalesPhotoEvidenceOwnerImageObjectUrl(input){window.__images.push(input);return {ok:true,objectUrl:URL.createObjectURL(new Blob(['<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"160\" height=\"120\"><rect width=\"160\" height=\"120\" fill=\"gray\"/></svg>'],{type:'image/svg+xml'}))};}"};
const isolated={name:'mux-fixture-detail',setup(b){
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
     const detail=page.getByRole('dialog',{name:'成交詳情',exact:true});
     const interaction=page.getByRole('dialog',{name:'長標籤SyntheticInteractionLabel',exact:true});
     const panel=dlg=>dlg.locator('.sales-workbench-panel'),frame=dlg=>dlg.locator('.sales-workbench-frame');
     const open=async(name,dlg)=>{await action(name).click();await panel(dlg).waitFor({state:'visible'});await page.waitForFunction(()=>window.__listeners()===1);};
     const closed=async dlg=>{await panel(dlg).waitFor({state:'detached'});await page.waitForFunction(()=>window.__listeners()===0);};
     const shrink=async()=>{await page.evaluate(()=>window.__sample({height:300,top:20}));await page.waitForFunction(()=>{const el=document.querySelector('.sales-workbench-frame');if(!el)return false;const r=el.getBoundingClientRect();return Math.abs(r.height-300)<2&&Math.abs(r.top-20)<2&&el.dataset.viewportCompact==='true';});};
     const restore=async()=>{await page.evaluate(h=>window.__sample({height:h,top:0}),height);};
     const fit=async loc=>{await loc.scrollIntoViewIfNeeded();await loc.click({trial:true});assert.ok(await loc.evaluate(el=>{const r=el.getBoundingClientRect(),f=el.closest('.sales-workbench-frame').getBoundingClientRect();return r.top>=f.top-2&&r.bottom<=f.bottom+2&&r.left>=f.left-1&&r.right<=f.right+1;}),label+' reachable');};
     const noOverflow=async dlg=>{for(const el of [frame(dlg),panel(dlg),dlg.locator('.sales-workbench-body')])assert.ok(await el.evaluate(e=>e.scrollWidth<=e.clientWidth+1),label+' no horizontal overflow');};
     const close=detail.getByRole('button',{name:'關閉成交詳情',exact:true}),del=detail.getByRole('button',{name:'刪除',exact:true}),edit=detail.getByRole('button',{name:'編輯',exact:true});
     await open('唯讀成交',detail);assert.equal(await del.count(),0);assert.equal(await edit.count(),0);
     const photo=detail.getByRole('button',{name:'放大查看成交照片',exact:true});await photo.waitFor();assert.deepEqual(await page.evaluate(()=>window.__images),[{evidenceId:'synthetic-evidence',variant:'thumbnail'}]);
     // Exercise the existing private viewer on a synthetic image only, before shrinking the parent.
     await photo.click();const viewer=page.getByRole('dialog',{name:'此筆成交的成交照片',exact:true});
     await viewer.getByRole('button',{name:'關閉照片檢視'}).waitFor();
     await page.waitForFunction(()=>window.__images.length===2);
     assert.deepEqual(await page.evaluate(()=>window.__images[1]),{evidenceId:'synthetic-evidence',variant:'image'});
     await viewer.getByRole('button',{name:'關閉照片檢視'}).click();await viewer.waitFor({state:'detached'});
     await shrink();await noOverflow(detail);
     const note=detail.getByText(/^LongSyntheticNote/);await note.scrollIntoViewIfNeeded();
     assert.ok(await note.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+' long note wraps');
     assert.match(await detail.innerText(),/1,234,567,890,123/);assert.match(await detail.innerText(),/補登記錄/);
     await fit(close);await close.click();await closed(detail);
     assert.equal(await page.evaluate(()=>window.__calls.length),0,label+' readonly no deletion');
     await restore();await open('過期照片成交',detail);
     await detail.getByRole('region',{name:'成交照片已過期'}).waitFor();assert.equal(await photo.count(),0);
     assert.equal(await page.evaluate(()=>window.__images.length),2,label+' expired no image fetch');
     await close.click();await closed(detail);
     await restore();await open('管理成交',detail);await shrink();await noOverflow(detail);
     await fit(edit);await edit.click();assert.deepEqual(await page.evaluate(()=>window.__edits),['fixture-sale']);
     await fit(del);
     page.once('dialog',d=>d.dismiss());await del.click();assert.equal(await page.evaluate(()=>window.__calls.length),0,label+' native confirmation cancel');
     page.once('dialog',d=>d.accept());await del.click();
     const busy=detail.getByRole('button',{name:'刪除中...',exact:true});await busy.waitFor();
     for(const loc of [busy,close,edit])assert.equal(await loc.isDisabled(),true,label+' deletion lock');
     await page.keyboard.press('Escape');assert.equal(await panel(detail).isVisible(),true,label+' pending Escape');
     await page.mouse.click(2,22);assert.equal(await panel(detail).isVisible(),true,label+' pending outside');
     assert.deepEqual(await page.evaluate(()=>window.__calls),['fixture-sale']);
     // The component's existing alert is native. Dismiss it after a synthetic rejected callback.
     page.once('dialog',d=>d.dismiss());await page.evaluate(()=>window.__settle(false));await del.waitFor();
     assert.equal(await close.isEnabled(),true);assert.equal(await edit.isEnabled(),true);
     assert.deepEqual(await page.evaluate(()=>window.__calls),['fixture-sale'],label+' no automatic retry');
     await fit(del);page.once('dialog',d=>d.accept());await del.click();await busy.waitFor();
     assert.deepEqual(await page.evaluate(()=>window.__calls),['fixture-sale','fixture-sale']);await page.evaluate(()=>window.__settle(true));await closed(detail);
     await restore();await open('互動詳情入口',interaction);await shrink();await noOverflow(interaction);
     assert.match(await interaction.innerText(),/共 2 次互動/);
     assert.equal(await interaction.getByText('UnrelatedSyntheticNote',{exact:true}).count(),0);
     const newer=interaction.getByText('NewerSyntheticNote',{exact:true}),older=interaction.getByText(/^OlderSyntheticNote/);
     assert.ok(await newer.evaluate((el)=>el.getBoundingClientRect().top)<await older.evaluate(el=>el.getBoundingClientRect().top),label+' sorted newest first');
     await older.scrollIntoViewIfNeeded();assert.ok(await older.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+' long interaction note wraps');
     const footer=interaction.getByRole('button',{name:'關閉',exact:true});await fit(footer);await footer.click();await closed(interaction);
     assert.deepEqual(errors,[],label+' page errors');
     console.log('MUX-04c-2b detail fixture PASS '+label+' readonly / photo preview / expiry / compact / confirm / lock / retry / sorted interaction / no real writes');
    }catch(error){console.error('MUX-04c-2b failure '+label,await context.pages()[0]?.evaluate(()=>({frames:[...document.querySelectorAll('.sales-workbench-frame,.sales-workbench-panel')].map(el=>{const r=el.getBoundingClientRect();return {width:r.width,height:r.height,top:r.top,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth};}),calls:window.__calls?.length,images:window.__images?.length,listeners:window.__listeners?.()})).catch(()=>null));throw error;}
    finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-04c-2b real React detail fixture passed; mock deletion callback and private image client, not authenticated E2E');
}finally{rmSync(temp,{recursive:true,force:true});}
