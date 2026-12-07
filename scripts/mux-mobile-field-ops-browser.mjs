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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-field-ops-'));
const source="import React,{useState} from 'react';\nimport {createRoot} from 'react-dom/client';\nimport {ChecklistPanel} from './components/markets/ChecklistPanel';\nimport {FieldNotesPanel} from './components/markets/FieldNotesPanel';\nfunction Fixture(){\n const [mode,setMode]=useState('manage');\n return <main className=\"mx-auto max-w-3xl space-y-4 p-4\">\n  <div className=\"flex flex-wrap gap-2\"><button id=\"manage\" onClick={()=>setMode('manage')}>Manage</button><button id=\"toggle\" onClick={()=>setMode('toggle')}>Toggle</button><button id=\"read\" onClick={()=>setMode('read')}>Read</button></div>\n  <ChecklistPanel key={'c-'+mode} marketId=\"fixture-market\" canManage={mode==='manage'} canToggle={mode==='toggle'}/>\n  <FieldNotesPanel key={'n-'+mode} marketId=\"fixture-market\" canManage={mode==='manage'}/>\n </main>;\n}\nwindow.__muxWrites=0;\ncreateRoot(document.getElementById('root')).render(<Fixture/>);\n";
const stubs={"dexie-react-hooks":"export function useLiveQuery(query){return query();}","@/components/markets/PreparationTemplatePanel":"export function PreparationTemplatePanel(){return null;}","sonner":"export const toast={success(){},error(){}};","@/lib/markets/checklist":"const item={id:'check',text:'準備照明設備',completed:false};export function getActiveChecklistItemsForMarket(){return [item];} export async function createChecklistItem(){window.__muxWrites++;} export async function updateChecklistItem(){window.__muxWrites++;} export async function deleteChecklistItem(){window.__muxWrites++;} export async function toggleChecklistItem(){window.__muxWrites++;}","@/lib/markets/field-notes":"const note={id:'note',text:'原始交接筆記\\n'+'LongUnbrokenText'.repeat(30),createdAt:'2026-12-07T00:00:00Z',updatedAt:'2026-12-07T00:00:00Z'};export function getActiveFieldNotesForMarket(){return [note];} export async function createFieldNote(){window.__muxWrites++;} export async function updateFieldNote(){window.__muxWrites++;} export async function deleteFieldNote(){window.__muxWrites++;}"};
const isolated={name:'mux-fixture-field-ops',setup(b){
 b.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'mux-fixture'}:undefined);
 b.onLoad({filter:/.*/,namespace:'mux-fixture'},args=>({contents:stubs[args.path],loader:'js'}));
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
     const check=page.getByRole('textbox',{name:'新增待辦事項'}),note=page.getByRole('textbox',{name:'新增現場交接筆記'});
     await check.fill('尚未送出的待辦');
     const long='尚未送出的交接筆記。'.repeat(20);
     await note.fill(long);
     for(const name of ['新增現場待辦','完成現場待辦','刪除現場待辦','新增交接筆記','編輯現場交接筆記','刪除現場交接筆記']){
      const size=await action(name).evaluate(el=>{const r=el.getBoundingClientRect();return [r.width,r.height]});
      assert.ok(size.every(n=>n>=44),label+' touch target '+name+' '+size);
     }
     await action('準備照明設備').click();
     const edit=page.getByRole('textbox',{name:'編輯現場待辦內容'});
     await edit.fill('編輯中的待辦');
     await page.setViewportSize({width,height:Math.min(300,height)});
     assert.equal(await edit.inputValue(),'編輯中的待辦',label+' checklist draft resize');
     for(const name of ['儲存現場待辦','取消編輯現場待辦']){
      const size=await action(name).evaluate(el=>{const r=el.getBoundingClientRect();return [r.width,r.height]});
      assert.ok(size.every(n=>n>=44),label+' edit target '+name);
     }
     await action('取消編輯現場待辦').click();
     assert.equal(await action('準備照明設備').count(),1,label+' checklist cancel unchanged');
     await action('編輯現場交接筆記').click();
     const editNote=page.getByRole('textbox',{name:'編輯現場交接筆記內容'});
     await editNote.fill('編輯中的備註');
     await page.setViewportSize({width,height});
     assert.equal(await editNote.inputValue(),'編輯中的備註');
     await action('取消').click();
     assert.equal(await note.inputValue(),long,label+' new note retained');
     assert.equal(await check.inputValue(),'尚未送出的待辦',label+' new task retained');
     const fontSizes=await page.locator('input,textarea').evaluateAll(els=>els.map(el=>parseFloat(getComputedStyle(el).fontSize)));
     assert.ok(fontSizes.every(n=>n>=16),label+' input font '+fontSizes);
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth<=1),label+' no horizontal document overflow');
     assert.equal(await page.evaluate(()=>window.__muxWrites),0,label+' no synthetic writes on cancel');
     await page.locator('#toggle').click();
     await action('完成現場待辦').waitFor({state:'visible'});
     assert.equal(await check.count(),0);
     assert.equal(await note.count(),0);
     assert.equal(await action('刪除現場待辦').count(),0);
     assert.equal(await action('編輯現場交接筆記').count(),0);
     assert.equal(await action('完成現場待辦').isEnabled(),true);
     await page.locator('#read').click();
     assert.equal(await action('完成現場待辦').isDisabled(),true);
     assert.equal(await page.evaluate(()=>window.__muxWrites),0);
     assert.deepEqual(errors,[],label+' page errors');
     console.log('MUX-03c-1 field ops PASS '+label+' touch / width / draft / cancel / role props / no-write');
    }finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-03c-1 field ops fixture matrix passed; synthetic data/writers and capability props, not authenticated E2E');
}finally{rmSync(temp,{recursive:true,force:true});}
