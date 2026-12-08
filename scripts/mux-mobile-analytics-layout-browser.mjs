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
window.__events=[{id:'event1',market_id:'m1',type:'deal_closed',sync_status:'synced',payload:{dealDate:dates[0],totalAmount:amount,items:[{productId:'p1',product_name:longName,quantity:2,price:amount/2}]}}];
window.__expected={currency:formatCurrency(amount),full:'
createRoot(document.getElementById('root')).render(<main className="app-chrome-content mx-auto min-w-0 max-w-7xl space-y-5 px-4 py-6 sm:px-6">
 <AnalyticsKpiRow marketCount={123456} totalRevenue={amount} totalDeals={123456789} confidenceLabel="需更多有效市集紀錄才能確認"/>
 <RecentMarketRevenuePreview preview={{direction:'up',summary:'隔離營收比較',points:[{marketId:'m',marketName:'隔離長名稱市集'+'A'.repeat(60),date:dates[0],revenue:amount}]}}/>
 <DailyRevenueChart revenueMap={values} startDate={dates[0]} endDate={dates[29]}/>
 <BasicProductRankingCard ranking={{productName:longName,quantity:123456789}}/>
 <TopProductsCard topByQuantity={{productName:longName,quantity:123456789}} topByRevenue={{productName:longName,revenue:amount}} topByProfit={{productName:longName,profit:amount-200}}/>
 <RegionAnalyticsPanel ownerId="owner" markets={[market]} today={dates[29]} productNames={new Map([['p1',longName]])} refreshRevision={0}/>
 <ReportPeriodControls period={period} today={dates[29]} onApply={()=>{}}/>
 <SettlementReportReader report={report} productIds={['p1']} exportActions={null}/>
</main>);
`;
const stubs={
 'next/link': "import React from 'react';export default function Link({href,children,...props}){return React.createElement('a',{href,...props},children);}",
 'dexie-react-hooks': "export function useLiveQuery(){return window.__events;}",
 '@/lib/db': "export const db={};"
};
const isolated={name:'mux-analytics-isolation',setup(b){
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
   for(const [width,height] of [[320,568],[390,844],[844,390],[1440,900]]){
    const label=engine+'/'+width;
    const context=await browser.newContext({viewport:{width,height},isMobile:width<1000,hasTouch:width<1000,deviceScaleFactor:1,timezoneId:'Asia/Taipei'});
    let page;
    try{
     page=await context.newPage();page.setDefaultTimeout(12000);
     const errors=[];page.on('pageerror',e=>errors.push(e.message));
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
     await page.getByRole('region',{name:'縣市分析'}).getByRole('heading',{name:'縣市表現'}).waitFor();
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
      assert.ok(await dateInputs.evaluateAll(els=>els.every(el=>el.getBoundingClientRect().width>0&&el.getBoundingClientRect().right<=document.documentElement.clientWidth+1)));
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
     console.error('MUX-06b failed '+label,diagnostic,error);
    }finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-06b matrix summary '+JSON.stringify({passed,failed:failures.length,failures}));
 assert.equal(passed+failures.length,8);
 assert.equal(failures.length,0,JSON.stringify(failures));
 console.log('Real KPI, daily chart, product ranks, regional panel/model, settlement reader/model and period controls; synthetic data, not authenticated route or native evidence.');
}finally{rmSync(temp,{recursive:true,force:true});}
+amount.toLocaleString('zh-TW'),longName,reportRevenue:formatCurrency(report.money.totalRevenue)};
createRoot(document.getElementById('root')).render(<main className="app-chrome-content mx-auto min-w-0 max-w-7xl space-y-5 px-4 py-6 sm:px-6">
 <AnalyticsKpiRow marketCount={123456} totalRevenue={amount} totalDeals={123456789} confidenceLabel="需更多有效市集紀錄才能確認"/>
 <RecentMarketRevenuePreview preview={{direction:'up',summary:'隔離營收比較',points:[{marketId:'m',marketName:'隔離長名稱市集'+'A'.repeat(60),date:dates[0],revenue:amount}]}}/>
 <DailyRevenueChart revenueMap={values} startDate={dates[0]} endDate={dates[29]}/>
</main>);
`;
try{
 const bundle=await build({stdin:{contents:source,resolveDir:root,loader:'tsx'},bundle:true,write:false,platform:'browser',format:'iife',jsx:'automatic',tsconfig:join(root,'tsconfig.json'),define:{'process.env.NODE_ENV':'"production"'}});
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
    const context=await browser.newContext({viewport:{width,height},isMobile:true,hasTouch:true,deviceScaleFactor:1,timezoneId:'Asia/Taipei'});
    let page;
    try{
     page=await context.newPage();page.setDefaultTimeout(12000);
     const errors=[];page.on('pageerror',e=>errors.push(e.message));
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
      const g=await page.evaluate(()=>({
       width:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,
       tableWidth:document.querySelector('table').parentElement.clientWidth,
       tableScrollWidth:document.querySelector('table').parentElement.scrollWidth
      }));
      assert.ok(g.scrollWidth<=g.width+1,'report document overflow '+JSON.stringify(g));
      const region=page.getByRole('region',{name:'每日收入明細捲動區'});
      await region.focus();assert.equal(await region.evaluate(el=>document.activeElement===el),true);
      metrics.push({rootSize,...g});
      await summary.click();
     }
     assert.deepEqual(errors,[],label+' browser errors');
     passed++;console.log('MUX-06b analytics layout PASS '+label+' '+JSON.stringify(metrics));
    }catch(error){
     const diagnostic=await page?.evaluate(()=>({body:document.body.innerText.slice(0,600),scroll:scrollY,expected:window.__expected})).catch(()=>null);
     failures.push({label,message:error instanceof Error?error.message:String(error)});
     console.error('MUX-06b failed '+label,diagnostic,error);
    }finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-06b matrix summary '+JSON.stringify({passed,failed:failures.length,failures}));
 assert.equal(passed+failures.length,6);
 assert.equal(failures.length,0,JSON.stringify(failures));
 console.log('Actual KPI, recent revenue and daily chart/table components; synthetic data, not full authenticated report or native evidence.');
}finally{rmSync(temp,{recursive:true,force:true});}
