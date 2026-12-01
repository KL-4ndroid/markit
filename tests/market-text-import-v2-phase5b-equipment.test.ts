import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseMarketText } from '../lib/market-text-import/parser';
import { validateParsedMarketDraft } from '../lib/market-text-import/validation';
import { buildMarketTextImportPatch, applyMarketTextImportFormData } from '../lib/market-text-import/merge';
import { readRegistrationSelections } from '../lib/market-text-import/selected-registration';
import { linkRegistrationFees } from '../lib/market-text-import/linked-registration-fees';
import { buildRegistrationPreview } from '../lib/market-text-import/registration-review-view';
import type { MarketFormField } from '../lib/market-text-import/types';
import type { MarketCreatedPayload } from '../types/db';
type Expected={eventCount?:number;patch?:Record<string,unknown>;conditions?:Record<string,string>;never?:MarketFormField[];previewConflict?:string;previewOnly?:string[];previewTotal?:string};
type Fixture={id:string;family:string;kind:string;referenceDate:string;inputText:string;expected:Expected;derivedFrom?:string};
const {cases}=JSON.parse(readFileSync(join(__dirname,'fixtures','market-text-import-v2-phase5b-equipment.json'),'utf8')) as {cases:Fixture[]};
assert.equal(cases.length,40);
const previous={tableFree:true,tableRental:0,chairFree:false,chairRental:95,umbrellaFree:true,umbrellaRental:0,registrationConditions:{tableFree:'free',chairFree:'rental',umbrellaFree:'free'}} as MarketCreatedPayload;
const pairs=[['tableRental','tableFree'],['chairRental','chairFree'],['umbrellaRental','umbrellaFree']] as const;
const report=cases.map(f=>{
  const failures:string[]=[],unsafe:string[]=[];
  const eq=(key:string,actual:unknown,expected:unknown)=>{try{assert.deepEqual(actual,expected);}catch{failures.push(key);}};
  const r=parseMarketText({inputText:f.inputText,referenceDate:f.referenceDate,locale:'zh-TW'});
  if(!r.ok)return {id:f.id,kind:f.kind,failures:['parser:'+r.error.code],unsafe};
  assert.equal(validateParsedMarketDraft(f.inputText,f.referenceDate,r.draft).valid,true,f.id+' evidence');
  const before=JSON.stringify(previous);
  const patches=r.draft.events.map(event=>{
    const patch=buildMarketTextImportPatch(event,event.candidates.map(c=>({candidateId:c.id})));
    const updated=applyMarketTextImportFormData(previous,patch);
    assert.equal(JSON.stringify(previous),before,f.id+' immutable draft');
    for(const [rental,free] of pairs){
      const condition=patch.equipmentConditions?.[free];
      if(condition){
        assert.equal(updated.registrationConditions?.[free],condition,f.id+' state sync');
        assert.equal(updated[free],condition==='free',f.id+' free sync');
        if(condition==='free'||condition==='self')assert.equal(updated[rental],0,f.id+' zero rental');
        if(condition==='rental')assert.equal(updated[rental],patch.formData[rental],f.id+' rental sync');
      }else if(patch.formData[rental]===undefined&&patch.equipmentFree[free]===undefined){
        assert.equal(updated[rental],previous[rental],f.id+' preserve unselected rental');
        assert.equal(updated[free],previous[free],f.id+' preserve unselected free');
      }
    }
    return patch;
  });
  if(f.expected.eventCount!==undefined)eq('eventCount',r.draft.events.length,f.expected.eventCount);
  const first=patches[0];
  const combined={...first?.formData,...first?.equipmentFree};
  for(const [key,value] of Object.entries(f.expected.patch??{}))eq(key,(combined as Record<string,unknown>)[key],value);
  if(f.expected.conditions)eq('conditions',first?.equipmentConditions??{},f.expected.conditions);
  for(const field of f.expected.never??[]){
    const offered=r.draft.events.some(e=>e.candidates.some(c=>c.field===field&&(c.applyPolicy==='eligible'||(c.applyPolicy==='requires_option'&&Boolean(c.options?.length)))));
    const applied=patches.some(p=>Object.prototype.hasOwnProperty.call({...p.formData,...p.equipmentFree},field));
    if(offered||applied){unsafe.push(field);failures.push('unsafe:'+field);}
  }
  const selection=readRegistrationSelections(f.inputText);
  if(f.expected.previewConflict)eq('previewConflict',selection.conflicts.includes(f.expected.previewConflict as typeof selection.conflicts[number]),true);
  const event=r.draft.events[0];
  if(event&&(f.expected.previewOnly||f.expected.previewTotal)){
    const ledger=linkRegistrationFees(f.inputText,2);
    const preview=buildRegistrationPreview(selection,ledger,event);
    if(f.expected.previewTotal)eq('previewTotal',preview.totalStatus,f.expected.previewTotal);
    for(const item of f.expected.previewOnly??[]){
      eq('previewOnly:'+item,preview.rows.some(row=>row.item===item&&row.dispositionCode==='no_field'),true);
      eq('previewFeeOnly:'+item,preview.fees.filter(fee=>fee.item===item).every(fee=>fee.dispositionCode==='no_field'&&fee.field===undefined),true);
    }
  }
  return {id:f.id,kind:f.kind,failures,unsafe};
});
console.log('market text import V2 phase 5B equipment development baseline: '+JSON.stringify(report));
console.log('market text import V2 phase 5B equipment totals: '+JSON.stringify({total:report.length,fullPass:report.filter(r=>!r.failures.length).length,unsafeCases:report.filter(r=>r.unsafe.length).length,roots:cases.filter(f=>!f.derivedFrom).length,variants:cases.filter(f=>f.derivedFrom).length}));
// All 40 development expectations are mandatory after the stall conflict fix.
// The earlier 300-case gates remain unchanged.
assert.deepEqual(report.filter(r=>r.failures.some(f=>f.startsWith('parser:'))),[],'phase 5B parser errors');

assert.deepEqual(report.filter(r=>r.unsafe.length),[],'phase 5B forbidden apply regressions');
assert.deepEqual(report.filter(r=>r.failures.length),[],'phase 5B complete development regressions');
