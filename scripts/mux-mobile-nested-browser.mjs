import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root=resolve(import.meta.dirname,'..');
const require=createRequire(join(root,'package.json'));
const { build }=require('esbuild');
assert.ok(process.env.MUX_PLAYWRIGHT_ROOT);
const {chromium,webkit}=createRequire(join(process.env.MUX_PLAYWRIGHT_ROOT,'package.json'))('playwright');
const temp=mkdtempSync(join(tmpdir(),'feria-mux-nested-'));
const source=String.raw`
import React,{useEffect,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {FullScreenForm} from './components/ui/FullScreenForm';
import {AppDialog} from './components/ui/AppDialog';
import {DateMultiPicker} from './components/ui/DateMultiPicker';
import {TimePicker} from './components/ui/TimePicker';
import {WeekdaySelector} from './components/recurring-operations/WeekdaySelector';
import {FormField} from './components/ui/FormField';
import {focusFirstInvalidField} from './components/ui/focusFirstInvalidField';
import {installViewportPort} from './lib/platform/viewport-capability';
const listeners=new Set();
let current={height:844,top:0};
installViewportPort({subscribe(fn){listeners.add(fn);fn(current);return()=>listeners.delete(fn);}});
window.__muxSample=(value)=>{current=value;listeners.forEach(fn=>fn(current));};
window.__muxListeners=()=>listeners.size;
function Fixture(){
  const [open,setOpen]=useState(false),[nested,setNested]=useState(false),[confirm,setConfirm]=useState(false);
  const [draft,setDraft]=useState(''),[dates,setDates]=useState(['2026-12-07']),[time,setTime]=useState('10:25'),[submits,setSubmits]=useState(0);
  const [weekdays,setWeekdays]=useState([1]);
  const [future,setFuture]=useState(false),[futureTime,setFutureTime]=useState('11:30'),[futureNotes,setFutureNotes]=useState('');
  const [invalidWeekdays,setInvalidWeekdays]=useState(false);
  const formRef=useRef(null);
  useEffect(()=>{if(invalidWeekdays)focusFirstInvalidField(formRef.current);},[invalidWeekdays]);
  return <>
    <button id="launch" onClick={()=>setOpen(true)}>開啟表單</button>
    <output id="counts">{submits}</output>
    <FullScreenForm open={open} fitVisibleViewport title="新增市集測試" onClose={()=>setConfirm(true)} footer={<><button id="cancel-form" type="button" onClick={()=>setConfirm(true)}>取消</button><button id="save" type="submit" form="synthetic">儲存</button></>}>
      <form ref={formRef} id="synthetic" onSubmit={e=>{e.preventDefault();setSubmits(n=>n+1);}}>
        <label>草稿<input id="draft" className="w-full text-base" value={draft} onChange={e=>setDraft(e.target.value)}/></label>
        <button type="button" id="open-nested" onClick={()=>setNested(true)}>文字解析工作區</button>
        <label>日期<DateMultiPicker id="dates" value={dates} onChange={setDates} className="w-full text-base"/></label>
        <label>時間<TimePicker id="time" value={time} onChange={setTime} className="w-full text-base"/></label>
        <output id="selected-dates">{dates.join(',')}</output><output id="selected-time">{time}</output>
        <section className="p-5"><FormField id="fixture-weekdays" label="星期" error={invalidWeekdays?'請選擇星期':undefined}>{props=><WeekdaySelector fieldProps={props} label="每週營業日測試" weekdays={weekdays} onToggle={day=>setWeekdays(values=>values.includes(day)?values.filter(value=>value!==day):[...values,day])}/>}</FormField></section>
        <button id="invalid-weekdays" type="button" onClick={()=>setInvalidWeekdays(true)}>測試定位錯誤</button>
        <button id="open-future" type="button" onClick={()=>setFuture(true)}>修改未來安排測試</button>
        {Array.from({length:20},(_,i)=><p key={i} className="min-h-11">測試內容 {i+1}</p>)}
      </form>
    </FullScreenForm>
    <AppDialog open={nested} onClose={()=>setNested(false)} title="解析測試" presentation="workspace"><div className="market-import-workspace"><div className="market-import-scroll"><textarea aria-label="原文" className="market-import-input"/></div><button id="return-nested" type="button" onClick={()=>setNested(false)}>返回表單</button></div></AppDialog>
    <AppDialog open={future} onClose={()=>setFuture(false)} title="未來安排測試" size="md" fitVisibleViewport scopeDateTimePicker footer={<button id="cancel-future" type="button" onClick={()=>setFuture(false)}>取消未來安排</button>}>
      <label>未來時間<TimePicker id="future-time" value={futureTime} onChange={setFutureTime} className="w-full text-base"/></label>
      <label>備註<textarea id="future-notes" className="w-full text-base" value={futureNotes} onChange={e=>setFutureNotes(e.target.value)}/></label>
      <output id="future-value">{futureTime}</output>
    </AppDialog>
    <AppDialog open={confirm} onClose={()=>setConfirm(false)} title="保留草稿測試" layer="critical" fitVisibleViewport footer={<button id="continue" type="button" onClick={()=>setConfirm(false)}>繼續編輯</button>}>不變更草稿</AppDialog>
  </>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`;
