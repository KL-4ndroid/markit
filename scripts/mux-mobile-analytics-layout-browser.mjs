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
const temp=mkdtempSync(join(tmpdir(),'feria-mux-analytics-layout-'));


// Real report components with synthetic long amounts and 30 days of data.
const source=`
import React from 'react';
import {createRoot} from 'react-dom/client';
import {AnalyticsKpiRow} from './components/analytics/AnalyticsKpiRow';
import {RecentMarketRevenuePreview} from './components/analytics/RecentMarketRevenuePreview';
import {DailyRevenueChart} from './components/analytics/DailyRevenueChart';
import {formatCurrency} from './lib/presentation/formatters';
import {BasicProductRankingCard} from './components/analytics/BasicProductRankingCard';
import {TopProductsCard} from './components/analytics/TopProductsCard';
import {RegionAnalyticsPanel} from './components/analytics/RegionAnalyticsPanel';
import {SettlementReportReader,ReportPeriodControls} from './components/reports/settlement/SettlementReportReader';
import {deriveRoleCapabilities} from './lib/permissions/role-capabilities';
import {buildReadableSettlementReport} from './lib/reporting/settlement-report-reading';
import {MarketHealthScoreCard} from './components/analytics/MarketHealthScoreCard';
import {MarketTrendCard} from './components/analytics/MarketTrendCard';
import {QuadrantGrid} from './components/analytics/QuadrantGrid';
import {ProductAffinityCard} from './components/analytics/ProductAffinityCard';
import {MarketCashPanel} from './components/markets/MarketCashPanel';
import {cashRecordId,formatCashCents} from './lib/markets/market-cash';
import {installNetworkPort} from './lib/platform/network-capability';
const amount=1234567890;
const dates=Array.from({length:30},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0'));
const values=new Map(dates.map((date,i)=>[date,i===0?amount:1000+i]));
const longName='隔離長名稱商品'+'A'.repeat(60);
const stamp=Date.parse('2026-11-01T00:00:00Z');
const market={id:'m1',owner_id:'owner',regionCode:'tw-tainan-city',name:'隔離長名稱市集'+'B'.repeat(60),location:'台南',startDate:dates[0],endDate:dates[0],status:'completed',boothCost:100,registrationFee:0,totalRevenue:amount,totalDeals:2,totalInteractions:3,createdAt:stamp,updatedAt:stamp,sync_status:'synced'};
const product={id:'p1',name:longName,category:'other',price:amount,cost:100,isActive:true,createdAt:stamp,updatedAt:stamp};
const stat={marketId:'m1',date:dates[0],revenue:amount,cost:200,profit:amount-200,dealCount:2,touchCount:2,inquiryCount:1,productsSold:[{productId:'p1',quantity:2,revenue:amount}],updatedAt:stamp};
const period={kind:'monthly',startDate:dates[0],endDate:dates[29],label:'2026/11'};
const report=buildReadableSettlementReport({capabilities:deriveRoleCapabilities({isOwner:true,staffRole:null}),generatedAtDate:dates[29],brandName:'隔離品牌',period,markets:[market],dailyStats:[stat],products:[product]});
const cashAmount=123456789;
window.__events=[{id:'event1',market_id:'m1',type:'deal_closed',sync_status:'synced',payload:{dealDate:dates[0],paymentMethod:'cash',totalAmount:cashAmount,items:[{productId:'p1',product_name:longName,quantity:2,price:cashAmount/2}]}}];
const cashData={opening:{mode:'total',amount:'2000'},closing:{mode:'total',amount:String(cashAmount+2000)},note:'隔離現金備註'+'C'.repeat(120)};
window.__cash={market,rows:[{id:cashRecordId('m1',dates[0]),ownerId:'owner',marketId:'m1',businessDate:dates[0],data:cashData,revision:1,mutationId:'fixture',updatedAt:new Date(stamp).toISOString()}],drafts:[]};
window.__cashSnapshot={marketId:'m1',key:'a'.repeat(32),capturedAt:new Date(stamp).toISOString(),events:window.__events};
window.__writes=0;window.__routes=[];
installNetworkPort({getCurrentStatus:()=>({connected:true,connectionType:'wifi'}),subscribe:()=>()=>{}});
window.__expected={currency:formatCurrency(amount),full:'$'+amount.toLocaleString('zh-TW'),longName,reportRevenue:formatCurrency(report.money.totalRevenue),cash:formatCashCents(cashAmount*100)};
const health={marketId:'m1',healthScore:82.5,grade:'A',metrics:{hourlyProfit:cashAmount,boothROI:1234567,conversionRate:20,aov:cashAmount},zScores:{hourlyProfitZ:1,boothROIZ:1,conversionRateZ:1,aovZ:1}};
const trend={direction:'improving',summary:'隔離趨勢',nextAction:'隔離建議',points:[{marketId:'m1',marketName:market.name,date:dates[0],revenue:amount,grossProfit:amount-200,netProfit:amount-300,fixedCost:100,dealCount:2}]};
createRoot(document.getElementById('root')).render(<main className="app-chrome-content mx-auto min-w-0 max-w-7xl space-y-5 px-4 py-6 sm:px-6">
 <AnalyticsKpiRow marketCount={123456} totalRevenue={amount} totalDeals={123456789} confidenceLabel="需更多有效市集紀錄才能確認"/>
 <RecentMarketRevenuePreview preview={{direction:'up',summary:'隔離營收比較',points:[{marketId:'m',marketName:'隔離長名稱市集'+'A'.repeat(60),date:dates[0],revenue:amount}]}}/>
 <DailyRevenueChart revenueMap={values} startDate={dates[0]} endDate={dates[29]}/>
 <BasicProductRankingCard ranking={{productName:longName,quantity:123456789}}/>
 <TopProductsCard topByQuantity={{productName:longName,quantity:123456789}} topByRevenue={{productName:longName,revenue:amount}} topByProfit={{productName:longName,profit:amount-200}}/>
 <RegionAnalyticsPanel ownerId="owner" markets={[market]} today={dates[29]} productNames={new Map([['p1',longName]])} refreshRevision={0}/>
 <ReportPeriodControls period={period} today={dates[29]} onApply={()=>{}}/>
 <SettlementReportReader report={report} productIds={['p1']} exportActions={null}/>
 <section aria-label="隔離進階分析" className="min-w-0 space-y-4">
  <MarketHealthScoreCard market={market} score={health} rank={1}/>
  <MarketTrendCard trend={trend}/>
  <QuadrantGrid stars={[market]} potentials={[]} precisies={[]} observables={[]} averages={{avgInteractions:123456789,avgConversionRate:0.2}}/>
  <ProductAffinityCard pairs={[{productA:longName,productB:longName+'B',coOccurrences:123456789,confidence:0.8,lift:1.4,support:0.2}]}/>
 </section>
 <MarketCashPanel marketId="m1" sessionDate={dates[0]} defaultOpen presentation="review"/>
</main>);
`;
const stubs={
 'next/link': "import React from 'react';export default function Link({href,children,...props}){return React.createElement('a',{href,...props},children);}",
 'next/navigation': "export function useRouter(){return {push(href){window.__routes.push(href);}};}",
 'dexie-react-hooks': "export function useLiveQuery(_query,deps){return deps?.length===2&&deps[0]==='owner'&&deps[1]==='m1'?window.__cash:window.__events;}",
 '@/lib/db': "export const db={};export function generateUUID(){return 'fixture';}",
 '@/lib/supabase/auth-context': "const user={id:'owner'};export function useAuth(){return {user};}",
 '@/lib/role-context': "export function useRoleContext(){return {userRole:{isStaff:false},roleRefreshState:{shouldMountProtectedChildren:true,isAuthorizationFresh:true}};}",
 '@/lib/supabase/market-cash': "export const cashCloud={};export async function readCashSales(){return window.__cashSnapshot;}",
 '@/lib/markets/market-cash-repository': "export class MarketCashRepository{async refresh(){}async stage(){window.__writes++;throw Error('unexpected fixture write');}async save(){window.__writes++;throw Error('unexpected fixture write');}async discard(){window.__writes++;throw Error('unexpected fixture write');}}"
};
const isolated={name:'mux-analytics-isolation',setup(b){
 b.onResolve({filter:/.*/},args=>Object.hasOwn(stubs,args.path)?{path:args.path,namespace:'mux-fixture'}:undefined);
 b.onLoad({filter:/.*/,namespace:'mux-fixture'},args=>({contents:stubs[args.path],loader:'js',resolveDir:root}));
}};
try{
 const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),plugins:[isolated],define:{
  'process.env.NODE_ENV':'"production"',
  'process.env.NEXT_PUBLIC_MARKET_JOURNALS_ENABLED':'"false"',
  'process.env.NEXT_PUBLIC_MARKET_CASH_ENABLED':'"true"',
  'process.env.NEXT_PUBLIC_MARKET_CASH_COMPARISON_ENABLED':'"true"',
 }});
 const cssFile=join(temp,'app.css');
 execFileSync(process.execPath,[join(root,'node_modules/tailwindcss/lib/cli.js'),'-c',join(root,'tailwind.config.ts'),'-i',join(root,'app/globals.css'),'-o',cssFile],{cwd:root,stdio:'inherit'});
 const css=readFileSync(cssFile,'utf8'),js=bundle.outputFiles[0].text;
 const html='<!doctype html><html lang="zh-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script src="/app.js"></script></body></html>';
 const failures=[];let passed=0;
 for(const [engine,driver] of [['chromium',chromium],['webkit',webkit]]){
  const browser=await driver.launch({headless:true});
  try{
   for(const [width,height] of [[320,568],[390,844],[844,390],[1440,900]]){
    const label=engine+'/'+width;
    const context=await browser.newContext({viewport:{width,height},isMobile:width<1000,hasTouch:width<1000,deviceScaleFactor:1,timezoneId:'Asia/Taipei'});
    let page;
    const errors=[];
    try{
     page=await context.newPage();page.setDefaultTimeout(12000);
     page.on('pageerror',e=>errors.push(e.stack ?? e.message));
     await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!=='https://mux-fixture.invalid')return route.abort();
      const assets={'/':{contentType:'text/html',body:html},'/app.js':{contentType:'application/javascript',body:js},'/app.css':{contentType:'text/css',body:css}};
      return assets[url.pathname]?route.fulfill(assets[url.pathname]):route.abort();
     });
     await page.goto('https://mux-fixture.invalid/');
     const kpi=page.getByRole('region',{name:'分析關鍵指標'});
     await kpi.waitFor();
     const summary=page.getByText('查看每日收入表格',{exact:true});
     const metrics=[];
     const report=page.getByRole('article',{name:'完整結算報告內容'});
     await report.waitFor();
     const regionPanel=page.getByRole('region',{name:'縣市分析'});
     await regionPanel.getByRole('heading',{name:'縣市表現'}).waitFor();
     await regionPanel.getByText(await page.evaluate(()=>window.__expected.cash),{exact:true}).first().waitFor();
     const cash=page.getByRole('region',{name:'現金銷售比較'});
     await cash.getByText(await page.evaluate(()=>window.__expected.cash),{exact:true}).first().waitFor();
     const advanced=page.getByRole('region',{name:'隔離進階分析'});
     await advanced.getByText('綜合健康評分',{exact:true}).waitFor();
     await advanced.getByRole('heading',{name:'市集象限分析',exact:true}).waitFor();
     for(const rootSize of [16,32]){
      await page.evaluate(n=>{document.documentElement.style.fontSize=n+'px';},rootSize);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await kpi.locator('p[title]').count(),4);
      assert.ok(await kpi.locator('p[title]').evaluateAll(els=>els.every(el=>el.textContent.trim()===el.title&&el.scrollWidth<=el.clientWidth+1)));
      assert.equal(await kpi.getByText(await page.evaluate(()=>window.__expected.currency),{exact:true}).count(),1);
      await summary.click();
      const table=page.getByRole('table',{name:'每日收入趨勢的表格資料'});
      await table.waitFor();
      assert.equal(await table.locator('tbody tr').count(),30);
      assert.equal(await table.getByText(await page.evaluate(()=>window.__expected.full),{exact:true}).count(),1);
      const basic=page.getByRole('region',{name:'銷量第一'});
      assert.equal(await basic.getByText(await page.evaluate(()=>window.__expected.longName),{exact:true}).count(),1);
      assert.equal(await report.locator('#overview').getByText(await page.evaluate(()=>window.__expected.reportRevenue),{exact:true}).count(),1);
      const gross=report.getByText('查看商品毛利估算',{exact:true});
      const costs=report.getByText('查看成本與分攤明細',{exact:true});
      await gross.click();await costs.click();
      const custom=page.getByRole('button',{name:'自訂',exact:true});
      await custom.click();
      const dateInputs=page.getByRole('form',{name:'自訂報告期間'}).locator('input[type=date]');
      assert.equal(await dateInputs.count(),2);
      await dateInputs.nth(0).fill('2026-11-20');
      const endDate=dateInputs.nth(1);
      await endDate.fill('2026-11-19');
      await page.getByRole('button',{name:'查看報告',exact:true}).click();
      const periodError=page.getByText('結束日期不可早於開始日期。',{exact:true});
      await periodError.waitFor();
      assert.equal(await endDate.getAttribute('aria-invalid'),'true');
      assert.equal(await endDate.getAttribute('aria-describedby'),await periodError.getAttribute('id'));
      assert.equal(await endDate.evaluate(el=>document.activeElement===el),true);
      await endDate.fill('2026-11-21');
      await periodError.waitFor({state:'detached'});
      assert.ok(await dateInputs.evaluateAll(els=>els.every(el=>el.getBoundingClientRect().width>0&&el.getBoundingClientRect().right<=document.documentElement.clientWidth+1)));
      assert.ok(await cash.getByText('現金差額：NT$0（目前記錄相符）',{exact:false}).first().isVisible());
      assert.equal(await page.evaluate(()=>window.__writes),0);
      const g=await page.evaluate(()=>({
       width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,
       tableWidth:document.querySelector('table').parentElement.clientWidth,
       tableScrollWidth:document.querySelector('table').parentElement.scrollWidth
      }));
      assert.ok(g.scrollWidth<=g.width+1,'report document overflow '+JSON.stringify(g));
      const region=page.getByRole('region',{name:'每日收入明細捲動區'});
      await region.focus();assert.equal(await region.evaluate(el=>document.activeElement===el),true);
      metrics.push({rootSize,...g});
      await summary.click();await custom.click();await gross.click();await costs.click();
     }
     assert.deepEqual(errors,[],label+' browser errors');
     passed++;console.log('MUX-06b analytics layout PASS '+label+' '+JSON.stringify(metrics));
    }catch(error){
     const diagnostic=await page?.evaluate(()=>({body:document.body.innerText.slice(0,600),scroll:scrollY,expected:window.__expected})).catch(()=>null);
     failures.push({label,message:error instanceof Error?error.message:String(error)});
     console.error('MUX-06b failed '+label,{...diagnostic,pageErrors:errors},error);
    }finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-06b matrix summary '+JSON.stringify({passed,failed:failures.length,failures}));
 assert.equal(passed+failures.length,8);
 assert.equal(failures.length,0,JSON.stringify(failures));
 console.log('Real KPI, daily chart, product, regional, settlement, advanced cards and cash panel/comparison; synthetic inputs and fake cloud/repository, not authenticated full routes or native evidence.');
}finally{rmSync(temp,{recursive:true,force:true});}
