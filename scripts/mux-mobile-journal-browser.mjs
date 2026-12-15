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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-journal-'));
const source="import React from 'react';\nimport {createRoot} from 'react-dom/client';\nimport {MarketJournalWorkspace} from './components/markets/MarketJournalWorkspace';\nimport {PreparationTemplatePanel} from './components/markets/PreparationTemplatePanel';\nimport {installViewportPort} from './lib/platform/viewport-capability';\nconst listeners=new Set();let sample={height:844,top:0};\ninstallViewportPort({subscribe(fn){listeners.add(fn);fn(sample);return()=>listeners.delete(fn);}});\nwindow.__muxSample=value=>{sample=value;listeners.forEach(fn=>fn(value));};\nwindow.__muxListeners=()=>listeners.size;\nconst market={id:'source',owner_id:'owner',name:'原市集',location:'測試場地',startDate:'2026-12-07',endDate:'2026-12-07',dates:['2026-12-07'],status:'completed'};\nconst target={...market,id:'target',name:'下次市集',startDate:'2099-12-07',endDate:'2099-12-07',dates:['2099-12-07'],status:'accepted'};\nconst saved={id:'saved',ownerId:'owner',authorId:'owner',marketId:'source',businessDate:null,body:'可分享的照明準備\\n絕不分享的私人紀錄\\n'+'LongUnbrokenPrivateText'.repeat(20),revision:1,mutationId:'saved-mutation',createdAt:'2026-12-07T00:00:00Z',updatedAt:'2026-12-07T00:00:00Z',deletedAt:null};\nwindow.__muxData={markets:[market],followupMarkets:[market,target],journals:[saved],drafts:[],unavailableDrafts:[]};\nwindow.__muxDataListeners=new Set();\nwindow.__muxPrivateStages=0;window.__muxCloudWrites=0;\ncreateRoot(document.getElementById('root')).render(<main className=\"mx-auto max-w-3xl p-4\"><MarketJournalWorkspace marketId=\"source\"/><PreparationTemplatePanel marketId=\"source\" items={[{id:'existing',text:'已完成桌布',completed:true}]} disabled={false}/></main>);\n";
const stubs={"dexie-react-hooks":"import {useSyncExternalStore} from 'react';const subscribe=fn=>{window.__muxDataListeners.add(fn);return()=>window.__muxDataListeners.delete(fn)};const snapshot=()=>window.__muxData;export function useLiveQuery(){return useSyncExternalStore(subscribe,snapshot,snapshot);}","next/link":"import React from 'react';export default function Link({children,href,...props}){return React.createElement('a',{href,...props},children);}","@/lib/db":"export const db={};let count=0;export function generateUUID(){return '00000000-0000-4000-8000-'+String(++count).padStart(12,'0');}","@/lib/supabase/auth-context":"export function useAuth(){return {user:{id:'owner'}};}","@/lib/role-context":"export function useRoleContext(){return {userRole:{isStaff:false},roleRefreshState:{stage:'ready',shouldMountProtectedChildren:true,isAuthorizationFresh:true}};}","@/lib/supabase/market-journals":"export const journalCloud={};","@/lib/supabase/preparation-templates":"export const preparationTemplateCloud={};","@/lib/supabase/owner-followup":"export async function applyJournalTasks(){window.__muxCloudWrites++;throw Error('unexpected fixture cloud write');}","@/lib/markets/market-journal-repository":"export class MarketJournalRepository{async refresh(){}async stage(next){if(window.__muxRejectStage)throw Error('synthetic storage error');window.__muxPrivateStages++;window.__muxData={...window.__muxData,drafts:[...window.__muxData.drafts.filter(d=>d.id!==next.id),next]};window.__muxDataListeners.forEach(fn=>fn());}async save(){window.__muxCloudWrites++;throw Error('unexpected save');}async discard(){window.__muxCloudWrites++;throw Error('unexpected discard');}}","@/lib/markets/preparation-template-repository":"export class PreparationTemplateRepository{async list(){return [{id:'template',ownerId:'owner',name:'基本準備',revision:1,mutationId:'template-mutation',archived:false,updatedAt:'2026-12-07',items:[{id:'duplicate',text:'已完成桌布'},{id:'unique',text:'照明設備'}]}];}async save(){window.__muxCloudWrites++;throw Error('unexpected save');}async apply(){window.__muxCloudWrites++;throw Error('unexpected apply');}}"};
const isolated={name:'mux-fixture-journal',setup(b){
 b.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'mux-fixture'}:undefined);
 b.onLoad({filter:/.*/,namespace:'mux-fixture'},args=>({contents:stubs[args.path],loader:'js',resolveDir:root}));
}};
try{
 const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),plugins:[isolated],define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_MARKET_JOURNALS_ENABLED':'"true"','process.env.NEXT_PUBLIC_JOURNAL_TASKS_ENABLED':'"true"','process.env.NEXT_PUBLIC_PREPARATION_TEMPLATES_ENABLED':'"true"'}});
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
     await action('寫心得').click();
     const body=page.getByRole('textbox',{name:'這場出攤的心得'});
     const text='私人心得草稿，不對外分享。'.repeat(70);
     const collapse=action('收起，保留草稿');
     const unsavedText='本機未能保存的私人草稿';
     await page.evaluate(()=>{window.__muxRejectStage=true;});
     await body.fill(unsavedText);
     await page.getByText(/草稿尚未寫入裝置/).waitFor();
     if(await collapse.isEnabled())await collapse.click();
     assert.equal(await body.isVisible(),true,label+' failed staging keeps editor open');
     assert.equal(await body.inputValue(),unsavedText,label+' failed staging keeps current text');
     assert.equal(await action('寫心得').isDisabled(),true,label+' failed staging prevents replacing the editor');
     await page.evaluate(()=>{window.__muxRejectStage=false;});
     await body.fill(text);
     await page.waitForFunction(value=>window.__muxData.drafts.some(d=>d.body===value),text);
     await page.setViewportSize({width,height:300});
     assert.equal(await body.inputValue(),text,label+' draft survives short layout');
     assert.ok(await body.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=16),label+' journal font');
     await action('查看填寫靈感').click();
     await page.waitForFunction(()=>window.__muxListeners()===1);
     await page.evaluate(()=>window.__muxSample({height:300,top:0}));
     await action('關閉說明').click();
     await page.waitForFunction(()=>window.__muxListeners()===0);
     assert.equal(await body.inputValue(),text,label+' help returns to draft');
     await page.setViewportSize({width,height});
     await page.evaluate(h=>window.__muxSample({height:h,top:0}),height);
     await action('收起，保留草稿').click();
     await action('續寫／處理草稿').click();
     assert.equal(await body.inputValue(),text,label+' reopen synthetic staged draft');
     await action('收起，保留草稿').click();
     await page.getByText('更多資訊與操作',{exact:true}).click();
     await action('另建出攤待辦').click();
     const dialog=page.getByRole('dialog',{name:'另建出攤待辦'});
     // Headless UI's role root has fixed-position children and may have a zero-size box.
     // Test the actual visible panel rather than the portal's logical root.
     const panel=dialog.locator('.mobile-dialog-fit-panel');
     await panel.waitFor({state:'visible'});
     assert.ok(await panel.evaluate(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0;}),label+' rendered panel geometry');
     await page.waitForFunction(()=>window.__muxListeners()===1);
     const custom=dialog.getByRole('textbox',{name:'要記得的事（每行一項）'});
     await custom.fill('帶上行動電源');
     await dialog.getByRole('combobox',{name:'目標市集'}).selectOption('target');
     await dialog.getByText('從心得原文挑選（選用）',{exact:true}).click();
     const checked=dialog.getByRole('checkbox',{name:'可分享的照明準備'});
     assert.equal(await checked.isChecked(),false,label+' explicit opt-in');
     await checked.check();
     await dialog.getByRole('textbox',{name:'待辦文字 1'}).fill('帶上照明設備');
     await page.evaluate(()=>window.__muxSample({height:300,top:25}));
     await page.waitForFunction(()=>{const r=document.querySelector('.mobile-dialog-fit-frame')?.getBoundingClientRect();return r&&Math.abs(r.height-300)<2&&Math.abs(r.top-25)<2;});
     const preview=dialog.getByRole('button',{name:'預覽待辦內容'});
     await preview.scrollIntoViewIfNeeded();await preview.click({trial:true});
     assert.ok(await preview.evaluate(el=>{const r=el.getBoundingClientRect(),f=el.closest('.mobile-dialog-fit-frame').getBoundingClientRect();return r.top>=f.top-2&&r.bottom<=f.bottom+2;}),label+' preview reachable inside compact frame');
     await preview.click();
     assert.equal(await dialog.getByText('帶上照明設備',{exact:true}).count(),1);
     assert.equal(await dialog.getByText('帶上行動電源',{exact:true}).count(),1);
     assert.equal(await dialog.getByText('絕不分享的私人紀錄',{exact:true}).count(),0,label+' preview excludes unselected private line');
     await dialog.getByRole('button',{name:'返回調整'}).click();
     assert.equal(await custom.inputValue(),'帶上行動電源');
     // Preview unmounts the native details node; reopen it without changing selection.
     const disclosure=dialog.locator('details');
     if(!await disclosure.evaluate(el=>el.open)) await disclosure.locator('summary').click();
     assert.equal(await checked.isChecked(),true);
     assert.equal(await dialog.getByRole('textbox',{name:'待辦文字 1'}).inputValue(),'帶上照明設備');
     await page.keyboard.press('Escape');
     await dialog.waitFor({state:'detached'});
     await page.waitForFunction(()=>window.__muxListeners()===0);
     await page.evaluate(h=>window.__muxSample({height:h,top:0}),height);
     await action('從準備模板加入').click();
     const template=page.getByLabel('準備模板',{exact:true});
     await template.getByLabel('選擇模板').selectOption('template');
     assert.equal(await template.getByRole('checkbox',{name:/已完成桌布/}).isDisabled(),true,label+' duplicate locked');
     assert.equal(await template.getByRole('checkbox',{name:'照明設備'}).isChecked(),true);
     await action('編輯模板').click();
     const title=template.getByLabel('模板名稱'),lines=template.getByLabel('準備項目（每行一項，最多 50 項）');
     await title.fill('尚未儲存的準備模板');
     const long='延長線與燈具\n'+'LongUnbrokenItem'.repeat(10);
     await lines.fill(long);
     await page.setViewportSize({width,height:300});
     assert.equal(await lines.inputValue(),long);
     assert.equal(await title.inputValue(),'尚未儲存的準備模板');
     assert.ok(await lines.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=16 || matchMedia('(min-width: 768px)').matches));
     await action('放棄此次編輯').click();
     await action('編輯模板').click();
     assert.equal(await title.inputValue(),'基本準備',label+' explicit discard only');
     await action('放棄此次編輯').click();
     await page.setViewportSize({width,height});
     assert.equal(await page.evaluate(()=>window.__muxCloudWrites),0,label+' zero cloud writes');
     assert.ok(await page.evaluate(()=>window.__muxPrivateStages>0),label+' synthetic private staging');
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth<=1),label+' no overflow');
     assert.deepEqual(errors,[],label+' page errors');
     console.log('MUX-03c-2 journal/template PASS '+label+' private draft / help / scoped preview / explicit sharing / discard / no cloud write');
    }catch(error){
     console.error('MUX-03c-2 FAIL '+label,await context.pages()[0]?.evaluate(()=>({active:document.activeElement?.tagName,dialogs:[...document.querySelectorAll('[role=dialog],.mobile-dialog-fit-frame,.mobile-dialog-fit-panel')].map(el=>{const r=el.getBoundingClientRect();return {className:el.className,width:r.width,height:r.height,top:r.top};}),listeners:window.__muxListeners?.(),cloudWrites:window.__muxCloudWrites})).catch(()=>null));
     throw error;
    }finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-03c-2 actual React fixture passed; synthetic private draft store, identity, and cloud repositories; not authenticated E2E or real keyboard');
}finally{rmSync(temp,{recursive:true,force:true});}
