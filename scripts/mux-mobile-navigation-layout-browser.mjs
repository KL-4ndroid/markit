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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-navigation-layout-'));
const source="import React,{useState} from 'react';\nimport {createRoot} from 'react-dom/client';\nimport {BottomNavigation} from './components/BottomNavigation';\nimport {AppBottomNavigationBar} from './components/navigation/AppBottomNavigationBar';\nimport {getAppNavigationItems} from './lib/navigation/app-navigation';\nimport {NavigationVisibilityLease} from './components/navigation/NavigationVisibilityLease';\nconst demoItems=getAppNavigationItems({isStaff:false,roleReady:true});\nfunction Fixture(){const [hidden,setHidden]=useState(false);const [demo,setDemo]=useState(false);const [staff,setStaff]=useState(false);window.__staff=staff;window.__setHidden=setHidden;window.__setDemo=setDemo;window.__setStaff=setStaff;\nreturn <div className=\"app-chrome-layout lg:grid lg:min-h-dvh lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[16rem_minmax(0,1fr)]\"><NavigationVisibilityLease active={hidden}/>{demo?<AppBottomNavigationBar items={demoItems} activeItemId=\"markets\" showOnDesktop/>:<BottomNavigation/>}<main className=\"app-chrome-content min-w-0 lg:pb-0\"><button id=\"start\" type=\"button\">起點</button><div style={{minHeight:'140vh'}}>模擬長內容</div><button id=\"last\" type=\"button\" className=\"min-h-11\">頁面底部</button></main></div>;}\ncreateRoot(document.getElementById('root')).render(<Fixture/>);";
const stubs={"next/link":"import React from 'react';export default function Link(props){return React.createElement('a',props);}","next/navigation":"export function usePathname(){return '/markets';}","@/lib/role-context":"export function useRoleContext(){return {isStaff:window.__staff,roleRefreshState:{isAuthorizationFresh:true}};}","@/components/subscription/SubscriptionExperienceProvider":"export function useSubscriptionExperience(){return {tier:'advanced',navigationTier:'advanced'};}"};
const isolated={name:'mux-fixture-navigation-layout',setup(b){
 b.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'mux-fixture'}:undefined);
 b.onLoad({filter:/.*/,namespace:'mux-fixture'},args=>({contents:stubs[args.path],loader:'js',resolveDir:root}));
}};
try{
 const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),plugins:[isolated],define:{'process.env.NODE_ENV':'"production"'}});
 const js=bundle.outputFiles[0].text;
 const cssFile=join(temp,'app.css');
 execFileSync(process.execPath,[join(root,'node_modules/tailwindcss/lib/cli.js'),'-c',join(root,'tailwind.config.ts'),'-i',join(root,'app/globals.css'),'-o',cssFile],{cwd:root,stdio:'inherit'});
 const css=readFileSync(cssFile,'utf8');
 // Keep the independent CSS reference attached throughout the same viewport
 // changes as the product. A newly inserted box can measure the transient
 // scrollbar width instead of the frame used by existing fixed elements.
 const html='<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="fixed-reference" aria-hidden="true" style="position:fixed;inset:0;visibility:hidden;pointer-events:none;box-sizing:border-box;margin:0;padding:0;border:0"></div><div id="root"></div><script src="/app.js"></script></body></html>';
 const failures=[];let passed=0;
 for(const [engine,driver] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await driver.launch({headless:true});
  try{
   for(const [width,height,font,safe] of [[320,568,16,[0,0,0]],[390,844,16,[0,0,34]],[844,390,16,[40,40,21]],[320,568,20,[0,0,0]],[390,844,32,[0,0,34]],[844,390,20,[40,40,21]],[1280,900,16,[0,0,0]]]){
    const label=engine+'/'+width+'/'+font;
    const context=await browser.newContext({viewport:{width,height},isMobile:width<1024,hasTouch:width<1024,deviceScaleFactor:1});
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
     await page.waitForFunction(()=>typeof window.__setHidden==='function');
     await page.evaluate(({font,safe})=>{document.documentElement.style.fontSize=font+'px';const shell=document.querySelector('.app-chrome-layout');for(const [i,k] of ['left','right','bottom'].entries())shell.style.setProperty('--app-nav-safe-'+k,safe[i]+'px');},{font,safe});
     const nav=page.locator('.app-bottom-navigation-fit'),main=page.locator('.app-chrome-content'),last=page.locator('#last'),start=page.locator('#start');
     if(width>=1024){
      assert.equal(await nav.isVisible(),false);await page.locator('aside nav').waitFor({state:'visible'});assert.equal(await main.evaluate(el=>getComputedStyle(el).paddingBottom),'0px');
      await page.evaluate(()=>window.__setHidden(true));await page.waitForFunction(()=>document.querySelector('.app-bottom-navigation-fit').dataset.navigationVisible==='false');assert.equal(await page.locator('aside nav').isVisible(),true);
     }else{
      // Fixed-position geometry and document geometry are separate invariants.
      // Rev.043 proved that a classless native fixed box and the product dock
      // have identical dimensions on WebKit/320, despite clientWidth=320.
      // The scrollbar override did not establish causality; do not assume it.
      // Remeasure the independent native frame after every role change.
      const measure=async count=>{
       await nav.waitFor({state:'visible'});await page.waitForFunction(n=>document.querySelectorAll('.app-bottom-navigation-fit a').length===n,count);
       // React mounts navigation before WebKit has committed the scrollable
       // document. Measure the native fixed probe and dock after that paint.
       await page.evaluate(async()=>{
         await document.fonts.ready;
         await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
       });
       const fixedFrame=await page.evaluate(()=>{
         const probe=document.getElementById('fixed-reference');
         const r=probe.getBoundingClientRect(),root=document.documentElement;
         return {left:r.left,right:r.right,width:r.width,bottom:r.bottom,viewportWidth:innerWidth,clientWidth:root.clientWidth,documentWidth:root.scrollWidth,scrollbarWidth:parseFloat(getComputedStyle(root,'::-webkit-scrollbar').width),scrollable:root.scrollHeight>root.clientHeight};
       });
       const native=fixedFrame;
       const viewportGap=native.viewportWidth-native.width;
       const configuredScrollbar=Number.isFinite(native.scrollbarWidth)?native.scrollbarWidth:0;
       assert.ok(Math.abs(native.left)<2&&Math.abs(native.bottom-height)<2&&Math.abs(native.viewportWidth-width)<2&&native.width>0&&native.right<=width+1&&native.width<=native.clientWidth+1&&viewportGap>=-1&&viewportGap<=configuredScrollbar+1&&native.documentWidth<=native.clientWidth+1,label+' native fixed geometry '+JSON.stringify(fixedFrame));
       if(viewportGap>=2){
        assert.ok(native.scrollable,label+' fixed viewport gap on non-scrollable document '+JSON.stringify(fixedFrame));
        console.log('MUX-05b-2 native fixed/document measurement '+label+' role-links='+count+' '+JSON.stringify(fixedFrame));
       }
       const m=await nav.evaluate(el=>{const r=el.getBoundingClientRect(),style=getComputedStyle(el);return {height:r.height,bottom:r.bottom,width:r.width,x:r.left,rightEdge:r.right,viewportWidth:innerWidth,clientWidth:document.documentElement.clientWidth,documentWidth:document.documentElement.scrollWidth,overflow:el.scrollWidth>el.clientWidth+1,left:parseFloat(style.paddingLeft),right:parseFloat(style.paddingRight),items:[...el.querySelectorAll('a')].map(a=>{const q=a.getBoundingClientRect();const label=a.querySelector('span:nth-child(2)').getBoundingClientRect();const icon=a.querySelector('span:first-child').getBoundingClientRect();return {height:q.height,width:q.width,left:q.left,right:q.right,top:q.top,bottom:q.bottom,labelFits:label.left>=q.left-1&&label.right<=q.right+1&&label.top>=q.top-1&&label.bottom<=q.bottom+1,iconFits:icon.left>=q.left-1&&icon.right<=q.right+1&&icon.top>=q.top-1&&icon.bottom<=q.bottom+1,direction:getComputedStyle(a).flexDirection};})};});
       const expected=(width>height&&height<=500?3.5:5)*font+safe[2];
       assert.ok(Math.abs(m.height-expected)<2,label+' dock height '+JSON.stringify(m));
       const gutter=m.viewportWidth-m.clientWidth;
       assert.ok(Math.abs(m.viewportWidth-width)<2&&gutter>=0&&gutter<=configuredScrollbar+1&&m.documentWidth<=m.clientWidth+1&&Math.abs(m.clientWidth-fixedFrame.clientWidth)<2,label+' document geometry '+JSON.stringify(m));
       assert.ok(Math.abs(m.bottom-native.bottom)<2&&Math.abs(m.x-native.left)<2&&Math.abs(m.rightEdge-native.right)<2&&Math.abs(m.width-native.width)<2&&!m.overflow,label+' dock frame '+JSON.stringify({dock:m,fixedFrame}));
       assert.ok(m.left>=safe[0]&&m.right>=safe[1],label+' side safe area');
       for(const item of m.items){assert.ok(item.height>=44&&item.width>=44&&item.left>=safe[0]-1&&item.right<=native.right-safe[1]+1&&item.top>=height-m.height-1&&item.bottom<=height-safe[2]+1&&item.labelFits&&item.iconFits,label+' item '+JSON.stringify(item));assert.equal(item.direction,width>height&&height<=500?'row':'column');}
       const padding=await main.evaluate(el=>parseFloat(getComputedStyle(el).paddingBottom));assert.ok(Math.abs(padding-m.height-font)<2,label+' exact content reservation');
       await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));await page.waitForFunction(()=>document.querySelector('#last').getBoundingClientRect().bottom<=document.querySelector('.app-bottom-navigation-fit').getBoundingClientRect().top+1);
       await last.click({trial:true});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),label+' document overflow');return padding;
      };
      const padding=await measure(5);const previousScroll=await page.evaluate(()=>scrollY);
      await page.evaluate(()=>window.__setHidden(true));await page.waitForFunction(()=>document.querySelector('.app-bottom-navigation-fit').dataset.navigationVisible==='false');
      assert.equal(await nav.isVisible(),false,label+' hidden dock geometry');
      assert.equal(await nav.getAttribute('aria-hidden'),'true',label+' accessibility tree hidden');
      assert.equal(await nav.getAttribute('inert'),'',label+' React 18 must render native inert attribute');
      assert.equal(await nav.evaluate(el=>el.inert),true,label+' native inert property enabled');
      assert.equal(await nav.getByRole('link').count(),0);assert.equal(await nav.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
      assert.equal(await main.evaluate(el=>parseFloat(getComputedStyle(el).paddingBottom)),padding);assert.ok(Math.abs(await page.evaluate(()=>scrollY)-previousScroll)<2,label+' hide must not jump document');
      await start.focus();await nav.locator('a').first().evaluate(el=>el.focus());assert.equal(await start.evaluate(el=>document.activeElement===el),true,label+' inert cannot take keyboard focus');
      await page.evaluate(()=>window.__setHidden(false));await nav.waitFor({state:'visible'});assert.equal(await nav.getAttribute('inert'),null,label+' inert removed on reopen');assert.equal(await nav.evaluate(el=>el.inert),false);assert.equal(await nav.getByRole('link').count(),5);
      await page.evaluate(()=>window.__setStaff(true));await measure(4);assert.equal(await nav.getByRole('link',{name:'分析'}).count(),0);
     }
     await page.evaluate(()=>{window.__setHidden(false);window.__setDemo(true);});
     // Wait for React to commit the Demo branch, not the previously visible formal dock.
     await nav.waitFor({state:'detached'});
     const demo=page.locator('nav.fixed[aria-label="主要導覽"]:not(.app-bottom-navigation-fit)');
     await demo.waitFor({state:'visible'});assert.equal(await demo.count(),1);assert.equal(await demo.evaluate(el=>el.classList.contains('app-bottom-navigation-fit')),false);assert.equal(await demo.getByRole('link').count(),5);
     assert.deepEqual(errors,[],label+' browser errors');
     passed++;
     console.log('MUX-05b-2 navigation layout PASS '+label+' safe area / stable reservation / touch targets / hidden inert / role tabs / desktop / demo');
    }catch(error){console.error('MUX-05b-2 failed '+label,await context.pages()[0]?.evaluate(()=>({body:document.body.innerText.slice(0,1000),width:innerWidth,height:innerHeight,clientWidth:document.documentElement.clientWidth,documentWidth:document.documentElement.scrollWidth,nav:document.querySelector('nav.fixed')?.getBoundingClientRect().toJSON(),navInert:document.querySelector('nav.fixed')?.inert,navInertAttribute:document.querySelector('nav.fixed')?.getAttribute('inert'),activeElement:document.activeElement?.outerHTML.slice(0,220)})).catch(()=>null));failures.push({label,message:error instanceof Error?error.message:String(error)});console.error('MUX-05b-2 profile assertion '+label, error);}finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-05b-2 matrix summary '+JSON.stringify({passed,failed:failures.length,failures}));
 assert.equal(passed+failures.length,14,'all 14 profiles must execute');
 assert.equal(failures.length,0,'all navigation profiles must pass: '+JSON.stringify(failures));
 console.log('MUX-05b-2 actual navigation components / production CSS, synthetic shell and safe-area values; no native device or authenticated E2E');
}finally{rmSync(temp,{recursive:true,force:true});}
