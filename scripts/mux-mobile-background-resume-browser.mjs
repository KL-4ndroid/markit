// Isolated React integration: real role, lifecycle, sync, subscription, list and editor components.
// Only the external systems, navigation and unrelated heavy child panels are substituted.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const { build } = createRequire(join(root, 'package.json'))('esbuild');
assert.ok(process.env.MUX_PLAYWRIGHT_ROOT, 'Set MUX_PLAYWRIGHT_ROOT to the Playwright installation');
const { chromium, webkit } = createRequire(join(process.env.MUX_PLAYWRIGHT_ROOT, 'package.json'))('playwright');
const origin = 'https://resume-fixture.invalid';
const stubs = new Map([
['@/lib/sales/photo-evidence-settings','export async function loadDefaultSalesPhotoEvidenceRequired(){return false}'],
['@/components/markets/MarketTextImportPanel','export function MarketTextImportPanel(){return null}'],
['@/lib/sync/local-pending-count-observer','export const subscribeLocalPendingCount=()=>()=>{}'],
['@/lib/sync/sync-phase-timing','export const associateSyncTiming=()=>{},startSyncPhase=()=>()=>{},bindSyncTiming=()=>startSyncPhase'],
['@/lib/sync/sync-permission-pause-service','export const getSyncPauseUntil=()=>0,clearSyncPause=()=>{}'],
['@/lib/sync/login-console-trace','export const createTraceAttempt=()=>({})'],
['@/lib/sync/sync-error-policy','export const classifySyncFailure=()=>"unexpected",handlePermissionSyncError=()=>{}'],
['@/lib/sync/lower-repair-failure','export const classifyLowerRepairFailure=()=>null'],
['@/lib/sync/staff-pull-service','export const pullEventsFromViews=async()=>{}'],
['@/lib/sync/sync-count-service','export const getLocalPendingCount=()=>0,getCloudEventCount=()=>0'],
['@/lib/sync/sync-conflict-resolution-service','export const detectAndResolveConflict=()=>{}'],
['@/lib/observability/sync-incident-client','export const reportSyncIncident=()=>{}'],
  ['next/navigation', `
    const router = { prefetch(){}, push(){}, replace(){} }, params = new URLSearchParams();
    export function useRouter(){return router}
    export function useSearchParams(){return params}
    export function usePathname(){return location.pathname}`],
  ['next/dynamic', `import React from 'react';
    export default function dynamic(load) {
      const Lazy = React.lazy(async () => ({default:await load()}));
      return props => React.createElement(React.Suspense,{fallback:null},React.createElement(Lazy,props));
    }`],
  ['next/link', 'export default function Link({children}){return children}'],
  ['@/lib/supabase/auth-context', `
    import {useSyncExternalStore} from 'react';
    const session = id => ({user:{id},session:{access_token:'fixture-'+id},isConfigured:true});
    let current=session('owner');
    const listeners=new Set();
    window.renew=()=>{current={...current,session:{access_token:'fixture-owner_2'}};listeners.forEach(fn=>fn())};
    window.switchAccount=id=>{current=session(id);listeners.forEach(fn=>fn())};
    export function useAuth(){return useSyncExternalStore(fn=>{listeners.add(fn);return ()=>listeners.delete(fn)},()=>current)}`],
  ['@/lib/supabase/client', `
    const q={select:()=>q,eq:()=>q,order:()=>q,single:async()=>({data:{email:'fixture@example.invalid'}}),
      limit:()=>new Promise(resolve=>{
        if(!window.hold) return resolve({data:[]});
        window.answer=outcome=>{
          window.answer=null;
          resolve(outcome==='error'?{error:new Error('isolated role unavailable')}:
            {data:outcome==='staff'?[{owner_id:'other',role:'staff',permissions:{infoLevel:2}}]:[]});
        };
      })};
    export const supabase={from:()=>q}`],
  ['@/lib/subscription/account-capability-client', `
    import { resolveModelAccountCapabilities } from '@/lib/subscription/subscription-capabilities';
    export async function readAccountCapabilities({accessToken}){
      if(window.delayPlan)await new Promise(resolve=>{window.settlePlan=resolve});
      const now=Date.now();
      return {ok:true,capabilities:resolveModelAccountCapabilities({
        ownerId:accessToken.slice(8).split('_')[0],planCode:window.plan||'team',planSource:'admin',billingStatus:'none',
        entitlementStatus:'active',capabilityEvaluatedAt:new Date(now).toISOString(),
        capabilityRefreshAfter:new Date(now+300000).toISOString(),entitlementEndsAt:new Date(now+3600000).toISOString()
      })};
    }`],
  ['@/lib/db', `export const db={events:{where:()=>({anyOf:()=>({count:async()=>0})})}};
    export async function initializeDatabaseSafely(){window.dbOpens++;return {ok:true}}`],
  ['@/lib/db/hooks', `const empty=[];
    const sample={id:'item',owner_id:'owner',name:'原商品',category:'handmade',price:880,cost:10,
      stock:3,unlimitedStock:false,isActive:true,createdAt:1,updatedAt:1};
    export function useProduct(id){return id==='item'?sample:undefined}
    export const updateProduct=()=>window.writes++,deleteProduct=()=>window.writes++;
    export function useProducts(){return empty}
    export function useMarketsQuery(){return {markets:empty,isLoading:false,error:null}}
    export function useProductsQuery(){return {products:empty,isLoading:false,error:null}}
    export const createMarket=()=>window.writes++,createProductWithResult=async data=>{
      window.writes++;window.productPayload=data;return {productId:'product-1',eventId:'event-1'};
    }`],
  ['@/lib/recurring-operations', `export const createVenue=()=>window.writes++,createOperationSchedule=()=>window.writes++,
    ensureScheduledMarkets=()=>{},toDateKeyInTimeZone=()=>'2026-12-29'`],
  ['@/lib/sync/sync-push-service','export async function pushEvents(){window.pushes++}'],
  ['@/lib/sales/photo-evidence-runtime-enqueue','export async function recordDealWithOptionalSalesPhotoEvidence(){window.writes++}'],
  ['@/lib/sync/owner-pull-service','export async function pullOwnerEvents(){window.pulls++}'],
  ['@/hooks/useMarketFinancialReadings','const readings=new Map();export function useMarketFinancialReadings(){return {readings}}'],
  ['@/components/subscription/BasicBusinessSummary','export function BasicBusinessSummary(){return null}'],
  ['@/components/subscription/SubscriptionFeatureNotice','export function SubscriptionFeatureNotice(){return "PLAN"}'],
  ['@/components/markets/MarketDetailLoadingShell','export function MarketDetailLoadingShell(){return null}'],
  ['@/components/products/ProductCard','export function ProductCard(){return null}'],
  ['@/lib/products/detail-service','export async function getProductDetail(){return undefined}'],
  ['@/components/products/ProductCoverPhotoImage','export function ProductCoverPhotoImage(){return null}'],
  ['@/components/products/ProductCoverPhotoField','export function ProductCoverPhotoField(){return null}'],
  ['@/lib/products/product-cover-photo-pending','export async function uploadOrQueueProductCoverPhoto(){window.writes++}'],
  ['@/lib/products/product-cover-photo-client','export async function fetchProductCoverPhotoMetadata(){return {state:"ready",photos:{}}}'],
  ['@/components/home/HomeLoadingState','export function HomeLoadingState(){return "SYNC WAIT"}'],
  ['@/components/auth/RoleLoadingFallback','export function RoleLoadingFallback(){return "AUTH WAIT"}'],
  ['sonner','export const toast={error(){},success(){},info(){}}'],
]);
const source = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {createPortal} from 'react-dom';
import {RoleProvider, useRoleContext} from '@/lib/role-context';
import {SyncProvider, useSyncContext} from '@/lib/sync-context';
import {RoleGuard} from '@/components/auth/RoleGuard';
import {RoleStatusBanner} from '@/components/auth/RoleStatusBanner';
import {SubscriptionExperienceProvider,useSubscriptionExperience} from '@/components/subscription/SubscriptionExperienceProvider';
import {SubscriptionSurfaceGate} from '@/components/subscription/SubscriptionSurfaceGate';
import {InitialOwnerSyncGate} from '@/components/sync/InitialOwnerSyncGate';
import {InitialSyncDialog} from '@/components/sync/InitialSyncDialog';
import {AddRevenueDialog} from '@/components/markets/AddRevenueDialog';
import MarketsPage from '@/app/markets/page';
import ProductsPage from '@/app/products/page';
import {ProductDetailScreen} from '@/components/products/ProductDetailScreen';

