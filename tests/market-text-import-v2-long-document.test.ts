import assert from 'node:assert/strict';
import { findLongMarketFocus, parseFocusedMarketText } from '../lib/market-text-import/long-document';
import { parseMarketText } from '../lib/market-text-import/parser';
import { validateParsedMarketDraft } from '../lib/market-text-import/validation';
import { buildMarketTextImportPatch } from '../lib/market-text-import/merge';
import { defaultSelections, previewImportSelection } from '../lib/market-text-import/registration-review-view';
import { MARKET_TEXT_IMPORT_V2_CASES } from './fixtures/market-text-import-v2-user-scenarios';

const fixture = MARKET_TEXT_IMPORT_V2_CASES[1];
const prefix = ('🎪行政規範與品牌說明。'.repeat(60) + '\r\n').repeat(30);
const suffix = '\r\n' + ('其他注意事項，費用仍須確認。'.repeat(50) + '\r\n').repeat(10);
const inputText = prefix + fixture.inputText.replace(/\n/g, '\r\n') + suffix;
const request = { inputText, referenceDate: fixture.referenceDate, locale: 'zh-TW' as const };
assert.ok(Array.from(inputText).length > 20_000);
assert.deepEqual(parseMarketText(request), { ok: false, error: { code: 'input_too_long' } });
const focus = findLongMarketFocus(inputText);
assert.ok(focus);
assert.equal(focus.start, Array.from(prefix).length);
assert.equal(focus.text, Array.from(inputText).slice(focus.start, focus.end).join(''));
assert.ok(focus.text.includes('活動地點'));
assert.ok(!focus.text.includes('預計招募'));
const response = parseFocusedMarketText(request, focus);
assert.ok(response.ok);
assert.equal(response.draft.events.length, 1);
assert.equal(response.draft.events[0].label, fixture.expected[0].name);
assert.deepEqual(response.draft.events[0].candidates.find(c => c.field === 'dates')?.value, { kind: 'selected_dates', dates: fixture.expected[0].dates });
assert.equal(validateParsedMarketDraft(inputText, fixture.referenceDate, response.draft).valid, true);
assert.equal(response.draft.events[0].candidates.some(c => ['boothCost','deposit','tableRental','chairRental','umbrellaRental','commissionRate','checkInTime'].includes(c.field) && c.applyPolicy === 'eligible'), false);
assert.equal(findLongMarketFocus(inputText + '\n▰▱ 活動日期 ▱▰'), null);
assert.equal(findLongMarketFocus('市'.repeat(60_001)), null);
assert.equal(findLongMarketFocus('市'.repeat(20_001)), null);
assert.equal(findLongMarketFocus(fixture.inputText), null);
assert.equal(parseFocusedMarketText({ ...request, inputText: '🎪' + inputText }, focus).ok, false);
console.log('market text import V2 explicit long-document focus and original evidence offsets passed');


