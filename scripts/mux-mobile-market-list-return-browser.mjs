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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-market-return-'));

// Real market page, cards, filters, loading shell, return link, view models and
// web session port. Only auth/role, queries, router, finance and unrelated forms
// are isolated; every network request outside the fixture is rejected.
const source=`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import MarketsPage from './app/markets/page';
import {MarketReturnLink} from './components/markets/MarketReturnLink';
import {marketListStateKey} from './lib/markets/market-list-return-state';
const make=(owner,i,status,name)=>({id:owner+'-'+i,name,location:'測試廣場',owner_id:owner,status,startDate:'2099-12-20',endDate:'2099-12-20',registrationFee:0,boothCost:100,createdAt:i,updatedAt:i});
const a=[...Array.from({length:18},(_,i)=>make('a',i,'accepted','聖誕市集 '+String(i).padStart(2,'0'))),make('a',40,'registered','等待錄取市集'),make('a',41,'cancelled','已取消測試')];
const b=[make('b',1,'accepted','乙工作室市集')];
window.__f={actor:'a',owner:'a',staff:false,staffRole:null,stage:'ready',query:'ready',rows:{a,b},small:false,stall:false,errors:[],routes:[],writes:0};
window.__read=(actor='a',owner='a',role='owner')=>JSON.parse(sessionStorage.getItem(marketListStateKey(actor,owner,role))||'null');
sessionStorage.setItem('market-list:return-state:v1',JSON.stringify({view:'cancelled',preparationFilter:'all',searchQuery:'不可沿用舊帳號',scrollY:999}));
function Fixture(){
 const [,render]=useState(0);
 window.__patch=patch=>{Object.assign(window.__f,patch);render(n=>n+1);};
 window.__route=(href,replace=false,scroll=true)=>{
   if(replace)history.replaceState({},'',href);else history.pushState({},'',href);
   if(scroll)window.scrollTo(0,0);
   render(n=>n+1);
 };
 return <main className="app-chrome-content min-w-0">
   {location.pathname.startsWith('/markets/detail')?<><MarketReturnLink/><h1>隔離詳情</h1></>:<MarketsPage/>}
 </main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
`;
const stubs={
 'next/navigation': "import {useMemo} from 'react'; const router={prefetch(){},push(href){window.__f.routes.push(href);if(!window.__f.stall)window.__route(href);},replace(href,options){window.__f.routes.push(href);window.__route(href,true,options?.scroll!==false);}};export function useRouter(){return router;}export function useSearchParams(){const search=window.location.search;return useMemo(()=>new URLSearchParams(search),[search]);}export function usePathname(){return window.location.pathname;}",
 'next/link': "import React from 'react';export default function Link({href,replace,children,onClick,...props}){return React.createElement('a',{...props,href,onClick:e=>{onClick?.(e);if(!e.defaultPrevented){e.preventDefault();window.__route(href,Boolean(replace));}}},children);}",
 'next/dynamic': "import React from 'react';export default function dynamic(load){const Lazy=React.lazy(async()=>({default:await load()}));return props=>React.createElement(React.Suspense,{fallback:null},React.createElement(Lazy,props));}",
 '@/lib/role-context': "export function useRoleContext(){const f=window.__f;return {userRole:{isStaff:f.staff,ownerId:f.owner,staffRole:f.staffRole},roleRefreshState:{stage:f.stage,shouldMountProtectedChildren:f.stage!=='initial_loading'&&f.stage!=='blocked',isAuthorizationFresh:f.stage==='ready'}};}",
 '@/lib/supabase/auth-context': "export function useAuth(){return {user:window.__f.actor?{id:window.__f.actor}:null};}",
 '@/components/subscription/SubscriptionExperienceProvider': "export function useSubscriptionExperience(){return {canRecord:false,canAnalyze:false,tier:'advanced'};}",
 '@/lib/db': "export async function initializeDatabaseSafely(){return {ok:true};}",
 '@/lib/db/hooks': "export function useMarketsQuery({ownerId}){const f=window.__f;const rows=f.rows[ownerId]||[];return {markets:f.query==='ready'?(f.small?rows.slice(0,1):rows):[],isLoading:f.query==='loading',error:f.query==='error'?'市集資料暫時無法讀取':null};}",
 '@/hooks/useMarketFinancialReadings': "const readings=new Map();export function useMarketFinancialReadings(){return {readings,loading:false,error:null,refresh:async()=>{}};}",
 '@/components/markets/AddMarketForm': "import React from 'react';export function AddMarketForm({isOpen,onClose}){return isOpen?React.createElement('button',{onClick:onClose},'隔離新增市集表單'):null;}",
 '@/components/recurring-operations/AddOperationDialog': "import React from 'react';export function AddOperationDialog({open,onSingle}){return open?React.createElement('button',{onClick:onSingle},'隔離單次市集'):null;}",
 '@/components/recurring-operations/FixedScheduleForm': "export function FixedScheduleForm(){return null;}",
 'sonner': "export const toast={error(message){window.__f.errors.push(message);},success(){}};"
};
const isolated={name:'mux-market-return-isolation',setup(b){
 b.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'mux-fixture'}:undefined);
 b.onLoad({filter:/.*/,namespace:'mux-fixture'},args=>({contents:stubs[args.path],loader:'js',resolveDir:root}));
}};
try{
 const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),plugins:[isolated],define:{'process.env.NODE_ENV':'"production"','process.env.NEXT_PUBLIC_MARKET_JOURNALS_ENABLED':'"false"'}});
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
      const assets={'/':{contentType:'text/html',body:html},'/markets':{contentType:'text/html',body:html},'/app.js':{contentType:'application/javascript',body:js},'/app.css':{contentType:'text/css',body:css}};
      return assets[url.pathname]?route.fulfill(assets[url.pathname]):route.abort();
     });
     await page.goto('https://mux-fixture.invalid/markets');
     const search=page.getByRole('searchbox',{name:'搜尋市集名稱或地點'});
     const card=page.getByRole('button',{name:/開啟「聖誕市集 10」詳情/});
     const payment=page.getByRole('button',{name:/^待繳費/});
     const waiting=page.getByRole('button',{name:/^等待錄取/});
     const ready=async()=>{await search.waitFor({state:'visible'});};
     const frames=async()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))));
     const scrollToCard=async()=>{
      // A new synthetic user gesture explicitly takes over pending restore.
      await card.evaluate(el=>{
       el.dispatchEvent(new Event('pointerdown',{bubbles:true}));
       el.scrollIntoView({block:'center',behavior:'instant'});
      });
      await frames();
      await page.waitForFunction(()=>scrollY>300);
      return page.evaluate(()=>scrollY);
     };
     const expectScroll=async position=>page.waitForFunction(y=>Math.abs(scrollY-y)<=3,position);
     const patch=async value=>page.evaluate(p=>window.__patch(p),value);
     const route=async href=>page.evaluate(h=>window.__route(h),href);
     await ready();
     assert.equal(await search.inputValue(),'');
     await page.getByRole('tab',{name:/^待準備/}).click();
     await payment.click();
     await search.fill('聖誕');
     await search.press('Tab');
     await card.waitFor({state:'visible'});
     assert.equal(await payment.getAttribute('aria-pressed'),'true');
     assert.equal(await page.getByRole('button',{name:/^開啟「聖誕市集/}).count(),18);
     await scrollToCard();
     await card.click();
     await page.getByRole('heading',{name:'隔離詳情'}).waitFor();
     const saved=await page.evaluate(()=>window.__read());
     assert.equal(saved.searchQuery,'聖誕');assert.equal(saved.view,'preparing');assert.equal(saved.preparationFilter,'payment_due');assert.ok(saved.scrollY>300);
     // Delayed data and query error cannot consume or overwrite the saved position.
     await patch({query:'loading'});
     await page.getByRole('link',{name:'返回市集'}).click();
     await search.waitFor({state:'hidden'});
     assert.deepEqual(await page.evaluate(()=>window.__read()),saved);
     await patch({query:'error'});
     await page.getByText('市集資料暫時無法讀取',{exact:true}).waitFor();
     assert.deepEqual(await page.evaluate(()=>window.__read()),saved);
     await patch({query:'ready'});
     await ready();await expectScroll(saved.scrollY);
     assert.equal(await search.inputValue(),'聖誕');assert.equal(await payment.getAttribute('aria-pressed'),'true');
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
     // Failed navigation leaves the actual loading shell on screen for its
     // production timeout; the original page and scroll position must return.
     await patch({stall:true});
     await scrollToCard();await card.click();
     await page.getByRole('status',{name:'正在開啟市集'}).waitFor();
     const stalled=await page.evaluate(()=>window.__read());
     await ready();await expectScroll(stalled.scrollY);
     assert.equal(await search.inputValue(),'聖誕');
     assert.ok((await page.evaluate(()=>window.__f.errors)).includes('市集開啟時間較久，請再試一次'));
     await patch({stall:false});
     // A shorter result set clamps a previously saved position to the
     // actual document range; it must not wait forever for more rows.
     await scrollToCard();await card.click();await page.getByRole('heading',{name:'隔離詳情'}).waitFor();
     const beforeShort=await page.evaluate(()=>window.__read());
     await patch({small:true});
     await page.getByRole('link',{name:'返回市集'}).click();await ready();
     await page.waitForFunction(y=>{const root=document.scrollingElement;return Math.abs(scrollY-Math.max(0,Math.min(y,root.scrollHeight-root.clientHeight)))<=3;},beforeShort.scrollY);
     await frames();await frames();
     await patch({small:false});await card.waitFor();await frames();await frames();
     // Same actor refresh keeps exact position and filters; skeleton/error
     // must not consume the previous ready position or overwrite session.
     const refreshY=await scrollToCard();await frames();
     const beforeRefresh=await page.evaluate(()=>window.__read());
     await patch({stage:'background_refreshing'});
     await search.waitFor({state:'hidden'});await frames();
     assert.deepEqual(await page.evaluate(()=>window.__read()),beforeRefresh);
     await patch({stage:'ready',query:'loading'});await frames();
     await search.waitFor({state:'hidden'});
     await patch({query:'error'});await frames();
     assert.deepEqual(await page.evaluate(()=>window.__read()),beforeRefresh);
     await patch({query:'ready'});await ready();await expectScroll(refreshY);
     assert.equal(await search.inputValue(),'聖誕');
     console.log('MUX-05d-3 market refresh PASS '+label+' '+JSON.stringify({refreshY,restored:await page.evaluate(()=>scrollY)}));
     // A successful shorter refresh consumes the pending offset exactly
     // once; expansion cannot replay the original long-list offset.
     await scrollToCard();await frames();
     // Record actual explicit scroll calls separately from browser anchoring.
     await page.evaluate(()=>{
      window.__f.scrollCalls=[];
      const original=window.scrollTo.bind(window);
      window.scrollTo=(...args)=>{window.__f.scrollCalls.push(args);return original(...args);};
     });
     const longY=await page.evaluate(()=>scrollY);
     await patch({query:'loading'});await search.waitFor({state:'hidden'});await frames();
     await patch({query:'ready',small:true});await ready();
     await page.waitForFunction(y=>{const root=document.scrollingElement;return Math.abs(scrollY-Math.max(0,Math.min(y,root.scrollHeight-root.clientHeight)))<=3;},longY);
     await frames();
     const shortY=await page.evaluate(()=>scrollY);
     assert.ok(longY-shortY>3,'short fixture must distinguish clamp');
     const beforeExpandCalls=await page.evaluate(()=>window.__f.scrollCalls.length);
     await patch({small:false});await card.waitFor();await frames();await frames();
     const expanded=await page.evaluate(start=>({y:scrollY,calls:window.__f.scrollCalls.slice(start),anchor:getComputedStyle(document.querySelector('main > div')).overflowAnchor}),beforeExpandCalls);
     console.log('MUX-05d-3b market expand '+label+' '+JSON.stringify({longY,shortY,expanded}));
     assert.ok(expanded.calls.length<=1,'expansion correction is one-shot');
     for(const args of expanded.calls)assert.ok(Math.abs(args[0]?.top-shortY)<=3,'only the clamped offset may be corrected');
     assert.ok(Math.abs(expanded.y-shortY)<=3,'short refresh must not replay long offset');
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
     assert.equal(await search.inputValue(),'聖誕');
     console.log('MUX-05d-3b market clamp/gesture PASS '+label+' '+JSON.stringify({longY,shortY,gestureY:await page.evaluate(()=>scrollY)}));
     await patch({actor:'b',owner:'b',stage:'initial_loading'});
     await search.waitFor({state:'hidden'});
     await patch({stage:'ready'});await ready();
     assert.equal(await search.inputValue(),'');
     await page.getByRole('button',{name:'開啟「乙工作室市集」詳情'}).waitFor();
     assert.equal(await card.count(),0);
     // Staff with the same actor/owner pair has a different key; a change
     // of staff role also must not reuse the previous role's filter.
     await search.fill('乙');
     await patch({staff:true,staffRole:'viewer',owner:'a'});await ready();
     await page.waitForFunction(()=>document.querySelector('input[type=search]')?.value==='');
     assert.equal(await page.getByRole('button',{name:'新增營業'}).count(),0);
     await search.fill('聖誕');
     await patch({staffRole:'manager'});await ready();
     await page.waitForFunction(()=>document.querySelector('input[type=search]')?.value==='');
     // URL stage/progress explicitly wins over existing scoped session.
     await patch({actor:'a',owner:'a',staff:false,staffRole:null});
     await route('/markets?view=preparing&progress=awaiting_decision');await ready();
     await page.waitForFunction(()=>location.search==='');
     assert.equal(await search.inputValue(),'');
     assert.equal(await waiting.getAttribute('aria-pressed'),'true');
     await page.getByRole('button',{name:'開啟「等待錄取市集」詳情'}).waitFor();
     // Existing add deep link still opens only the authorized owner form.
     await route('/markets?action=add');
     await page.getByRole('button',{name:'隔離新增市集表單'}).waitFor();
     await page.getByRole('button',{name:'隔離新增市集表單'}).click();
     await ready();
     await patch({actor:'b',owner:'a',staff:true,staffRole:'viewer'});
     await route('/markets?action=add');
     await page.waitForFunction(()=>location.search==='');
     assert.equal(await page.getByRole('button',{name:'隔離新增市集表單'}).count(),0);
     assert.equal(await page.evaluate(()=>window.__f.writes),0);
     assert.deepEqual(errors,[],label+' browser errors');
     passed++;
     console.log('MUX-05c-1b market return PASS '+label+' scoped session / delayed read / error / return / timeout / clamp / refresh / identity / role / deep link / no real writes');
    }catch(error){
     const diagnostic=await page?.evaluate(()=>({body:document.body.innerText.slice(0,600),scroll:scrollY,path:location.pathname+location.search,actor:window.__f?.actor,stage:window.__f?.stage,query:window.__f?.query,saved:window.__read?.()})).catch(()=>null);
     failures.push({label,message:error instanceof Error?error.message:String(error)});
     console.error('MUX-05c-1b failed '+label,diagnostic,error);
    }finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-05c-1b matrix summary '+JSON.stringify({passed,failed:failures.length,failures}));
 assert.equal(passed+failures.length,6);
 assert.equal(failures.length,0,JSON.stringify(failures));
 console.log('Actual market list and return link, synthetic auth/query/router/forms; no real authenticated E2E, production data or native device.');
}finally{rmSync(temp,{recursive:true,force:true});}