window.pulls=window.pushes=window.writes=window.dbOpens=0;
window.resume=()=>{
  window.hold=true;
  for (const value of ['hidden','visible']) {
    Object.defineProperty(document,'visibilityState',{value,configurable:true});
    document.dispatchEvent(new Event('visibilitychange'));
  }
};
function Probe(){
  const role=useRoleContext(),sync=useSyncContext();
  window.phase=role.roleRefreshState.stage;
  window.staff=role.isStaff;
  window.syncReady=sync.hasCompletedCurrentIdentitySync;
  window.level=sync.infoLevel;
  return null;
}
function PlanProbe(){
  const {isLoading,tier}=useSubscriptionExperience();
  window.planReady=!isLoading&&tier==='advanced';
  return null;
}
function Backfill(){
  const {roleRefreshState}=useRoleContext();
  const {canRecord,isLoading}=useSubscriptionExperience();
  return <AddRevenueDialog isOpen actorId="owner" brandId="owner" marketId="sample" selectedDate="2026-12-29"
    onClose={()=>{}} canRecordDeal={roleRefreshState.isAuthorizationFresh && roleRefreshState.permissions.isOwner && canRecord && !isLoading}/>;
}
createRoot(document.getElementById('root')).render(
  <RoleProvider><SyncProvider><Probe/><RoleStatusBanner/><RoleGuard>
    <SubscriptionExperienceProvider>
      <PlanProbe/>
      {createPortal(<button id="protected-action" onClick={()=>window.writes++}>external action</button>,document.body)}
      <InitialOwnerSyncGate showStatus><SubscriptionSurfaceGate>
        {location.pathname==='/products/detail'?<ProductDetailScreen productId="item"/>:
          location.pathname==='/products'?<ProductsPage/>:location.pathname==='/backfill'?<Backfill/>:<MarketsPage/>}
      </SubscriptionSurfaceGate></InitialOwnerSyncGate>
      <InitialSyncDialog/>
    </SubscriptionExperienceProvider>
  </RoleGuard></SyncProvider></RoleProvider>
);`;
const bundle=await build({
  stdin:{contents:source,loader:'tsx',resolveDir:root},bundle:true,write:false,
  tsconfig:join(root,'tsconfig.json'),platform:'browser',format:'iife',jsx:'automatic',
  define:{'process.env.NODE_ENV':'"production"','process.env':'{}'},
  plugins:[{name:'isolate',setup(b){
    b.onResolve({filter:/.*/},args=>stubs.has(args.path)?{path:args.path,namespace:'fixture'}:undefined);
    b.onLoad({filter:/.*/,namespace:'fixture'},args=>({contents:stubs.get(args.path),loader:'js',resolveDir:root}));
  }}],
});

const scenarios=[
  ['single','markets','add-market-name','owner'],
  ['weekly','markets','fixed-venue-name','owner'],
  ['product','products','add-product-name','owner'],
  ['backfill','backfill','backfill-revenue','owner'],
  ['failed','markets','add-market-name','error'],
  ['reassigned','markets','add-market-name','staff'],
  ['switch','markets','add-market-name','switch'],
  ['renew','products','add-product-name','owner'],
  ['stale','products','add-product-name','owner'],
  ['downgrade','products','add-product-name','owner'],
  ['product-switch','products','add-product-name','switch'],
  ['weekly-switch','markets','fixed-venue-name','switch'],
  ['reload-weekly','markets','fixed-venue-name','reload'],
  ['reload-product','products','add-product-name','reload'],
  ['storage-failure','products','add-product-name','reload'],
  ['edit-renew','products/detail','edit-product-name','owner'],
  ['edit-downgrade','products/detail','edit-product-name','owner'],
];
for(const [engine,driver] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await driver.launch({headless:true});
  try {
    for(const [scenario,path,id,outcome] of scenarios){
      if(process.argv.length>2&&!process.argv.includes(engine+'-'+scenario))continue;
      const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,
        serviceWorkers:'block',locale:'zh-TW',timezoneId:'Asia/Taipei'});
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      page.setDefaultTimeout(5500);
      const url=origin+'/'+path;
      try {
        await page.route('**/*',r=>r.request().url()===url?r.fulfill({contentType:'text/html',
          body:'<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>.japanese-form-scroll{height:190px;overflow:auto}</style><div id="root"></div>'}):r.abort());
        const backfill=scenario==='backfill';
        const weekly=id==='fixed-venue-name';
        const editing=path==='products/detail';
        const openForm=async()=>{
          if(editing)return page.getByRole('button',{name:'編輯與管理',exact:true}).click();
          if(!backfill)await page.getByRole('button',{name:path==='products'?'新增商品':'新增營業',exact:true}).first().click();
          if(path==='markets')await page.getByRole('button',{name:weekly?/每週固定/:/單次營業/}).click();
        };
        await page.goto(url);
        await page.addScriptTag({content:bundle.outputFiles[0].text});
        await openForm();
        const field=page.locator('#'+id);
        const first=backfill?'510':'週末市集', edited=backfill?'517':'週末市集 · 編輯中';
        await field.fill(first);
        const submit=backfill?page.getByRole('button',{name:'確認補登'}):page.locator('button[type=submit][form]').first();
        await page.waitForFunction(()=>window.planReady);
        assert.ok(await submit.isEnabled());
        if(outcome==='reload'){
          const other=page.locator(weekly?'#fixed-address':'#add-product-price');
          const cancel=page.getByRole('button',{name:'取消',exact:true}).last();
          const action=name=>page.getByRole('button',{name,exact:true});
          await other.fill(weekly?'週末公園':'880');
          if(weekly)await page.locator('#fixed-schedule-form button[aria-pressed]').first().click();
          if(scenario==='storage-failure'){
            await page.evaluate(()=>{Storage.prototype.setItem=()=>{throw Error('storage unavailable')}});
            await cancel.click();await action('保留草稿').click();
            await page.getByText(/暫時無法儲存草稿/).waitFor();
            await action('繼續編輯').click();assert.equal(await field.inputValue(),first);
            assert.equal(await page.evaluate(()=>window.writes),0);
          }else{
            await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});
              document.dispatchEvent(new Event('visibilitychange'))});
            await page.reload();await page.addScriptTag({content:bundle.outputFiles[0].text});await openForm();
            assert.equal(await field.inputValue(),first);
            assert.equal(await other.inputValue(),weekly?'週末公園':'880');
            if(weekly)assert.equal(await page.locator('#fixed-schedule-form button[aria-pressed=true]').count(),1);
            await field.fill(edited);await cancel.click();await action('保留草稿').click();
            await field.waitFor({state:'detached'});await openForm();assert.equal(await field.inputValue(),edited);
            await cancel.click();await action('捨棄草稿').click();await field.waitFor({state:'detached'});
            await openForm();assert.equal(await field.inputValue(),'');
            assert.equal(await page.evaluate(()=>window.writes),0);
            await field.fill('新草稿');await other.fill(weekly?'第二公園':'880');
            if(weekly)await page.locator('#fixed-schedule-form button[aria-pressed]').first().click();
            await submit.click();await field.waitFor({state:'detached'});
            assert.equal(await page.evaluate(()=>window.writes),weekly?2:1);
            await openForm();assert.equal(await field.inputValue(),'');
          }
          assert.deepEqual(errors,[]);console.log('PASS',engine,scenario);continue;
        }
        const before=await field.evaluate(input=>{
          window.previousInput=input;
          const scroll=input.closest('.japanese-form-scroll');
          if(scroll)scroll.scrollTop=64;
          return [scroll?.scrollTop??0,window.dbOpens,window.pulls,window.pushes];
        });
        if(scenario==='single')assert.ok(before[0]>0);
        await page.evaluate(()=>window.resume());
        await page.waitForFunction(()=>window.answer&&window.phase==='background_refreshing');
        await page.waitForTimeout(460);
        assert.deepEqual(await page.evaluate(()=>[window.syncReady,window.level]),[false,0]);
        assert.equal(await page.locator('[data-status-banner=role]').count(),0);
        assert.equal(await page.getByText('SYNC WAIT').count(),0);
        assert.ok(await submit.isDisabled());
        await page.evaluate(()=>document.getElementById('protected-action').click());
        assert.equal(await page.evaluate(()=>window.writes),0,'portaled commands are also locked');
        assert.deepEqual(await field.evaluate(input=>[
          input===window.previousInput,input.value,input.closest('.japanese-form-scroll')?.scrollTop??0,
          window.dbOpens,window.pulls,window.pushes
        ]),[true,first,...before]);
        if(!backfill)await field.evaluate(input=>input.form.requestSubmit());
        assert.equal(await page.locator('[aria-invalid=true]').count(),0,'submission was blocked before validation');
        await field.fill(edited);
        if(outcome==='switch'){
          await page.evaluate(()=>{window.late=window.answer;window.hold=false;window.switchAccount('next')});
          await field.waitFor({state:'detached'});
          await page.waitForFunction(()=>window.phase==='ready'&&window.syncReady);
          await page.evaluate(()=>window.late('owner'));
          await openForm();
          assert.equal(await field.inputValue(),'');
        }else if(editing||['renew','stale','downgrade'].includes(scenario)){
          const price=page.locator(editing?'#edit-product-price':'#add-product-price');
          await price.fill('880');
          await page.evaluate(s=>{
            window.delayPlan=true;
            if(s==='renew')window.renew();
            if(s==='stale'){const now=Date.now;Date.now=()=>now()+310000}
            if(s==='downgrade')window.plan='free';
            window.answer('owner');
          },scenario.replace('edit-',''));
          await page.waitForFunction(()=>window.phase==='ready'&&window.settlePlan);
          assert.ok(await submit.isDisabled());
          await field.evaluate(input=>input.form.requestSubmit());
          assert.equal(await page.evaluate(()=>window.writes),0);
          assert.equal(await field.evaluate(input=>input===window.previousInput),true);
          await page.evaluate(()=>window.settlePlan());
          if(scenario.endsWith('downgrade')){
            await field.waitFor({state:'detached'});
            assert.equal(await page.getByRole('button',{name:editing?'編輯與管理':'新增商品',exact:true}).count(),0);
          }else{
            await page.waitForFunction(()=>window.planReady);
            assert.ok(await submit.isEnabled());
            assert.ok(await field.evaluate(input=>input===window.previousInput));
            assert.equal(await field.inputValue(),edited);
            assert.equal(await price.inputValue(),'880');
          }
        } else {
          await page.evaluate(result=>window.answer(result),outcome);
          if(outcome==='error'){
            await page.waitForFunction(()=>window.phase==='background_refresh_failed');
            await page.getByRole('button',{name:'重新確認權限',exact:true}).waitFor();
            assert.equal(await field.inputValue(),'週末市集 · 編輯中');
            await page.evaluate(()=>window.dispatchEvent(new Event('online')));
            await page.waitForFunction(()=>window.answer&&window.phase==='background_refreshing');
            await page.evaluate(()=>window.answer('owner'));
          }
          if(outcome==='staff'){
            await page.waitForFunction(()=>window.staff&&window.phase==='ready');
            await field.waitFor({state:'detached'});
            assert.equal(await page.getByRole('button',{name:'新增營業',exact:true}).count(),0);
          }else{
            await page.waitForFunction(()=>window.phase==='ready'&&window.syncReady&&window.planReady);
            assert.ok(await submit.isEnabled());
            assert.deepEqual(await field.evaluate(input=>[input===window.previousInput,input.value,
              window.dbOpens,window.pulls,window.pushes]),[true,edited,...before.slice(1)]);
          }
        }
        assert.equal(await page.evaluate(()=>window.writes),0);
        assert.deepEqual(errors,[]);
        console.log('PASS',engine,scenario);
      }catch(error){
        console.error(engine,scenario,errors,await page.evaluate(()=>[window.phase,window.level,document.body.innerText.slice(0,120)]));
        throw error;
      }finally{await page.close()}
    }
  } finally {await browser.close()}
}
