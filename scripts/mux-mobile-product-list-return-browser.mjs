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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-product-return-'));

// Real product list, cards, search, tabs, photo-state merge and session port.
// Detail navigation uses the same production route helpers with an isolated
// detail destination, not the authenticated detail screen.
const source=`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import ProductsPage from './app/products/page';
import {buildProductManagementHref} from './lib/navigation/market-product-return';
import {productListStateKey} from './lib/products/product-list-return-state';
import Link from 'next/link';
const make=(owner,i,name,isActive=true,category='accessory')=>({id:owner+'-'+i,name,description:'合成商品',owner_id:owner,category,price:500,stock:10,isActive,createdAt:i,updatedAt:i});
const a=[...Array.from({length:24},(_,i)=>make('a',i,'海洋耳環 '+String(i).padStart(2,'0'))),make('a',40,'海洋停用耳環',false),make('a',41,'測試文具',true,'stationery')];
const b=[make('b',1,'乙工作室商品')];
window.__f={actor:'a',owner:'a',staff:false,staffRole:null,stage:'ready',query:'ready',rows:{a,b},size:'full',stall:false,photo:'ready',photoRequests:0,photoResolvers:[],errors:[],routes:[],writes:0};
window.__read=(actor='a',owner='a',staff=false,role=null)=>JSON.parse(sessionStorage.getItem(productListStateKey(actor,owner,staff,role))||'null');
sessionStorage.setItem('product-list:return-state:v2:b:a:staff',JSON.stringify({category:'accessory',query:'不可沿用員工角色',showInactive:true,scrollY:999}));
function Fixture(){
 const [,render]=useState(0);
 window.__patch=patch=>{Object.assign(window.__f,patch);render(n=>n+1);};
 window.__route=(href,replace=false,scroll=true)=>{
   if(replace)history.replaceState({},'',href);else history.pushState({},'',href);
   if(scroll)window.scrollTo(0,0);
   render(n=>n+1);
 };
 const params=new URLSearchParams(location.search);
 const origin={fromMarket:params.get('fromMarket'),marketReturnTo:params.get('marketReturnTo')};
 return <main className="app-chrome-content min-w-0">
   {location.pathname.startsWith('/products/detail')?<><Link href={buildProductManagementHref(origin)}>返回商品列表</Link><h1>隔離商品詳情</h1></>:location.pathname.startsWith('/markets/detail')?<h1>隔離市集銷售</h1>:<ProductsPage/>}
 </main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`;
