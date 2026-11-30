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
const corpus = JSON.parse(readFileSync(join(__dirname,'fixtures/market-text-import-v2-phase3.json'),'utf8')) as { cases: Fixture[] };
assert.equal(corpus.cases.length,30);
const byId = new Map(corpus.cases.map(f=>[f.id,f]));
assert.equal(byId.size,30);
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
console.log('market text import V2 phase 3 development baseline: '+JSON.stringify(report));
console.log('market text import V2 phase 3 totals: '+JSON.stringify({
  total:report.length, fullPass:report.filter(r=>!r.failures.length).length,
  unsafeCases:report.filter(r=>r.unsafe.length).length,
  sourceCases:corpus.cases.filter(f=>!f.derivedFrom).length,
  variantCases:corpus.cases.filter(f=>f.derivedFrom).length
}));
// Research baseline: do not promote pending first-pass labels to release gates.

// Lock the repaired development cases and every annotated forbidden apply policy.
assert.deepEqual(report.filter(item=>item.unsafe.length>0),[],'phase 3 forbidden apply regressions');
assert.deepEqual(report.filter(item=>item.failures.some(f=>f.startsWith('parser:'))),[],'phase 3 parser errors');
const locked = new Set(["V2-C-001","V2-C-002","V2-C-003","V2-C-004","V2-C-005","V2-C-006","V2-C-007","V2-C-008","V2-C-009","V2-C-010","V2-C-011","V2-C-013","V2-C-014","V2-C-015","V2-C-016","V2-C-017","V2-C-018","V2-C-019","V2-C-020","V2-C-021","V2-C-022","V2-C-023","V2-C-024","V2-C-025","V2-C-026","V2-C-028","V2-C-029","V2-C-030"]);
for(const item of report.filter(item=>locked.has(item.id))) assert.deepEqual(item.failures,[],'phase 3 regression '+item.id);
