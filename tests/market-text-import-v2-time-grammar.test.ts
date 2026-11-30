import assert from 'node:assert/strict';
import { parseMarketText } from '../lib/market-text-import/parser';
import { buildMarketTextImportPatch } from '../lib/market-text-import/merge';
import { validateParsedMarketDraft } from '../lib/market-text-import/validation';
import { structuredClock, scanClockRanges, validNoticeHours, readUniformOperatingRange, isDateScopedOperatingRow } from '../lib/market-text-import/time-grammar';
import type { MarketFormField } from '../lib/market-text-import/types';

assert.equal(structuredClock('23:59'),true);
assert.equal(structuredClock('24:30'),false);
assert.equal(structuredClock('24:30',true),true);
assert.equal(structuredClock('12:60'),false);
assert.equal(structuredClock('99:00'),false);
assert.equal(validNoticeHours('20:00','01:00'),false);
assert.equal(validNoticeHours('12:00','12:00'),false);
assert.deepEqual(scanClockRanges('市集時間:14:00~19:00'),[{start:'14:00',end:'19:00',valid:true}]);
assert.deepEqual(scanClockRanges('14:09:00-19:00'),[]);
assert.deepEqual(scanClockRanges('9:00-17:30'),[{start:'09:00',end:'17:30',valid:true}]);
assert.deepEqual(scanClockRanges('29:00-30:00；14:00-19:00'),[{start:'29:00',end:'30:00',valid:false},{start:'14:00',end:'19:00',valid:true}]);
assert.deepEqual(scanClockRanges('123:00-24:00'),[]);
const head='秋日森林市集\n活動日期：2026/10/03～2026/10/04\n地點：嘉義公園\n';
const inspect = (text: string, forbidden: MarketFormField[], expected: Record<string, unknown> = {}) => {
  const inputText=head+text;
  const result=parseMarketText({inputText,referenceDate:'2026-09-16',locale:'zh-TW'});
  if(!result.ok) assert.fail(result.error.code);
  assert.equal(validateParsedMarketDraft(inputText,'2026-09-16',result.draft).valid,true);
  assert.equal(result.draft.events.length,1);
  const event=result.draft.events[0];
  const patch=buildMarketTextImportPatch(event,event.candidates.map(c=>({candidateId:c.id}))).formData as Record<string,unknown>;
  for(const field of forbidden){
    assert.equal(field in patch,false,text+' '+field);
    assert.ok(!event.candidates.some(c=>c.field===field&&(c.applyPolicy==='eligible'||c.applyPolicy==='requires_option')),text+' '+field);
  }
  for(const [field,value] of Object.entries(expected)) assert.deepEqual(patch[field],value,text+' '+field);
};
const operating: MarketFormField[]=['operatingStartTime','operatingEndTime'];
for(const clock of ['29:00-30:00','14:60-19:00','17:00-02:00','14:00-14:00','17:00-24:30','123:00-24:00']){
  inspect('市集時間：'+clock,operating);
}
inspect('市集時間：14:00-19:00',['checkInTime'],{operatingStartTime:'14:00',operatingEndTime:'19:00'});
inspect('市集時間：14:00-19:00\n報到時間：25:00',['checkInTime']);
inspect('市集時間：14:00-19:00\n車輛進場時間：11:00',['earlyEntryTime']);
inspect('市集時間：14:00-19:00\n報到時間：12:00\n報到時間：13:00',['checkInTime']);
inspect('市集時間：14:00-19:00\n報到時間：12:00-13:00',['checkInTime']);
inspect('市集時間：14:00-19:00\n報到時間：12:00',['earlyEntryTime'],{checkInTime:'12:00'});
inspect('市集時間：14:00-19:00\n營業時間：14:00-20:00',operating);
console.log('market text import V2 time grammar and unsafe clock guards passed');

assert.deepEqual(readUniformOperatingRange('6. 市集活動時間:14:00-20:00'),{start:'14:00',end:'20:00'});
assert.deepEqual(readUniformOperatingRange('兩天統一營業時間:14:00-20:00'),{start:'14:00',end:'20:00'});
assert.deepEqual(readUniformOperatingRange('時間:15:00-21:00(報到時間為14:00-14:30)'),{start:'15:00',end:'21:00'});
assert.equal(readUniformOperatingRange('時間:2:00-7:00,未註明上午或下午'),null);
inspect('6. 市集活動時間：14:00-20:00',['checkInTime'],{operatingStartTime:'14:00',operatingEndTime:'20:00'});
inspect('時間：15:00-21:00（報到時間為14:00-14:30）',['checkInTime'],{operatingStartTime:'15:00',operatingEndTime:'21:00'});
inspect('市集時間：14:00-19:00\n營業時間：14:00-19:00',[],{operatingStartTime:'14:00',operatingEndTime:'19:00'});

assert.equal(isDateScopedOperatingRow('5/23 14:00~22:00'),true);
assert.equal(isDateScopedOperatingRow('2026/5/24(日) 14:00~21:00'),true);
assert.equal(isDateScopedOperatingRow('14:00-20:00'),false);
assert.equal(readUniformOperatingRange('2.市集時間:5/22 14:00~22:00'),null);
assert.equal(readUniformOperatingRange('時間:5/22、5/23 14:00~22:00'),null);
inspect('2.市集時間：10/03 14:00-22:00\n10/04 14:00-21:00',operating);
inspect('市集時間：14:00-22:00\n10/04 14:00-21:00',operating);