// Full Google Forms receipt shape, de-identified and synthetically padded.
// No real email, private links, names or personal answers are stored.
const receiptText=[
  '# 感謝你填寫這份表單：示範報名表單',
  '以下是我們收到的回覆。',
  '# 2027示範小夜市｜春節場次｜手作品牌｜報名表單',
  '▩ 春節場次：2027.02.6（六／初一）-02.10（三／初五）活動共計5天\\',
  '▩ 活動時間：14:00-22:00 / 活動最後一日-20:00止\\',
  '▩ 活動地點：示範藝文園區 A區紅磚道 / B區廊道\\',
  '▩ 情人節場次：2027.02.13（六）-02.14（日）活動共計2天\\',
  '▩ 活動時間：14:00-22:00 / 活動最後一日-20:00止\\',
  '▩ 活動地點：示範藝文園區 B區廊道\\',
  '**【**A區**】**\\_ ➊手作攤位｜無供電\\',
  '▩ 活動參與費用：800元／日，保證金：1,000元\\',
  '**【**B區**】**\\_ ➊手作攤位｜無供電\\',
  '▩ 活動參與費用：1,200元／日，保證金：1,000元\\',
  ('其他規範，活動取消退費說明。'.repeat(60)+'\n').repeat(30),
  '## 欲報名攤位類型 \\*',
  '|   |   | A區_ ➊手作攤位｜無供電 |',
  '|   |   | B區_ ➊手作攤位｜無供電 |',
  '## A區_ ➊手作攤位｜無供電',
  '報名費用：800元／日，保證金：1,000元',
  '## 報名日期 \\*',
  '| ✓ |   | 5天全程參與活動。 |',
  '|   |   | 有意願參與（情人節場次）活動 |',
  '## 額外設備租借',
  '## 〄 設備租借費用： \\*',
  '遮陽傘450元/單支/白色',
  '長桌200元/單張/約寬60cm',
  '折疊椅50元/單張/黑色',
  '(皆為每場次租借之價格，與報名費一同繳交)',
  '| | | 0 | 1 | 2 |',
  '| 遮陽傘 | | | | |',
  '| 長桌 | | | | |',
  '| 折疊椅 | | | | |',
  '## 參與品牌基本資訊'
].join('\n');
assert.ok(Array.from(receiptText).length>20_000);
const checkReceipt=(inputText:string)=>{
  const parsed=parseMarketText({inputText,referenceDate:'2026-12-01',locale:'zh-TW'});
  if(!parsed.ok)assert.fail(parsed.error.code);
  assert.equal(validateParsedMarketDraft(inputText,'2026-12-01',parsed.draft).valid,true);
  assert.equal(parsed.draft.events.length,1);
  return parsed.draft.events[0];
};
const receiptEvent=checkReceipt(receiptText);
assert.equal(receiptEvent.label,'2027示範小夜市｜春節場次');
assert.equal(receiptEvent.candidates.find(c=>c.field==='location')?.value,'示範藝文園區');
assert.equal(receiptEvent.candidates.find(c=>c.field==='operatingStartTime')?.applyPolicy,'eligible');
assert.equal(receiptEvent.candidates.find(c=>c.field==='operatingEndTime')?.applyPolicy,'never');
assert.deepEqual(receiptEvent.candidates.find(c=>c.field==='dates')?.value,{kind:'selected_dates',dates:['2027-02-06','2027-02-07','2027-02-08','2027-02-09','2027-02-10']});
assert.deepEqual(receiptEvent.candidates.filter(c=>c.field==='boothCost').map(c=>(c.value as {amount:number}).amount),[800,1200]);
for(const field of ['boothCost','deposit','tableRental','chairRental','umbrellaRental'] as const){
  assert.ok(receiptEvent.candidates.some(c=>c.field===field));
  assert.ok(receiptEvent.candidates.filter(c=>c.field===field).every(c=>c.applyPolicy==='never'));
}
assert.equal(checkReceipt(receiptText.replace('| ✓ |','|   |')).candidates.find(c=>c.field==='dates')?.applyPolicy,'never');
assert.equal(checkReceipt(receiptText.replace('|   |   | A區_','| ✓ |   | A區_')).candidates.find(c=>c.field==='location')?.value,'示範藝文園區 A區紅磚道');
assert.equal(parseMarketText({inputText:receiptText+'\n您已取消報名',referenceDate:'2026-12-01',locale:'zh-TW'}).ok,false);
console.log('full named-session Google Forms receipt regression passed');

const receiptPatch=buildMarketTextImportPatch(receiptEvent,receiptEvent.candidates.map(c=>({candidateId:c.id})));
assert.equal(receiptPatch.formData.name,'2027示範小夜市｜春節場次');
assert.equal(receiptPatch.formData.location,'示範藝文園區');
assert.equal(receiptPatch.formData.operatingStartTime,'14:00');
for(const f of ['operatingEndTime','boothCost','deposit','tableRental','chairRental','umbrellaRental'] as const)assert.equal(receiptPatch.formData[f],undefined);
const receiptDefault=previewImportSelection(receiptEvent,defaultSelections(receiptEvent,{}),{});
assert.deepEqual(receiptDefault.blockedIds,[]);
assert.deepEqual(receiptDefault.patch.formData,receiptPatch.formData);
assert.equal(checkReceipt(receiptText.replace('**【**A區**】**','**【**&#x41;區**】**')).candidates.filter(c=>c.field==='boothCost').length,2);
assert.equal(parseMarketText({inputText:receiptText+'\n以下是我們收到的回覆。',referenceDate:'2026-12-01',locale:'zh-TW'}).ok,false);
