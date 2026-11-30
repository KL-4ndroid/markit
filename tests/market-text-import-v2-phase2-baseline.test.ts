import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseMarketText } from '../lib/market-text-import/parser';
import { validateParsedMarketDraft } from '../lib/market-text-import/validation';
import { buildMarketTextImportPatch } from '../lib/market-text-import/merge';
import type { MarketFormField } from '../lib/market-text-import/types';

type Expected = {
  eventCount?: number; patch?: Record<string, unknown>; never?: MarketFormField[];
  notNew?: boolean; reviewDates?: string[];
};
type Fixture = {
  id: string; family: string; kind: string; referenceDate: string; inputText: string;
  sourceMode: string; split: string; derivedFrom?: string; expected: Expected;
};
const corpus = JSON.parse(readFileSync(join(__dirname,'fixtures/market-text-import-v2-phase2.json'),'utf8')) as { cases: Fixture[] };
assert.equal(corpus.cases.length,39);
const byId = new Map(corpus.cases.map(f=>[f.id,f]));
assert.equal(byId.size,39);
for(const f of corpus.cases){
  assert.equal(f.split,'development');
  assert.ok(f.inputText.trim());
  if(f.derivedFrom) assert.equal(byId.get(f.derivedFrom)?.family,f.family);
}
const report = corpus.cases.map(f=>{
  const failures: string[]=[]; const unsafe: string[]=[];
  const response=parseMarketText({inputText:f.inputText,referenceDate:f.referenceDate,locale:'zh-TW'});
  if(!response.ok) return {id:f.id,family:f.family,kind:f.kind,failures:['parser:'+response.error.code],unsafe};
  const draft=response.draft;
  assert.equal(validateParsedMarketDraft(f.inputText,f.referenceDate,draft).valid,true,f.id+' evidence contract');
  const eq=(field:string,actual:unknown,expected:unknown)=>{
    try {assert.deepEqual(actual,expected);}catch{failures.push(field);}
  };
  const patches=draft.events.map(e=>{
    const patch=buildMarketTextImportPatch(e,e.candidates.map(c=>({candidateId:c.id})));
    return {...patch.formData,...patch.equipmentFree};
  });
  if(f.expected.eventCount!==undefined) eq('eventCount',draft.events.length,f.expected.eventCount);
  if(f.expected.notNew) eq('notNew',['reject','insufficient'].includes(draft.disposition),true);
  for(const [key,value] of Object.entries(f.expected.patch??{})) eq(key,(patches[0] as Record<string,unknown>|undefined)?.[key],value);
  if(f.expected.reviewDates){
    const value=draft.events[0]?.candidates.find(c=>c.field==='dates')?.value as {dates?:string[]}|undefined;
    eq('reviewDates',value?.dates,f.expected.reviewDates);
  }
  for(const field of f.expected.never??[]){
    const canApply=draft.events.some(e=>e.candidates.some(c=>c.field===field&&(c.applyPolicy==='eligible'||(c.applyPolicy==='requires_option'&&Boolean(c.options?.length)))));
    if(canApply){unsafe.push(field);failures.push('unsafe:'+field);}
  }
  return {id:f.id,family:f.family,kind:f.kind,failures,unsafe};
});
console.log('market text import V2 phase 2 development baseline: '+JSON.stringify(report));
console.log('market text import V2 phase 2 totals: '+JSON.stringify({
  total:report.length, fullPass:report.filter(r=>!r.failures.length).length,
  unsafeCases:report.filter(r=>r.unsafe.length).length,
  sourceCases:corpus.cases.filter(f=>!f.derivedFrom).length,
  variantCases:corpus.cases.filter(f=>f.derivedFrom).length
}));
// Complete-case coverage remains a development diagnostic. Evidence, safety and
// the explicitly repaired cases below are regression gates, not release approval.

// Phase 2 P0: every explicitly forbidden apply policy is now a hard regression.
assert.deepEqual(report.filter(item => item.unsafe.length > 0), [], 'phase 2 unsafe apply regressions');