try{
  const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),define:{'process.env.NODE_ENV':'"production"'}});
  const js=bundle.outputFiles[0].text;
  const cssFile=join(temp,'app.css');
  execFileSync(process.execPath,[join(root,'node_modules/tailwindcss/lib/cli.js'),'-c',join(root,'tailwind.config.ts'),'-i',join(root,'app/globals.css'),'-o',cssFile],{cwd:root,stdio:'inherit'});
  const css=readFileSync(cssFile,'utf8');
  const pickerCSS=readFileSync(join(root,'public/lib/date-time-picker/DateTimePicker.css'),'utf8');
  const html='<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>';
  for(const [engine,driver] of [['chromium',chromium],['webkit',webkit]]){
    const browser=await driver.launch({headless:true});
    try{
      for(const [width,height] of [[320,568],[390,844]]){
        const label=engine+'/'+width;
        const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
        try{
          const page=await context.newPage();
          page.setDefaultTimeout(8000);
          const errors=[];
          page.on('pageerror',error=>errors.push(error.message));
          await page.route('**/*',route=>{
            const url=new URL(route.request().url());
            if(url.origin!=='https://mux-fixture.invalid')return route.abort();
            const assets={'/':{contentType:'text/html',body:html},'/app.js':{contentType:'application/javascript',body:js},'/app.css':{contentType:'text/css',body:css},'/lib/date-time-picker/DateTimePicker.css':{contentType:'text/css',body:pickerCSS}};
            return assets[url.pathname]?route.fulfill(assets[url.pathname]):route.abort();
          });
          await page.goto('https://mux-fixture.invalid/');
          await page.locator('#launch').click();
          await page.locator('#draft').fill('保留草稿');
          await page.waitForFunction(()=>window.__muxListeners()===1);
          await page.evaluate(h=>window.__muxSample({height:h,top:0}),height);
          // Adapter installs asynchronously; wait for legacy init's cursor.
          await page.waitForFunction(()=>document.getElementById('dates')?.style.cursor==='pointer');
          await page.locator('#dates').click();
          const picker=page.locator('.datetime-picker-scoped');
          await picker.waitFor({state:'visible'});
          assert.equal(await picker.evaluate(el=>!!el.closest('[data-mux-picker-host="true"]')),true,label+' scoped host');
          await page.evaluate(()=>window.__muxSample({height:300,top:25}));
          await page.waitForFunction(()=>{const r=document.querySelector('.datetime-picker-scoped')?.getBoundingClientRect();return r&&r.top>=23&&r.bottom<=327;});
          await page.keyboard.press('Tab');
          assert.equal(await picker.evaluate(el=>el.contains(document.activeElement)),true,label+' picker tab');
          await page.keyboard.press('Escape');
          await picker.waitFor({state:'detached'});
          assert.equal(await page.locator('#dates').evaluate(el=>el===document.activeElement),true,label+' date focus restore');
          assert.equal(await page.locator('#selected-dates').textContent(),'2026-12-07',label+' cancel unchanged');
          await page.evaluate(h=>window.__muxSample({height:h,top:0}),height);
          await page.locator('#dates').click();
          await picker.locator('[data-date="2026-12-08"]').click();
          await picker.locator('[data-action="confirm-multiple"]').click();
          await picker.waitFor({state:'detached'});
          assert.equal(await page.locator('#selected-dates').textContent(),'2026-12-07,2026-12-08',label+' date confirmation');
          await page.locator('#time').click();
          await picker.locator('[data-action="cancel"]').click();
          await picker.waitFor({state:'detached'});
          assert.equal(await page.locator('#time').evaluate(el=>el===document.activeElement),true,label+' time focus restore');
          assert.equal(await page.locator('#selected-time').textContent(),'10:25',label+' time cancel unchanged');
          await page.locator('#open-nested').click();
          await page.locator('#return-nested').waitFor({state:'visible'});
          await page.waitForFunction(()=>window.__muxListeners()===2);
          await page.evaluate(()=>window.__muxSample({height:300,top:20}));
          await page.locator('#return-nested').click();
          await page.waitForFunction(()=>window.__muxListeners()===1);
          await page.evaluate(h=>window.__muxSample({height:h,top:0}),height);
          assert.equal(await page.locator('#draft').inputValue(),'保留草稿',label+' parent draft survives nested');
          await page.locator('#cancel-form').click();
          await page.locator('#continue').click();
          await page.waitForFunction(()=>window.__muxListeners()===1);
          assert.equal(await page.locator('#draft').inputValue(),'保留草稿',label+' continue retains draft');
          const weekdayGroup=page.getByRole('group',{name:'每週營業日測試'});
          const days=weekdayGroup.getByRole('button');
          assert.equal(await days.count(),7,label+' all weekdays');
          await weekdayGroup.scrollIntoViewIfNeeded();
          const sizes=await days.evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return {width:r.width,height:r.height};}));
          assert.ok(sizes.every(size=>size.width>=44&&size.height>=44),label+' weekday target geometry '+JSON.stringify(sizes));
          await days.nth(1).click();
          assert.equal(await days.nth(1).getAttribute('aria-pressed'),'true',label+' weekday selection');
          await days.nth(1).click();
          assert.equal(await days.nth(1).getAttribute('aria-pressed'),'false',label+' weekday deselection');
          assert.equal(await days.nth(0).getAttribute('aria-pressed'),'true',label+' prior day retained');
          assert.equal(await page.locator('#counts').textContent(),'0',label+' no accidental submit');
          console.log('MUX-03b-1 weekday selector PASS '+label+' seven targets >=44px / toggle / no-submit');
          await page.locator('#invalid-weekdays').click();
          await page.waitForFunction(()=>document.activeElement===document.querySelector('#fixture-weekdays button'));
          assert.equal(await weekdayGroup.getAttribute('aria-invalid'),'true',label+' weekday error accessible');
          await page.locator('#open-future').click();
          await page.waitForFunction(()=>window.__muxListeners()===2);
          const futureDialog=page.getByRole('dialog',{name:'未來安排測試'});
          await futureDialog.locator('.mobile-dialog-fit-panel').waitFor({state:'visible'});
          await page.locator('#future-notes').fill('尚未儲存的備註');
          await page.waitForFunction(()=>document.getElementById('future-time')?.style.cursor==='pointer');
          await page.locator('#future-time').click();
          await picker.waitFor({state:'visible'});
          assert.equal(await picker.evaluate(el=>!!el.closest('.mobile-dialog-fit-panel[data-mux-picker-host="true"]')),true,label+' future picker inside own dialog');
          await page.evaluate(()=>window.__muxSample({height:300,top:25}));
          await page.waitForFunction(()=>{const r=document.querySelector('.datetime-picker-scoped')?.getBoundingClientRect();return r&&r.top>=23&&r.bottom<=327;});
          await page.keyboard.press('Escape');
          await picker.waitFor({state:'detached'});
          assert.equal(await page.locator('#future-time').evaluate(el=>el===document.activeElement),true,label+' future focus restored');
          assert.equal(await page.locator('#future-value').textContent(),'11:30',label+' future cancel unchanged');
          assert.equal(await page.locator('#future-notes').inputValue(),'尚未儲存的備註',label+' future notes retained');
          const cancelFuture=page.locator('#cancel-future');
          await cancelFuture.scrollIntoViewIfNeeded();
          await cancelFuture.click({trial:true});
          const fits=await cancelFuture.evaluate(el=>{const b=el.getBoundingClientRect(),f=el.closest('.mobile-dialog-fit-frame').getBoundingClientRect();return b.top>=f.top-2&&b.bottom<=f.bottom+2;});
          assert.equal(fits,true,label+' future cancel accessible in compact frame');
          await cancelFuture.click();
          await page.waitForFunction(()=>window.__muxListeners()===1);
          await page.evaluate(h=>window.__muxSample({height:h,top:0}),height);
          assert.equal(await page.locator('#draft').inputValue(),'保留草稿',label+' parent draft retained after future');
          assert.equal(await page.locator('#counts').textContent(),'0',label+' no accidental submit after future');
          console.log('MUX-03b-2 fixture PASS '+label+' invalid weekday focus / scoped future time / short frame / cancel / draft');
          assert.deepEqual(errors,[],label+' page errors');
          console.log('MUX-02d real React fixture PASS '+label+' picker/escape/focus/nested/draft/no-submit');
        }finally{await context.close();}
      }
    }finally{await browser.close();}
  }
  console.log('MUX-02d real React nested fixture matrix passed; not authenticated app or native keyboard');
}finally{rmSync(temp,{recursive:true,force:true});}
