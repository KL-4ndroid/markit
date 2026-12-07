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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-welcome-'));
const source="import React from 'react'; import {createRoot} from 'react-dom/client'; import {WelcomeScreen} from './components/auth/WelcomeScreen'; window.__starts=0; createRoot(document.getElementById('root')).render(<WelcomeScreen onGetStarted={()=>window.__starts++}/>);";
const linkStub={name:'fixture-link',setup(b){
 b.onResolve({filter:/^next\/link$/},()=>({path:'next/link',namespace:'fixture'}));
 b.onLoad({filter:/.*/,namespace:'fixture'},()=>({contents:"import React from 'react';export default function Link({href,children,...props}){return React.createElement('a',{href,...props},children);}",loader:'js',resolveDir:root}));
}};
try{
 const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),plugins:[linkStub],define:{'process.env.NODE_ENV':'"production"'}});
 const cssFile=join(temp,'app.css');
 execFileSync(process.execPath,[join(root,'node_modules/tailwindcss/lib/cli.js'),'-c',join(root,'tailwind.config.ts'),'-i',join(root,'app/globals.css'),'-o',cssFile],{cwd:root,stdio:'inherit'});
 const assets={'/':{contentType:'text/html',body:'<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>'},'/app.js':{contentType:'application/javascript',body:bundle.outputFiles[0].text},'/app.css':{contentType:'text/css',body:readFileSync(cssFile,'utf8')},'/icons/icon-192x192.png':{contentType:'image/png',body:readFileSync(join(root,'public/icons/icon-192x192.png'))}};
 const cases=[{width:320,height:568,scroll:true},{width:390,height:844},{width:844,height:390,scroll:true},{width:320,height:300,scroll:true},{width:320,height:568,scale:1.25,scroll:true},{width:1280,height:1000,desktop:true}];
 for(const [engine,driver] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await driver.launch({headless:true});
  try{
   for(const {width,height,scroll,desktop,scale=1} of cases){
    const label=engine+'/'+width+'x'+height+'/text-'+scale;
    const context=await browser.newContext({viewport:{width,height},isMobile:!desktop,hasTouch:!desktop,deviceScaleFactor:1});
    try{
     const page=await context.newPage();page.setDefaultTimeout(8000);
     const errors=[];page.on('pageerror',e=>errors.push(e.message));
     await page.route('**/*',route=>{const url=new URL(route.request().url());return url.origin==='https://mux-fixture.invalid'&&assets[url.pathname]?route.fulfill(assets[url.pathname]):route.abort();});
     await page.goto('https://mux-fixture.invalid/');
     const main=page.getByRole('main'),start=page.getByRole('button',{name:'開始使用',exact:true});
     await start.waitFor();
     if(scale!==1) await page.evaluate(scale=>{document.documentElement.style.fontSize=(16*scale)+'px';},scale);
     await page.evaluate(()=>window.scrollTo(0,0));
     const geometry=await main.evaluate(el=>{const doc=document.scrollingElement,inner=el.children[1],r=inner.getBoundingClientRect(),style=getComputedStyle(el);return {position:style.position,top:r.top,bottom:r.bottom,scrollHeight:doc.scrollHeight,clientHeight:doc.clientHeight,scrollWidth:doc.scrollWidth,clientWidth:doc.clientWidth,mainHeight:el.getBoundingClientRect().height};});
     assert.notEqual(geometry.position,'fixed',label+' document flow');
     assert.ok(geometry.top>=-1,label+' first content not clipped '+JSON.stringify(geometry));
     assert.ok(geometry.scrollWidth<=geometry.clientWidth+1,label+' horizontal overflow '+JSON.stringify(geometry));
     if(scroll) assert.ok(geometry.scrollHeight>geometry.clientHeight,label+' document must scroll '+JSON.stringify(geometry));
     if(desktop){assert.ok(Math.abs(geometry.top-(geometry.clientHeight-geometry.bottom))<3,label+' center on tall desktop');assert.ok(geometry.scrollHeight<=geometry.clientHeight+1,label+' desktop no unnecessary scrolling');}
     await page.evaluate(()=>window.scrollTo(0,document.scrollingElement.scrollHeight));
     await page.waitForFunction(()=>{const d=document.scrollingElement;return Math.abs(d.scrollHeight-d.clientHeight-d.scrollTop)<2;});
     if(scroll) assert.ok(await page.evaluate(()=>window.scrollY>0),label+' scroll offset');
     for(const [name,href] of [['關於','/about'],['隱私','/privacy'],['條款','/terms']]){
      const link=page.getByRole('link',{name,exact:true});
      assert.equal(await link.getAttribute('href'),href,label+' legal href');
      assert.ok(await link.evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=-1&&r.bottom<=innerHeight+1&&r.left>=-1&&r.right<=innerWidth+1&&r.height>=44;}),label+' visible footer '+name);
      await link.click({trial:true});
     }
     await start.scrollIntoViewIfNeeded();await start.click();
     assert.equal(await page.evaluate(()=>window.__starts),1,label+' CTA callback');
     await page.evaluate(()=>window.scrollTo(0,0));
     await page.waitForFunction(()=>window.scrollY===0);
     assert.ok(await main.locator('h1').evaluate(el=>el.getBoundingClientRect().top>=0),label+' top returns');
     assert.deepEqual(errors,[],label+' browser errors');
     console.log('MUX-WELCOME scroll PASS '+label+' document / footer / CTA / no overflow');
    }finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-WELCOME real component fixture passed; synthetic Link and CTA, not native swipe or production authentication');
}finally{rmSync(temp,{recursive:true,force:true});}