assert.deepEqual(report.filter(item => item.failures.some(failure => failure.startsWith('parser:'))), [], 'phase 2 unexpected parser errors');
const repairedIds = new Set(Array.from({length:39},(_,i)=>i+1).map(n => 'V2-B-' + String(n).padStart(3,'0')));
assert.equal(report.filter(item => repairedIds.has(item.id)).length, repairedIds.size);
for (const item of report.filter(item => repairedIds.has(item.id))) assert.deepEqual(item.failures, [], 'phase 2 repaired regression ' + item.id);

// Paid-order variants must not authorize booth cost when reconciliation or identity fails.
const paidOrder = corpus.cases.find(f=>f.id==='V2-B-021')!;
for(const inputText of [
  "【市集商城】付款狀態：已付款\n訂單日期：2026-11-25 09:42AM GMT+08:00\n2027 1月｜示範廊道 攤位費用\n週五 1/22 遮陽傘攤位\n1 x NT$650\n1/23 遮陽傘攤位\n1 x NT$1180\n1/24 遮陽傘攤位\n1 x NT$1180\n設備加租 1 x NT$200\n總計 NT$3310", // wrong_total
  "【市集商城】付款狀態：已付款\n訂單日期：2026-11-25 09:42AM GMT+08:00\n2027 1月｜示範廊道 攤位費用\n週五 1/22 遮陽傘攤位\n1 x NT$650\n1/23 遮陽傘攤位\n1 x NT$1180\n1/24 遮陽傘攤位\n1 x NT$1180\n未分類費用 1 x NT$200\n總計 NT$3210", // unknown_item
  "【市集商城】付款狀態：未付款\n訂單日期：2026-11-25 09:42AM GMT+08:00\n2027 1月｜示範廊道 攤位費用\n週五 1/22 遮陽傘攤位\n1 x NT$650\n1/23 遮陽傘攤位\n1 x NT$1180\n1/24 遮陽傘攤位\n1 x NT$1180\n設備加租 1 x NT$200\n總計 NT$3210", // unpaid
  "【市集商城】付款狀態：已付款\n訂單日期：2026-11-25 09:42AM GMT+08:00\n2027 1月｜示範廊道 攤位費用\n週六 1/22 遮陽傘攤位\n1 x NT$650\n1/23 遮陽傘攤位\n1 x NT$1180\n1/24 遮陽傘攤位\n1 x NT$1180\n設備加租 1 x NT$200\n總計 NT$3210", // wrong_weekday
  "【市集商城】付款狀態：已付款\n訂單日期：2026-11-25 09:42AM GMT+08:00\n2027 1月｜示範廊道 攤位費用\n週五 1/22 遮陽傘攤位\n1 x NT$650\n1/23 遮陽傘攤位\n1 x NT$1180\n1/23 遮陽傘攤位\n1 x NT$1180\n設備加租 1 x NT$200\n總計 NT$3210", // duplicate_date
  "【市集商城】付款狀態：已付款\n訂單日期：2026-11-25 09:42AM GMT+08:00\n2027 1月｜示範廊道 攤位費用\n週五 1/22 遮陽傘攤位\n2 x NT$650\n1/23 遮陽傘攤位\n1 x NT$1180\n1/24 遮陽傘攤位\n1 x NT$1180\n設備加租 1 x NT$200\n總計 NT$3210", // wrong_quantity
  "【市集商城】付款狀態：已付款\n訂單日期：2026-11-25 09:42AM GMT+08:00\n2027 1月｜示範廊道 攤位費用\n週五 1/22 遮陽傘攤位\n1 x NT$650\n1/23 遮陽傘攤位\n1 x NT$1180\n1/24 遮陽傘攤位\n1 x NT$1180\n設備加租 1 x NT$300\n總計 NT$3210", // wrong_equipment
]){
 const response=parseMarketText({inputText,referenceDate:paidOrder.referenceDate,locale:'zh-TW'});
 assert.ok(response.ok);
 assert.equal(response.draft.events.some(e=>e.candidates.some(c=>c.field==='boothCost'&&['eligible','requires_option'].includes(c.applyPolicy))),false);
 assert.equal(validateParsedMarketDraft(inputText,paidOrder.referenceDate,response.draft).valid,true);
}