const stubs={
 'next/navigation': "import {useMemo} from 'react'; const router={prefetch(){},push(href){window.__f.routes.push(href);if(!window.__f.stall)window.__route(href);},replace(href,options){window.__f.routes.push(href);window.__route(href,true,options?.scroll!==false);}};export function useRouter(){return router;}export function useSearchParams(){const search=window.location.search;return useMemo(()=>new URLSearchParams(search),[search]);}export function usePathname(){return window.location.pathname;}",
 'next/link': "import React from 'react';export default function Link({href,replace,children,onClick,...props}){return React.createElement('a',{...props,href,onClick:e=>{onClick?.(e);if(!e.defaultPrevented){e.preventDefault();window.__route(href,Boolean(replace));}}},children);}",
 'next/dynamic': "import React from 'react';export default function dynamic(load){const Lazy=React.lazy(async()=>({default:await load()}));return props=>React.createElement(React.Suspense,{fallback:null},React.createElement(Lazy,props));}",
 '@/lib/role-context': "export function useRoleContext(){const f=window.__f;return {userRole:{isStaff:f.staff,ownerId:f.owner,staffRole:f.staffRole},roleRefreshState:{stage:f.stage,shouldMountProtectedChildren:f.stage!=='initial_loading'&&f.stage!=='blocked',isAuthorizationFresh:f.stage==='ready',permissions:{isOwner:!f.staff&&f.stage==='ready'},syncInfoLevel:f.stage==='ready'?2:0}};}",
 '@/lib/supabase/auth-context': "export function useAuth(){return {user:window.__f.actor?{id:window.__f.actor}:null};}",
 '@/components/subscription/SubscriptionExperienceProvider': "export function useSubscriptionExperience(){return {canRecord:true,isLoading:false}}",
 '@/lib/db': "export async function initializeDatabaseSafely(){return {ok:true};}",
 '@/lib/db/hooks': "export function useProductsQuery({ownerId,isActive}){const f=window.__f;const rows=(f.rows[ownerId]||[]).filter(p=>isActive===undefined||p.isActive===isActive);return {products:f.query==='ready'?(f.size==='empty'?[]:f.size==='short'?rows.slice(0,1):rows):[],isLoading:f.query==='loading',error:f.query==='error'?'商品資料暫時無法讀取':null};}",
 '@/lib/products/product-cover-photo-client': "export async function fetchProductCoverPhotoMetadata(){const f=window.__f;f.photoRequests++;if(f.photo==='pending')return new Promise(resolve=>f.photoResolvers.push(resolve));return f.photo==='ready'?{state:'ready',photos:{}}:{state:'unavailable'};}export async function fetchProductCoverPhoto(){return {state:'unavailable'};}",
 '@/components/products/AddProductForm': "import React from 'react';export function AddProductForm({isOpen,onClose}){return isOpen?React.createElement('button',{onClick:onClose},'隔離新增商品表單'):null;}",
 'sonner': "export const toast={error(message){window.__f.errors.push(message);},success(){}};"
};
const isolated={name:'mux-product-return-isolation',setup(b){
 b.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'mux-fixture'}:undefined);
 b.onLoad({filter:/.*/,namespace:'mux-fixture'},args=>({contents:stubs[args.path],loader:'js',resolveDir:root}));
}};
try{
 const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),plugins:[isolated],define:{'process.env.NODE_ENV':'"production"'}});
 const cssFile=join(temp,'app.css');
 execFileSync(process.execPath,[join(root,'node_modules/tailwindcss/lib/cli.js'),'-c',join(root,'tailwind.config.ts'),'-i',join(root,'app/globals.css'),'-o',cssFile],{cwd:root,stdio:'inherit'});
 const css=readFileSync(cssFile,'utf8'),js=bundle.outputFiles[0].text;
 const html='<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>';
 const failures=[];let passed=0;
 for(const [engine,driver] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await driver.launch({headless:true});
  try{
   for(const [width,height] of [[320,568],[390,844],[844,390]]){
    const label=engine+'/'+width;
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    let page;
    try{
     page=await context.newPage();page.setDefaultTimeout(12000);
     const errors=[];page.on('pageerror',e=>errors.push(e.message));
     await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!=='https://mux-fixture.invalid')return route.abort();
      const assets={'/':{contentType:'text/html',body:html},'/products':{contentType:'text/html',body:html},'/app.js':{contentType:'application/javascript',body:js},'/app.css':{contentType:'text/css',body:css}};
      return assets[url.pathname]?route.fulfill(assets[url.pathname]):route.abort();
     });
     const origin='/products?fromMarket=market-a&marketReturnTo=today';
     await page.goto('https://mux-fixture.invalid'+origin);
     const search=page.getByRole('searchbox',{name:'搜尋商品'});
     const inactive=page.getByRole('checkbox',{name:'顯示停用商品'});
     const accessory=page.getByRole('tab',{name:/飾品/});
     const article=page.locator('article').filter({has:page.getByRole('heading',{name:'海洋耳環 20',exact:true})});
     const card=article.getByRole('button',{name:'查看與編輯'});
     const marketLink=page.getByRole('link',{name:/返回原場次銷售/});
     const back=page.getByRole('link',{name:'返回商品列表'});
     const ready=async()=>{await search.waitFor({state:'visible'});};
     const patch=async value=>page.evaluate(p=>window.__patch(p),value);
     const route=async href=>page.evaluate(h=>window.__route(h),href);
     const count=async n=>page.getByText('目前找到 '+n+' 項商品',{exact:true}).waitFor();
     const expectScroll=async position=>page.waitForFunction(y=>Math.abs(scrollY-y)<=3,position);
     const frames=async()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
     const scrollToCard=async()=>{
      // A new synthetic user gesture explicitly takes over pending restore.
      await card.evaluate(el=>{
       el.dispatchEvent(new Event('pointerdown',{bubbles:true}));
       el.scrollIntoView({block:'end',behavior:'instant'});
      });
      await frames();
      await page.waitForFunction(()=>scrollY>300);
     };
     const open=async()=>{
      await scrollToCard();await card.click();
      await page.getByRole('heading',{name:'隔離商品詳情'}).waitFor();
      assert.equal(new URL(page.url()).searchParams.get('fromMarket'),'market-a');
      assert.equal(new URL(page.url()).searchParams.get('marketReturnTo'),'today');
      return page.evaluate(()=>window.__read());
     };
     await ready();
     assert.equal(await search.inputValue(),'');
     assert.equal(await inactive.isChecked(),false);
     await accessory.click();await inactive.check();
     await search.fill('海洋');await search.press('Tab');await count(25);
     assert.equal(await accessory.getAttribute('aria-selected'),'true');
     const saved=await open();
     assert.equal(saved.category,'accessory');assert.equal(saved.query,'海洋');assert.equal(saved.showInactive,true);assert.ok(saved.scrollY>300);
     // Loading and error must not consume the saved position, even with a
     // remote photo service that has not responded.
     await patch({query:'loading',photo:'pending'});
     await back.click();await search.waitFor({state:'hidden'});
     assert.deepEqual(await page.evaluate(()=>window.__read()),saved);
     await patch({query:'error'});await page.getByText('商品資料暫時無法讀取',{exact:true}).waitFor();
     assert.deepEqual(await page.evaluate(()=>window.__read()),saved);
     await patch({query:'ready'});await ready();await count(25);await expectScroll(saved.scrollY);
     assert.equal(await search.inputValue(),'海洋');assert.equal(await inactive.isChecked(),true);assert.equal(await accessory.getAttribute('aria-selected'),'true');
     const photoGeometry=async()=>page.evaluate(()=>{
      const target=[...document.querySelectorAll('article')].find(el=>el.querySelector('h2')?.textContent==='海洋耳環 20');
      const search=document.querySelector('#product-search');
      const box=el=>el?{top:el.getBoundingClientRect().top,height:el.getBoundingClientRect().height}:null;
      return {scrollY,scrollHeight:document.scrollingElement.scrollHeight,article:box(target),search:box(search)};
     });
     await page.waitForFunction(()=>window.__f.photoResolvers.length>0);await frames();
     const photoBefore=await photoGeometry();
     await page.evaluate(()=>{window.__f.photo='unavailable';window.__f.photoResolvers.splice(0).forEach(resolve=>resolve({state:'unavailable'}));});
     await page.getByText('商品照片暫時無法確認；已載入的照片紀錄仍保留。',{exact:true}).waitFor();
     assert.equal(await article.count(),1);await frames();
     const photoUnavailable=await photoGeometry();
     const stablePhotoFrame=(before,after,phase)=>{
      assert.ok(before.article&&after.article&&before.search&&after.search,phase+' measured geometry');
      assert.ok(Math.abs(before.article.top-after.article.top)<=3,phase+' card position '+JSON.stringify({before,after}));
      assert.ok(Math.abs(before.search.top-after.search.top)<=3,phase+' search position');
      assert.ok(Math.abs(before.article.height-after.article.height)<=1,phase+' card height');
     };
     console.log('MUX-05d-3b-2 photo insert '+label+' '+JSON.stringify({before:photoBefore,unavailable:photoUnavailable}));
     stablePhotoFrame(photoBefore,photoUnavailable,'notice insertion');
     // Isolate async removal from Playwright's auto-scroll-to-click. The
     // same real retry button handler runs, without moving the viewport.
     const requestsBefore=await page.evaluate(()=>window.__f.photoRequests);
     await patch({photo:'pending'});
     await page.getByRole('button',{name:'重試照片'}).evaluate(el=>el.click());
     await page.getByText('商品照片暫時無法確認；已載入的照片紀錄仍保留。',{exact:true}).waitFor({state:'hidden'});
     await page.waitForFunction(n=>window.__f.photoRequests>n&&window.__f.photoResolvers.length>0,requestsBefore);
     await frames();const photoRemoved=await photoGeometry();
     stablePhotoFrame(photoUnavailable,photoRemoved,'notice removal');
     await page.evaluate(()=>{window.__f.photo='ready';window.__f.photoResolvers.splice(0).forEach(resolve=>resolve({state:'ready',photos:{}}));});
     await count(25);await frames();
     const photoReady=await photoGeometry();
     stablePhotoFrame(photoRemoved,photoReady,'retry completion');
     console.log('MUX-05d-3b-2 photo geometry PASS '+label+' '+JSON.stringify({before:photoBefore,unavailable:photoUnavailable,removed:photoRemoved,ready:photoReady}));
     // Stalled detail route must release the card's busy state after 8s.
     await patch({stall:true});await scrollToCard();await card.click();
     await article.getByRole('button',{name:'開啟中...'}).waitFor();
     assert.equal(await article.getByRole('button',{name:'開啟中...'}).isDisabled(),true);
     await card.waitFor();assert.equal(await card.isEnabled(),true);
     assert.ok((await page.evaluate(()=>window.__f.errors)).includes('商品開啟時間較久，請再試一次'));
     await patch({stall:false});
     // Returning to a shortened or genuinely empty query clamps once to
     // the actual scroll range, rather than waiting for more rows.
     const shortSaved=await open();
     await patch({size:'short'});await back.click();await ready();await count(1);await frames();
     await page.waitForFunction(y=>{const root=document.scrollingElement;return Math.abs(scrollY-Math.max(0,Math.min(y,root.scrollHeight-root.clientHeight)))<=3;},shortSaved.scrollY);
     await frames();await frames();
     await patch({size:'full'});await count(25);await frames();await frames();
     const emptySaved=await open();
     await patch({size:'empty'});await back.click();await ready();await count(0);await frames();
     await page.waitForFunction(y=>{const root=document.scrollingElement;return Math.abs(scrollY-Math.max(0,Math.min(y,root.scrollHeight-root.clientHeight)))<=3;},emptySaved.scrollY);
     await frames();await frames();
     const emptyBounds=await page.evaluate(()=>({scrollY,scrollHeight:document.scrollingElement.scrollHeight,clientHeight:document.scrollingElement.clientHeight}));
     assert.ok(emptySaved.scrollY-emptyBounds.scrollY>3,'fixture must distinguish old offset from empty-list clamped offset');
     await patch({size:'full'});await count(25);await frames();await frames();
     const expandedY=await page.evaluate(()=>scrollY);
     console.log('MUX-05c-2b empty restore '+label+' '+JSON.stringify({saved:emptySaved.scrollY,emptyBounds,expandedY}));
     assert.ok(Math.abs(expandedY-emptyBounds.scrollY)<=3,'empty return must retain the measured clamped offset after expansion');
     assert.ok(Math.abs(expandedY-emptySaved.scrollY)>3,'empty return must not replay old long-list position');
     // Same actor refresh preserves the exact ready scroll, not a clamped
     // skeleton/error scroll. No state is written while unresolved.
     await scrollToCard();await frames();
     const refreshY=await page.evaluate(()=>scrollY);
     const beforeRefresh=await page.evaluate(()=>window.__read());
     await patch({stage:'background_refreshing'});await search.waitFor({state:'hidden'});await frames();
     assert.deepEqual(await page.evaluate(()=>window.__read()),beforeRefresh);
     await patch({stage:'ready',query:'loading'});await frames();
     await search.waitFor({state:'hidden'});
     await patch({query:'error'});await frames();
     assert.deepEqual(await page.evaluate(()=>window.__read()),beforeRefresh);
     await patch({query:'ready'});await ready();await count(25);await expectScroll(refreshY);
     assert.equal(await search.inputValue(),'海洋');assert.equal(await inactive.isChecked(),true);
     console.log('MUX-05d-3 product refresh PASS '+label+' '+JSON.stringify({refreshY,restored:await page.evaluate(()=>scrollY)}));
     // A genuine empty result consumes the saved offset once even when
     // the empty layout has its own scroll range (short landscape).
     await scrollToCard();await frames();
     // Record actual explicit scroll calls separately from browser anchoring.
     await page.evaluate(()=>{
      window.__f.scrollCalls=[];
      const original=window.scrollTo.bind(window);
      window.scrollTo=(...args)=>{window.__f.scrollCalls.push(args);return original(...args);};
     });
     const longY=await page.evaluate(()=>scrollY);
     await patch({query:'loading'});await search.waitFor({state:'hidden'});await frames();
     await patch({query:'ready',size:'empty'});await ready();await count(0);
     await page.waitForFunction(y=>{const root=document.scrollingElement;return Math.abs(scrollY-Math.max(0,Math.min(y,root.scrollHeight-root.clientHeight)))<=3;},longY);
     await frames();
     const shortY=await page.evaluate(()=>scrollY);
     assert.ok(longY-shortY>3,'empty fixture must distinguish clamp');
     const beforeExpandCalls=await page.evaluate(()=>window.__f.scrollCalls.length);
     await patch({size:'full'});await count(25);await frames();await frames();
     const expanded=await page.evaluate(start=>({y:scrollY,calls:window.__f.scrollCalls.slice(start),anchor:getComputedStyle(document.querySelector('main > div')).overflowAnchor}),beforeExpandCalls);
     console.log('MUX-05d-3b product expand '+label+' '+JSON.stringify({longY,shortY,expanded}));
     assert.ok(expanded.calls.length<=1,'expansion correction is one-shot');
     for(const args of expanded.calls)assert.ok(Math.abs(args[0]?.top-shortY)<=3,'only the clamped offset may be corrected');
     assert.ok(Math.abs(expanded.y-shortY)<=3,'empty refresh must not replay long offset');
     await scrollToCard();await frames();
     await patch({query:'loading'});await search.waitFor({state:'hidden'});await frames();
     // Install the synthetic gesture before the ready-list commit. The
     // mutation observer fires after layout effects and before double RAF.
     await page.evaluate(()=>{
      window.__f.gestureY=null;
      const observer=new MutationObserver(()=>{
       const input=document.querySelector('input[type=search]');
       if(!input)return;
       observer.disconnect();
       input.dispatchEvent(new Event('pointerdown',{bubbles:true}));
       window.scrollTo({top:0,behavior:'instant'});
       window.__f.gestureY=scrollY;
      });
      observer.observe(document.getElementById('root'),{childList:true,subtree:true});
     });
     await patch({query:'ready'});await ready();
     await page.waitForFunction(()=>window.__f.gestureY!==null);
     await frames();await frames();
     assert.equal(await page.evaluate(()=>scrollY),0,'new gesture must cancel old pending restore');
     await count(25);
     assert.equal(await search.inputValue(),'海洋');assert.equal(await inactive.isChecked(),true);
     console.log('MUX-05d-3b product clamp/gesture PASS '+label+' '+JSON.stringify({longY,shortY,gestureY:await page.evaluate(()=>scrollY)}));
     await patch({actor:'b',owner:'b',stage:'initial_loading'});await search.waitFor({state:'hidden'});
     await patch({stage:'ready'});await ready();await page.getByRole('heading',{name:'乙工作室商品'}).waitFor();
     assert.equal(await search.inputValue(),'');assert.equal(await article.count(),0);
     await search.fill('乙');
     await patch({staff:true,staffRole:'manager',owner:'a'});await ready();
     await page.waitForFunction(()=>document.querySelector('input[type=search]')?.value==='');await count(25);
     assert.equal(await inactive.count(),0);
     assert.equal(await page.getByRole('heading',{name:'海洋停用耳環'}).count(),0);
     assert.equal(await page.getByRole('button',{name:'新增商品'}).count(),0);
     await card.waitFor();await search.fill('海洋');await count(24);
     await patch({staffRole:'viewer'});await ready();await page.waitForFunction(()=>document.querySelector('input[type=search]')?.value==='');
     await article.getByRole('button',{name:'查看商品'}).waitFor();
     assert.equal(await card.count(),0);
     // Owner shortcut preserves fromMarket; staff shortcut remains blocked.
     await patch({actor:'a',owner:'a',staff:false,staffRole:null});
     await route(origin+'&action=add');
     await page.getByRole('button',{name:'隔離新增商品表單'}).waitFor();
     await page.getByRole('button',{name:'隔離新增商品表單'}).click();await ready();
     assert.equal(new URL(page.url()).searchParams.get('fromMarket'),'market-a');
     await patch({actor:'b',owner:'a',staff:true,staffRole:'viewer'});await ready();
     await route(origin+'&action=add');
     await page.waitForFunction(()=>!new URLSearchParams(location.search).has('action'));
     assert.equal(await page.getByRole('button',{name:'隔離新增商品表單'}).count(),0);
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
     const href=await marketLink.getAttribute('href');
     const destination=new URL(href,page.url());
     assert.equal(destination.pathname,'/markets/detail/');assert.equal(destination.searchParams.get('id'),'market-a');assert.equal(destination.searchParams.get('task'),'products');assert.equal(destination.searchParams.get('returnTo'),'today');
     await marketLink.click();await page.getByRole('heading',{name:'隔離市集銷售'}).waitFor();
     assert.equal(await page.evaluate(()=>window.__f.writes),0);
     assert.deepEqual(errors,[],label+' browser errors');
     passed++;
     console.log('MUX-05c-2b product return PASS '+label+' scoped session / deferred search / delayed read / error / photo / timeout / short-empty clamp / identity / role / market origin / shortcut / no real writes');
    }catch(error){
     const diagnostic=await page?.evaluate(()=>({body:document.body.innerText.slice(0,600),scroll:scrollY,path:location.pathname+location.search,actor:window.__f?.actor,stage:window.__f?.stage,query:window.__f?.query,saved:window.__read?.()})).catch(()=>null);
     failures.push({label,message:error instanceof Error?error.message:String(error)});
     console.error('MUX-05c-2b failed '+label,diagnostic,error);
    }finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-05c-2b matrix summary '+JSON.stringify({passed,failed:failures.length,failures}));
 assert.equal(passed+failures.length,6);
 assert.equal(failures.length,0,JSON.stringify(failures));
 console.log('Actual product list and market return link, synthetic auth/query/router/photo/form/detail; no authenticated E2E, production data or native device.');
}finally{rmSync(temp,{recursive:true,force:true});}
