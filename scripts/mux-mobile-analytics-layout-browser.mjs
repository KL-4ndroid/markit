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
const amount=1234567890;
const dates=Array.from({length:30},(_,i)=>'2026-11-'+String(i+1).padStart(2,'0'));
const values=new Map(dates.map((date,i)=>[date,i===0?amount:1000+i]));
window.__expected={currency:formatCurrency(amount),full:'$'+amount.toLocaleString('zh-TW')};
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
     passed++;console.log('MUX-06a analytics layout PASS '+label+' '+JSON.stringify(metrics));
    }catch(error){
     const diagnostic=await page?.evaluate(()=>({body:document.body.innerText.slice(0,600),scroll:scrollY,expected:window.__expected})).catch(()=>null);
     failures.push({label,message:error instanceof Error?error.message:String(error)});
     console.error('MUX-06a failed '+label,diagnostic,error);
    }finally{await context.close();}
   }
  }finally{await browser.close();}
 }
 console.log('MUX-06a matrix summary '+JSON.stringify({passed,failed:failures.length,failures}));
 assert.equal(passed+failures.length,6);
 assert.equal(failures.length,0,JSON.stringify(failures));
 console.log('Actual KPI, recent revenue and daily chart/table components; synthetic data, not full authenticated report or native evidence.');
}finally{rmSync(temp,{recursive:true,force:true});}
