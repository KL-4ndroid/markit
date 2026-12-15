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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-market-'));
const source="\nimport React,{useState} from 'react';\nimport {createRoot} from 'react-dom/client';\nimport {FullScreenForm} from './components/ui/FullScreenForm';\nimport {AppDialog} from './components/ui/AppDialog';\nimport {MarketBasicFields,MarketTimelineFields,MarketCostFields,MarketEquipmentFields,MarketNotesField} from './components/markets/MarketFormFields';\nimport {MarketPaymentDeadlineFields} from './components/markets/MarketPaymentDeadlineFields';\nimport {validateMarketCoreForm,getFirstMarketCoreError,calculateMarketDurationLabel} from './lib/markets/market-form';\nimport {installViewportPort} from './lib/platform/viewport-capability';\nconst listeners=new Set();\nlet sample={height:844,top:0};\ninstallViewportPort({subscribe(fn){listeners.add(fn);fn(sample);return()=>listeners.delete(fn);}});\nwindow.__muxSample=value=>{sample=value;listeners.forEach(fn=>fn(value));};\nwindow.__muxListeners=()=>listeners.size;\nfunction Fixture(){\n  const [open,setOpen]=useState(false),[mode,setMode]=useState('owner'),[nested,setNested]=useState(false),[confirm,setConfirm]=useState(false),[writes,setWrites]=useState(0);\n  const [values,setValues]=useState({name:'',location:'',regionCode:null,dates:['2026-12-07'],paymentDeadline:{date:'2026-12-07',time:'18:30',timeZone:'Asia/Taipei',reminderEnabled:true}});\n  const [errors,setErrors]=useState({}),[notes,setNotes]=useState(''),[original,setOriginal]=useState('');\n  const [timeline,setTimeline]=useState({earlyEntryTime:'09:00',checkInTime:'09:30',operatingStartTime:'10:00',operatingEndTime:'18:00'}),[noEarlyEntry,setNoEarlyEntry]=useState(false);\n  const [costs,setCosts]=useState({boothCost:0,deposit:0,commissionRate:0});\n  const [rentals,setRentals]=useState({tableRental:0,chairRental:0,umbrellaRental:0});\n  const [free,setFree]=useState({tableFree:false,chairFree:false,umbrellaFree:false}),[conditions,setConditions]=useState({});\n  const change=(field,value)=>{setValues(v=>({...v,[field]:value}));setErrors(e=>({...e,[field]:undefined}));};\n  const launch=next=>{setMode(next);setErrors({});setOpen(true);};\n  const submit=e=>{e.preventDefault();const next=validateMarketCoreForm(values,{requireIdentity:mode==='owner'});setErrors(next);const first=getFirstMarketCoreError(next);if(first){requestAnimationFrame(()=>document.getElementById('fixture-'+first)?.focus());return;}setWrites(n=>n+1);};\n  return <>\n    <button id=\"launch-owner\" onClick={()=>launch('owner')}>Owner</button><button id=\"launch-manager\" onClick={()=>launch('manager')}>Manager</button>\n    <output id=\"writes\">{writes}</output>\n    <FullScreenForm open={open} fitVisibleViewport title=\"市集欄位驗收\" onClose={()=>setConfirm(true)} footer={<><button id=\"cancel\" type=\"button\" onClick={()=>setConfirm(true)}>取消</button><button id=\"save\" type=\"submit\" form=\"synthetic-market\">儲存</button></>}>\n      <form id=\"synthetic-market\" noValidate onSubmit={submit}>\n        <div className=\"japanese-surface-card p-5 sm:p-6\">\n          <MarketBasicFields idPrefix=\"fixture\" mode={mode} name={values.name} location={values.location} regionCode={values.regionCode} onRegionChange={value=>change('regionCode',value)} dates={values.dates} errors={errors} onNameChange={value=>change('name',value)} onLocationChange={value=>change('location',value)} onDatesChange={value=>change('dates',value)} onImportFromMarketText={()=>setNested(true)}/>\n          {mode==='owner'&&<MarketPaymentDeadlineFields id=\"fixture-paymentDeadline\" value={values.paymentDeadline} onChange={value=>change('paymentDeadline',value)} error={errors.paymentDeadline}/>}\n        </div>\n        <div className=\"space-y-5 mt-5\">\n          {mode==='owner'&&<>\n            <MarketCostFields idPrefix=\"fixture\" {...costs} registrationTerms fixedCostTotal={12345} onChange={(field,value)=>setCosts(v=>({...v,[field]:value}))}/>\n            <MarketEquipmentFields idPrefix=\"fixture\" registrationTerms rentals={rentals} free={free} conditions={conditions} onRentalChange={(field,value)=>setRentals(v=>({...v,[field]:value}))} onStatusChange={(field,rentalField,status)=>{setConditions(v=>({...v,[field]:status}));setFree(v=>({...v,[field]:status==='free'}));if(status!=='rental')setRentals(v=>({...v,[rentalField]:0}));}}/>\n          </>}\n          <MarketTimelineFields idPrefix=\"fixture\" {...timeline} noEarlyEntry={noEarlyEntry} onNoEarlyEntryChange={setNoEarlyEntry} onChange={(field,value)=>setTimeline(v=>({...v,[field]:value}))} operatingDuration={calculateMarketDurationLabel(timeline.operatingStartTime,timeline.operatingEndTime)} totalDuration={calculateMarketDurationLabel(noEarlyEntry?timeline.checkInTime:timeline.earlyEntryTime,timeline.operatingEndTime)}/>\n          <MarketNotesField idPrefix=\"fixture\" value={notes} onChange={setNotes}/>\n        </div>\n        <output id=\"dates-value\">{values.dates.join(',')}</output><output id=\"deadline-value\">{JSON.stringify(values.paymentDeadline)}</output>\n      </form>\n    </FullScreenForm>\n    <AppDialog open={nested} onClose={()=>setNested(false)} title=\"隔離文字解析工作區\" presentation=\"workspace\"><div className=\"market-import-workspace\"><div className=\"market-import-scroll\"><textarea id=\"original\" aria-label=\"原文\" className=\"market-import-input\" value={original} onChange={e=>setOriginal(e.target.value)}/></div><button id=\"return-nested\" type=\"button\" onClick={()=>setNested(false)}>返回表單</button></div></AppDialog>\n    <AppDialog open={confirm} onClose={()=>setConfirm(false)} title=\"草稿確認\" layer=\"critical\" fitVisibleViewport footer={<><button id=\"continue\" type=\"button\" onClick={()=>setConfirm(false)}>繼續編輯</button><button id=\"leave\" type=\"button\" onClick={()=>{setConfirm(false);setOpen(false);}}>離開測試表單</button></>}>保留合成資料</AppDialog>\n  </>;\n}\ncreateRoot(document.getElementById('root')).render(<Fixture/>);\n";
// Only the capability context is replaced in this isolated bundle. No product
// provider, auth, database, writer or deployment flags are changed.
const isolatedCapability={name:'mux-fixture-capability',setup(b){
  b.onResolve({filter:/^@\/components\/subscription\/SubscriptionExperienceProvider$/},()=>({path:'capability',namespace:'mux-fixture'}));
  b.onLoad({filter:/.*/,namespace:'mux-fixture'},()=>({contents:'export function useSubscriptionExperience(){return {canRecord:false,canAnalyze:false};}',loader:'js'}));
}};
try{
  const cssFile=join(temp,'app.css');
  execFileSync(process.execPath,[join(root,'node_modules/tailwindcss/lib/cli.js'),'-c',join(root,'tailwind.config.ts'),'-i',join(root,'app/globals.css'),'-o',cssFile],{cwd:root,stdio:'inherit'});
  const css=readFileSync(cssFile,'utf8');
  const pickerCSS=readFileSync(join(root,'public/lib/date-time-picker/DateTimePicker.css'),'utf8');
  const html='<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>';
  for(const enabled of [false,true]){
    const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),plugins:[isolatedCapability],define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_MARKET_REGION_ENABLED':JSON.stringify(String(enabled)),'process.env.NEXT_PUBLIC_MARKET_PAYMENT_DEADLINE_ENABLED':JSON.stringify(String(enabled))}});
    const js=bundle.outputFiles[0].text;
    for(const [engine,driver] of [['chromium',chromium],['webkit',webkit]]){
      const browser=await driver.launch({headless:true});
      try{
        for(const [width,height] of [[320,568],[390,844]]){
          const label=engine+'/'+width+'/flags-'+(enabled?'on':'off');
          const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
          try{
            const page=await context.newPage();page.setDefaultTimeout(8000);
            const errors=[];page.on('pageerror',e=>errors.push(e.message));
            await page.route('**/*',route=>{
              const url=new URL(route.request().url());
              if(url.origin!=='https://mux-fixture.invalid')return route.abort();
              const assets={'/':{contentType:'text/html',body:html},'/app.js':{contentType:'application/javascript',body:js},'/app.css':{contentType:'text/css',body:css},'/lib/date-time-picker/DateTimePicker.css':{contentType:'text/css',body:pickerCSS}};
              return assets[url.pathname]?route.fulfill(assets[url.pathname]):route.abort();
            });
            await page.goto('https://mux-fixture.invalid/');
            await page.locator('#launch-owner').click();
            await page.waitForFunction(()=>window.__muxListeners()===1);
            await page.evaluate(h=>window.__muxSample({height:h,top:0}),height);
            const form=page.locator('#synthetic-market');
            if(width===320){
              const largeText=await page.addStyleTag({content:'html { font-size: 32px !important; }'});
              const help=page.getByRole('button',{name:'查看期限提醒方式'});
              await help.scrollIntoViewIfNeeded();
              await help.click({trial:true});
              assert.ok(await help.evaluate(el=>el.getBoundingClientRect().right<=el.closest('section').getBoundingClientRect().right+1),label+' large-text help stays inside deadline section');
              assert.ok(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1),label+' large-text native selects stay inside form');
              await largeText.evaluate(el=>el.remove());
            }
            await page.locator('#save').click();
            await page.waitForFunction(()=>document.activeElement?.id==='fixture-name');
            assert.equal(await page.locator('#fixture-name').getAttribute('aria-invalid'),'true',label+' required name');
            const name='隔離市集名稱'.repeat(10),location='測試場地與完整地址'.repeat(10),notes='尚未送出的長備註。'.repeat(30);
            await page.locator('#fixture-name').fill(name);
            await page.locator('#save').click();
            await page.waitForFunction(()=>document.activeElement?.id==='fixture-location');
            await page.locator('#fixture-location').fill(location);
            const region=page.locator('#fixture-regionCode'),deadline=page.locator('#fixture-paymentDeadline'),deadlineTime=page.locator('#fixture-paymentDeadline-time');
            assert.equal(await region.isEnabled(),enabled,label+' region rollout');
            assert.equal(await deadline.isEnabled(),enabled,label+' date rollout');
            assert.equal(await deadlineTime.isEnabled(),enabled,label+' time rollout');
            const picker=page.locator('.datetime-picker-scoped');
            const openPicker=async id=>{await page.waitForFunction(key=>document.getElementById(key)?.style.cursor==='pointer',id);await page.locator('#'+id).click();await picker.waitFor({state:'visible'});};
            await openPicker('fixture-dates');
            await page.evaluate(()=>window.__muxSample({height:300,top:25}));
            await page.waitForFunction(()=>{const r=document.querySelector('.datetime-picker-scoped')?.getBoundingClientRect();return r&&r.top>=23&&r.bottom<=327;});
            await page.keyboard.press('Escape');
            await picker.waitFor({state:'detached'});
            assert.equal(await page.locator('#dates-value').textContent(),'2026-12-07',label+' date cancel');
            await page.evaluate(h=>window.__muxSample({height:h,top:0}),height);
            await openPicker('fixture-dates');
            await picker.locator('[data-date="2026-12-08"]').click();
            await picker.locator('[data-action="confirm-multiple"]').click();
            await picker.waitFor({state:'detached'});
            assert.equal(await page.locator('#dates-value').textContent(),'2026-12-07,2026-12-08',label+' date selection');
            if(enabled){
              await region.selectOption('tw-tainan-city');
              await openPicker('fixture-paymentDeadline');
              await picker.locator('[data-date="2026-12-08"]').click();
              await picker.waitFor({state:'detached'});
              await openPicker('fixture-paymentDeadline-time');
              await picker.locator('[data-action="cancel"]').click();
              await picker.waitFor({state:'detached'});
              let value=JSON.parse(await page.locator('#deadline-value').textContent());
              assert.equal(value.date,'2026-12-08',label+' deadline date');
              assert.equal(value.time,'18:30',label+' deadline time cancel');
              await page.getByRole('button',{name:'清除時間，改為當日結束前'}).click();
              value=JSON.parse(await page.locator('#deadline-value').textContent());
              assert.equal(value.time,undefined,label+' date-only deadline');
              await page.getByRole('checkbox',{name:'在 App 內顯示期限提醒'}).uncheck();
              assert.equal(JSON.parse(await page.locator('#deadline-value').textContent()).reminderEnabled,false);
            }else{
              assert.equal(JSON.parse(await page.locator('#deadline-value').textContent()).time,'18:30',label+' locked value retained');
            }
            await page.locator('#fixture-booth-cost').fill('1250');
            await page.locator('#fixture-commission-rate').fill('12.5');
            assert.equal(await page.locator('#fixture-commission-rate').getAttribute('inputmode'),'decimal');
            assert.equal(await form.getByText('攤位與設備固定成本合計').count(),0,label+' no paid totals without capability');
            await page.locator('#fixture-tableRental-status').selectOption('rental');
            await page.locator('#fixture-tableRental').fill('200');
            assert.equal(await page.locator('#fixture-tableRental').inputValue(),'200');
            await page.locator('#fixture-tableRental-status').selectOption('free');
            assert.equal(await page.locator('#fixture-tableRental').count(),0,label+' rental hidden');
            await page.getByRole('checkbox',{name:'不提前進場'}).check();
            assert.equal(await page.locator('#fixture-early-entry-time').count(),0);
            await page.getByRole('checkbox',{name:'不提前進場'}).uncheck();
            assert.equal(await page.locator('#fixture-early-entry-time').inputValue(),'09:00',label+' time retained');
            await openPicker('fixture-operating-start-time');
            await picker.locator('[data-action="cancel"]').click();
            await picker.waitFor({state:'detached'});
            assert.equal(await page.locator('#fixture-operating-start-time').inputValue(),'10:00',label+' timeline cancel');
            await page.locator('#fixture-notes').fill(notes);
            const fontSizes=await form.locator('input:not([type=checkbox]),textarea,select').evaluateAll(els=>els.map(el=>parseFloat(getComputedStyle(el).fontSize)));
            assert.ok(fontSizes.every(n=>n>=16),label+' input font '+fontSizes);
            await page.evaluate(()=>window.__muxSample({height:300,top:25}));
            await page.waitForFunction(()=>document.querySelector('.mobile-form-fit-frame')?.getBoundingClientRect().height===300);
            assert.equal(await page.locator('#fixture-notes').inputValue(),notes);
            assert.equal(await page.locator('#fixture-notes').evaluate(el=>el===document.activeElement),true,label+' focus retained on resize');
            const geometry=await form.evaluate(el=>({document:document.documentElement.scrollWidth-document.documentElement.clientWidth,form:el.scrollWidth-el.clientWidth}));
            assert.ok(geometry.document<=1&&geometry.form<=1,label+' horizontal overflow '+JSON.stringify(geometry));
            const cancel=page.locator('#cancel');await cancel.scrollIntoViewIfNeeded();await cancel.click({trial:true});
            await cancel.click();await page.locator('#continue').click();
            await page.waitForFunction(()=>window.__muxListeners()===1);
            await page.evaluate(h=>window.__muxSample({height:h,top:0}),height);
            const importButton=page.getByRole('button',{name:'從市集資訊帶入'});
            await importButton.scrollIntoViewIfNeeded();
            assert.ok(await importButton.evaluate(el=>el.getBoundingClientRect().height>=44),label+' import target');
            await importButton.click();await page.locator('#original').fill('隔離原文'.repeat(30));
            await page.locator('#return-nested').click();await page.waitForFunction(()=>window.__muxListeners()===1);
            assert.equal(await page.locator('#fixture-name').inputValue(),name);
            assert.equal(await page.locator('#fixture-location').inputValue(),location);
            assert.equal(await page.locator('#fixture-notes').inputValue(),notes);
            assert.equal(await page.locator('#fixture-booth-cost').inputValue(),'1250');
            assert.equal(await page.locator('#writes').textContent(),'0',label+' zero synthetic writes');
            await page.locator('#cancel').click();await page.locator('#leave').click();
            await page.waitForFunction(()=>window.__muxListeners()===0);
            await page.locator('#launch-manager').click();await page.waitForFunction(()=>window.__muxListeners()===1);
            assert.equal(await page.locator('#fixture-name').count(),0,label+' manager basic identity hidden');
            assert.equal(await page.locator('#fixture-location').count(),0);
            assert.equal(await page.getByRole('button',{name:'從市集資訊帶入'}).count(),0);
            assert.equal(await page.locator('#fixture-dates').count(),1);
            assert.equal(await page.locator('#writes').textContent(),'0');
            assert.deepEqual(errors,[],label+' page errors');
            console.log('MUX-03b-3 market fields PASS '+label+' identity/date/deadline/equipment/timeline/draft/width/no-submit');
          }catch(error){
            console.error('MUX-03b-3 FAIL '+label,await context.pages()[0]?.evaluate(()=>({active:document.activeElement?.id,dialogs:[...document.querySelectorAll('[role=dialog]')].map(el=>({id:el.id,height:el.getBoundingClientRect().height})),writes:document.getElementById('writes')?.textContent})).catch(()=>null));
            throw error;
          }finally{await context.close();}
        }
      }finally{await browser.close();}
    }
  }
  console.log('MUX-03b-3 market field fixture matrix passed; synthetic parent and capability, not authenticated E2E or persistent draft');
}finally{rmSync(temp,{recursive:true,force:true});}
