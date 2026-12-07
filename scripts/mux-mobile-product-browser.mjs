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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-product-'));
const source="\nimport React,{useState} from 'react';\nimport {createRoot} from 'react-dom/client';\nimport {AppDialog} from './components/ui/AppDialog';\nimport {ConfirmDialog} from './components/ui/ConfirmDialog';\nimport {ProductFormFields} from './components/products/ProductFormFields';\nimport {Button} from './components/ui/Button';\nimport {createEmptyProductFormValues,validateProductForm,getFirstProductFormError} from './lib/products/product-form';\nimport {installViewportPort} from './lib/platform/viewport-capability';\nconst listeners=new Set();\nlet current={height:844,top:0};\ninstallViewportPort({subscribe(fn){listeners.add(fn);fn(current);return()=>listeners.delete(fn);}});\nwindow.__muxSample=value=>{current=value;listeners.forEach(fn=>fn(current));};\nwindow.__muxListeners=()=>listeners.size;\nfunction Fixture(){\n  const [mode,setMode]=useState('owner'),[open,setOpen]=useState(false),[confirm,setConfirm]=useState(false);\n  const [values,setValues]=useState(createEmptyProductFormValues),[errors,setErrors]=useState({}),[writes,setWrites]=useState(0);\n  const launch=next=>{setMode(next);setValues(createEmptyProductFormValues());setErrors({});setOpen(true);};\n  const finish=()=>{setWrites(n=>n+1);setConfirm(false);setOpen(false);};\n  const submit=e=>{\n    e.preventDefault();\n    const next=validateProductForm(values,{requireIdentity:mode==='owner'});setErrors(next);\n    const first=getFirstProductFormError(next);\n    if(first){requestAnimationFrame(()=>document.getElementById('fixture-'+first)?.focus());return;}\n    if(!values.unlimitedStock&&values.stock===0){setConfirm(true);return;}\n    finish();\n  };\n  return <>\n    <button id=\"launch-owner\" onClick={()=>launch('owner')}>Owner</button><button id=\"launch-manager\" onClick={()=>launch('manager')}>Manager</button>\n    <output id=\"writes\">{writes}</output>\n    <AppDialog open={open} onClose={()=>setOpen(false)} title=\"商品表單測試\" size=\"lg\" fitVisibleViewport footer={<><Button id=\"cancel-product\" variant=\"secondary\" onClick={()=>setOpen(false)}>取消</Button><Button id=\"save-product\" type=\"submit\" form=\"synthetic-product\">儲存</Button></>}>\n      <form id=\"synthetic-product\" onSubmit={submit} noValidate>\n        <ProductFormFields idPrefix=\"fixture\" values={values} errors={errors} mode={mode} onChange={(field,value)=>{setValues(prev=>({...prev,[field]:value}));setErrors(prev=>({...prev,[field]:undefined}));}}/>\n      </form>\n    </AppDialog>\n    <ConfirmDialog open={confirm} onClose={()=>setConfirm(false)} onConfirm={finish} title=\"零庫存測試\" description=\"確認前不會寫入測試資料。\" confirmLabel=\"仍要儲存\" fitVisibleViewport/>\n  </>;\n}\ncreateRoot(document.getElementById('root')).render(<Fixture/>);\n";
try{
  const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),define:{'process.env.NODE_ENV':'"production"'}});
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
          const page=await context.newPage();
          page.setDefaultTimeout(8000);
          const errors=[];
          page.on('pageerror',error=>errors.push(error.message));
          await page.route('**/*',route=>{
            const url=new URL(route.request().url());
            if(url.origin!=='https://mux-fixture.invalid')return route.abort();
            const assets={'/':{contentType:'text/html',body:html},'/app.js':{contentType:'application/javascript',body:js},'/app.css':{contentType:'text/css',body:css}};
            return assets[url.pathname]?route.fulfill(assets[url.pathname]):route.abort();
          });
          await page.goto('https://mux-fixture.invalid/');
          await page.locator('#launch-owner').click();
          await page.waitForFunction(()=>window.__muxListeners()===1);
          await page.evaluate(h=>window.__muxSample({height:h,top:0}),height);
          const form=page.getByRole('dialog',{name:'商品表單測試'});
          await form.locator('#save-product').click();
          await page.waitForFunction(()=>document.activeElement?.id==='fixture-name');
          assert.equal(await page.locator('#fixture-name').getAttribute('aria-invalid'),'true',label+' name error');
          await page.locator('#fixture-name').fill('測試商品');
          await page.locator('#fixture-price').fill('1200');
          await page.locator('#fixture-cost').fill('400');
          await page.getByRole('checkbox',{name:'不限庫存'}).uncheck();
          await page.locator('#fixture-stock').fill('3');
          await page.getByRole('checkbox',{name:'不限庫存'}).check();
          assert.equal(await page.locator('#fixture-stock').count(),0,label+' unlimited hides stock');
          await page.getByRole('checkbox',{name:'不限庫存'}).uncheck();
          assert.equal(await page.locator('#fixture-stock').inputValue(),'3',label+' stock retained by toggle');
          await page.locator('#fixture-stock').fill('0');
          assert.equal(await page.locator('#fixture-price').getAttribute('inputmode'),'decimal');
          assert.equal(await page.locator('#fixture-cost').getAttribute('inputmode'),'decimal');
          assert.equal(await page.locator('#fixture-stock').getAttribute('inputmode'),'numeric');
          await page.locator('#fixture-description').fill('尚未儲存的商品描述');
          const fontSizes=await form.locator('input:not([type=checkbox]),textarea').evaluateAll(els=>els.map(e=>parseFloat(getComputedStyle(e).fontSize)));
          assert.ok(fontSizes.every(n=>n>=16),label+' touch input font '+fontSizes);
          await page.evaluate(h=>window.__muxSample({height:Math.min(360,h-40),top:20}),height);
          await page.waitForFunction(()=>{const f=document.querySelector('.mobile-dialog-fit-frame');const b=document.getElementById('save-product');if(!f||!b)return false;const r=f.getBoundingClientRect(),s=b.getBoundingClientRect();return s.bottom<=r.bottom+2&&s.top>=r.top-2;});
          assert.equal(await page.locator('#fixture-description').inputValue(),'尚未儲存的商品描述',label+' resize retains description');
          assert.equal(await page.locator('#fixture-description').evaluate(el=>el===document.activeElement),true,label+' resize preserves focus');
          await page.evaluate(()=>window.__muxSample({height:240,top:25}));
          await page.locator('.mobile-dialog-fit-frame').evaluate(el=>{el.scrollTop=el.scrollHeight;});
          await form.locator('#save-product').click();
          const confirm=page.getByRole('dialog',{name:'零庫存測試'});
          // Headless UI's relative root has fixed-position children and can
          // have zero layout height. Assert the actual visible panel/actions.
          await confirm.waitFor({state:'attached'});
          await page.waitForFunction(()=>window.__muxListeners()===2);
          const confirmFrame=confirm.locator('.mobile-dialog-fit-frame');
          const confirmPanel=confirm.locator('.mobile-dialog-fit-panel');
          await confirmPanel.waitFor({state:'visible'});
          await confirmFrame.evaluate(el=>{el.scrollTop=el.scrollHeight;});
          for(const name of ['取消','仍要儲存']){
            const action=confirm.getByRole('button',{name,exact:true});
            await action.scrollIntoViewIfNeeded();
            await action.click({trial:true});
            const bounds=await action.evaluate(el=>{
              const r=el.getBoundingClientRect(),f=el.closest('.mobile-dialog-fit-frame').getBoundingClientRect();
              return {top:r.top,bottom:r.bottom,left:r.left,right:r.right,frameTop:f.top,frameBottom:f.bottom,frameLeft:f.left,frameRight:f.right};
            });
            assert.ok(bounds.top>=bounds.frameTop-2&&bounds.bottom<=bounds.frameBottom+2&&bounds.left>=bounds.frameLeft-2&&bounds.right<=bounds.frameRight+2,label+' confirmation action inside visible frame: '+name+' '+JSON.stringify(bounds));
          }
          assert.equal(await page.locator('#writes').textContent(),'0',label+' confirmation has not written');
          await confirm.getByRole('button',{name:'取消',exact:true}).click();
          await page.waitForFunction(()=>window.__muxListeners()===1);
          await page.evaluate(h=>window.__muxSample({height:h,top:0}),height);
          assert.equal(await page.locator('#fixture-price').inputValue(),'1200',label+' price retained');
          assert.equal(await page.locator('#fixture-stock').inputValue(),'0',label+' stock retained');
          assert.equal(await page.locator('#fixture-description').inputValue(),'尚未儲存的商品描述',label+' cancel retains draft');
          assert.equal(await page.locator('#writes').textContent(),'0',label+' no write on confirm cancel');
          await form.locator('#cancel-product').click();
          await page.waitForFunction(()=>window.__muxListeners()===0);
          await page.locator('#launch-manager').click();
          await page.waitForFunction(()=>window.__muxListeners()===1);
          assert.equal(await page.locator('#fixture-name').count(),0,label+' manager name hidden');
          assert.equal(await page.locator('#fixture-cost').count(),0,label+' manager cost hidden');
          assert.equal(await page.locator('#fixture-category').count(),0,label+' manager category hidden');
          await page.locator('#fixture-price').fill('850');
          await page.getByRole('checkbox',{name:'不限庫存'}).uncheck();
          await page.locator('#fixture-stock').fill('0');
          await form.locator('#save-product').click();
          await confirm.locator('.mobile-dialog-fit-panel').waitFor({state:'visible'});
          await confirm.getByRole('button',{name:'仍要儲存',exact:true}).click();
          await page.waitForFunction(()=>window.__muxListeners()===0);
          assert.equal(await page.locator('#writes').textContent(),'1',label+' exactly one synthetic confirmation');
          assert.deepEqual(errors,[],label+' page errors');
          console.log('MUX-03a product fixture PASS '+label+' owner/manager/number/resize/confirm/cancel');
        }catch(error){
          console.error('MUX-03a fixture FAIL '+label,await context.pages()[0]?.evaluate(()=>({dialogs:[...document.querySelectorAll('[role=dialog]')].map(el=>({id:el.id,height:el.getBoundingClientRect().height,frames:[...el.querySelectorAll('.mobile-dialog-fit-frame')].map(f=>({height:f.clientHeight,scroll:f.scrollHeight,scrollTop:f.scrollTop}))})),active:document.activeElement?.id,writes:document.getElementById('writes')?.textContent})).catch(()=>null));
          throw error;
        }finally{await context.close();}
      }
    }finally{await browser.close();}
  }
  console.log('MUX-03a product fixture matrix passed; synthetic writer, not authenticated product E2E or native keyboard');
}finally{rmSync(temp,{recursive:true,force:true});}
