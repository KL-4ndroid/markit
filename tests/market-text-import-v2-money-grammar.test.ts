import assert from 'node:assert/strict';
import { readUnsignedAmount, isSafeMoneyAmount, hasMalformedYuanAmount, moneyUnit, currencyFor, readExplicitTwdBoothFee, hasMalformedPrefixedAmount } from '../lib/market-text-import/money-grammar';
import { parseMarketText } from '../lib/market-text-import/parser';
import { buildMarketTextImportPatch } from '../lib/market-text-import/merge';
import { validateParsedMarketDraft } from '../lib/market-text-import/validation';
import type { ParsedMarketEvent, MarketFormField } from '../lib/market-text-import/types';

assert.equal(readUnsignedAmount('1,200'),1200);
assert.equal(readUnsignedAmount('0'),0);
for(const value of ['-1200','12,34','1.5','9007199254740992','1,200,','']) assert.equal(readUnsignedAmount(value),null,value);
assert.equal(isSafeMoneyAmount(Infinity),false);
assert.equal(hasMalformedYuanAmount('攤位費：1,200元；保證金500元'),false);
for(const value of ['-1200元','負 1200元','12,34元','1.5元','9007199254740992元']) assert.equal(hasMalformedYuanAmount(value),true,value);
assert.equal(moneyUnit('1500元/日'),'per_day');
assert.equal(currencyFor('台南','1500元').currencyStatus,'inferable');
assert.equal(currencyFor('','TWD 1500').currencyStatus,'exact');
const head='秋日森林市集\n活動日期：2026/10/03～2026/10/04\n地點：嘉義公園\n';
for(const amount of ['-1200','12,34','1.5','9007199254740992']){
  const inputText=head+'攤位費：'+amount+'元';
  const result=parseMarketText({inputText,referenceDate:'2026-09-16',locale:'zh-TW'});
  if(!result.ok) assert.fail(result.error.code);
  assert.equal(validateParsedMarketDraft(inputText,'2026-09-16',result.draft).valid,true);
  for(const event of result.draft.events){
    assert.ok(!event.candidates.some(c=>c.field==='boothCost'&&(c.applyPolicy==='eligible'||c.applyPolicy==='requires_option')),amount);
    assert.equal(buildMarketTextImportPatch(event,event.candidates.map(c=>({candidateId:c.id}))).formData.boothCost,undefined);
  }
}
const forged = (fields: Array<[MarketFormField, unknown]>): ParsedMarketEvent => {
  const candidates = fields.map(([field,value],index)=>({id:'c'+index,field,status:'exact' as const,value,evidenceIds:[],reasonCode:'test_fixture',applyPolicy:'eligible' as const}));
  return {id:'event-1',label:'synthetic boundary',candidateIds:candidates.map(c=>c.id),candidates};
};
const forgedEvent=forged([['boothCost',{amount:-1}],['deposit',{amount:9007199254740992}],['checkInTime',{kind:'single',start:'99:00'}],['operatingStartTime',{kind:'single',start:'17:00'}],['operatingEndTime',{kind:'single',end:'02:00'}],['name','示範市集']]);
const patch=buildMarketTextImportPatch(forgedEvent,forgedEvent.candidates.map(c=>({candidateId:c.id})));
assert.deepEqual(patch.formData,{name:'示範市集'});
assert.deepEqual(patch.appliedCandidateIds,['c5']);
console.log('market text import V2 money grammar and patch boundary passed');

assert.equal(currencyFor('台南','USD 100 元').currency,null);
assert.equal(currencyFor('','NT$ 800').currency,'TWD');
assert.equal(readExplicitTwdBoothFee('已確認攤位費:NT$ 1,234'),1234);
assert.equal(readExplicitTwdBoothFee('已確認攤位費 TWD 1000 元。'),1000);
assert.equal(readExplicitTwdBoothFee('主辦確認本品牌攤位免費,無須繳交攤位費。'),0);
for(const value of ['攤位費:NT$ -800','攤位費:NT$ 800.50','攤位費:NT$ 12,34']){
  assert.equal(readExplicitTwdBoothFee(value),null);
  assert.equal(hasMalformedPrefixedAmount(value),true);
}
for(const [text,expected] of [['已確認攤位費:NT$ 1,234',1234],['攤位費:NT$ 800',800],['已確認攤位費 TWD 1000 元。',1000],['主辦確認本品牌攤位免費,無須繳交攤位費。',0]] as const){
  const inputText=head+text;
  const result=parseMarketText({inputText,referenceDate:'2026-09-16',locale:'zh-TW'});
  if(!result.ok) assert.fail(result.error.code);
  assert.equal(validateParsedMarketDraft(inputText,'2026-09-16',result.draft).valid,true);
  const event=result.draft.events[0];
  assert.equal(buildMarketTextImportPatch(event,event.candidates.map(c=>({candidateId:c.id}))).formData.boothCost,expected,text);
}
