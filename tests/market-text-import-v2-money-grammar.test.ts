import assert from 'node:assert/strict';
import { readUnsignedAmount, isSafeMoneyAmount, hasMalformedYuanAmount, moneyUnit, currencyFor, readExplicitTwdBoothFee, hasMalformedPrefixedAmount, readLabelledEventFee } from '../lib/market-text-import/money-grammar';
import { parseMarketText } from '../lib/market-text-import/parser';
import { defaultSelections, previewImportSelection } from '../lib/market-text-import/registration-review-view';
import { buildMarketTextImportPatch, applyMarketTextImportFormData } from '../lib/market-text-import/merge';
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

// User's exact manual acceptance A. Verify not just token recognition but default
// review selections and existing form payload with no new storage fields.
const acceptanceA='市集名稱：冬日手作市集\n活動日期：2026/12/5－12/6\n活動地點：台南示範公園\n提前進場時間：09:00\n報到時間：10:00\n營業時間：11:00－18:00\n攤位費：NT$ 1,600／全檔期\n保證金：NT$ 500\n主辦免費提供桌子一張\n椅子租金：NT$ 100／全檔期\n陽傘需自備';
const readA=(inputText:string)=>{
  const result=parseMarketText({inputText,referenceDate:'2026-12-01',locale:'zh-TW'});
  if(!result.ok)assert.fail(result.error.code);
  assert.equal(validateParsedMarketDraft(inputText,'2026-12-01',result.draft).valid,true);
  assert.equal(result.draft.events.length,1);
  return result.draft.events[0];
};
const eventA=readA(acceptanceA);
const empty={name:'',location:'',startDate:'',endDate:'',registrationFee:0,boothCost:0,deposit:0,chairRental:0,tableRental:0,umbrellaRental:0,dates:[],notes:'保留',tableFree:false,chairFree:false,umbrellaFree:false};
const autoA=defaultSelections(eventA,empty);
const previewA=previewImportSelection(eventA,autoA,empty);
assert.deepEqual(previewA.blockedIds,[]);
const filledA=applyMarketTextImportFormData(empty,previewA.patch);
assert.equal(filledA.boothCost,1600);
assert.equal(filledA.deposit,500);
assert.equal(filledA.chairRental,100);
assert.equal(filledA.notes,'保留');
assert.equal(filledA.chairFree,false);
assert.equal(filledA.registrationConditions?.chairFree,'rental');
assert.equal(empty.boothCost,0);
const kept={...empty,dates:['2026-12-05'],chairRental:88};
const partialA=previewImportSelection(eventA,defaultSelections(eventA,kept),kept);
assert.deepEqual(partialA.blockedIds,[]);
assert.equal(partialA.patch.formData.boothCost,undefined);
assert.equal(partialA.patch.formData.deposit,undefined);
assert.equal(applyMarketTextImportFormData(kept,partialA.patch).chairRental,88);
for(const [raw,field,amount] of [['攤位費:NT$ 1,600/全檔期','boothCost',1600],['保證金:NT$ 500','deposit',500],['椅子租金:NT$ 100/全檔期','chairRental',100],['桌子租金:TWD 200/整場','tableRental',200],['陽傘租借費:新台幣 300/全場','umbrellaRental',300]] as const)assert.deepEqual(readLabelledEventFee(raw),{field,amount});
for(const raw of ['椅子租金:NT$ 100/日','椅子租金:NT$ 100/張','椅子租金:NT$ 100','椅子租金:NT$ 100-200/全檔期','椅子租金:NT$ -100/全檔期','椅子租金:NT$ 10,0/全檔期','椅子租金:NT$ 100.50/全檔期','椅子租金:USD 100/全檔期','椅子租金:NT$ 100/全檔期（可選）','應繳總額:NT$ 100/全檔期','用電費:NT$ 100/全檔期'])assert.equal(readLabelledEventFee(raw),null,raw);
for(const input of [acceptanceA.replace('椅子租金：NT$ 100／全檔期','椅子租金：NT$ 100／日'),acceptanceA.replace('椅子租金：NT$ 100／全檔期','椅子租金：NT$ -100／全檔期'),acceptanceA+'\n椅子租金：NT$ 200／全檔期',acceptanceA+'\n主辦免費提供椅子一張',acceptanceA+'\n實際攤型尚未確認',acceptanceA+'\n訂單明細\n應繳總額：NT$ 9999']){
  const event=readA(input);
  assert.equal(previewImportSelection(event,defaultSelections(event,empty),empty).patch.formData.chairRental,undefined,input);
}
console.log('manual acceptance A: labelled NT$ whole-event fee integration and negative contrasts passed');
