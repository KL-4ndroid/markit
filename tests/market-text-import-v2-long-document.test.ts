import assert from 'node:assert/strict';
import { findLongMarketFocus, parseFocusedMarketText } from '../lib/market-text-import/long-document';
import { parseMarketText } from '../lib/market-text-import/parser';
import { validateParsedMarketDraft } from '../lib/market-text-import/validation';
import { buildMarketTextImportPatch } from '../lib/market-text-import/merge';
import { defaultSelections, previewImportSelection } from '../lib/market-text-import/registration-review-view';
import { buildReceiptReview, calculateReceiptEstimate, buildConfirmedReceiptPatch } from '../lib/market-text-import/smart-receipt-review';
import { extractClipboardStructure, readMarketPaste } from '../lib/platform/market-paste';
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


// P0: branch evidence is a suggestion, not an answer, and 0 is not missing.
const smart=buildReceiptReview(receiptText,null);
assert.ok(smart);
assert.deepEqual(smart.zoneHint,{id:'A區',source:'structure'});
assert.deepEqual(smart.equipment.map(e=>e.hint),[undefined,undefined,undefined]);
assert.equal(calculateReceiptEstimate(smart,{zone:'A區',quantities:{}})?.total,null);
const answers={zone:'A區',quantities:{umbrellaRental:0,tableRental:1,chairRental:2}};
const estimate=calculateReceiptEstimate(smart,answers);
assert.equal(estimate?.booth,4000);
assert.equal(estimate?.equipmentTotal,300);
assert.equal(estimate?.total,5300);
assert.equal(calculateReceiptEstimate(smart,{...answers,zone:'B區'})?.total,7300);
assert.equal(calculateReceiptEstimate(smart,{...answers,quantities:{...answers.quantities,chairRental:9}})?.total,null);
assert.equal(buildConfirmedReceiptPatch(smart,answers,receiptPatch,{},false),null);
assert.equal(buildConfirmedReceiptPatch(smart,answers,{...receiptPatch,formData:{...receiptPatch.formData,dates:['2027-02-06']}},{},true),null);
const confirmed=buildConfirmedReceiptPatch(smart,answers,receiptPatch,{},true);
assert.ok(confirmed);
assert.equal(confirmed.patch.formData.boothCost,4000);
assert.equal(confirmed.patch.formData.deposit,1000);
assert.equal(confirmed.patch.formData.tableRental,200);
assert.equal(confirmed.patch.formData.chairRental,100);
assert.equal(confirmed.patch.formData.umbrellaRental,undefined);
assert.equal(confirmed.patch.equipmentFree.umbrellaFree,undefined);
assert.equal(confirmed.patch.equipmentConditions?.tableFree,'rental');
assert.equal(confirmed.patch.formData.location,'示範藝文園區 A區紅磚道');
assert.equal(receiptPatch.formData.boothCost,undefined);
const preserved=buildConfirmedReceiptPatch(smart,answers,receiptPatch,{tableRental:99,chairFree:true,boothCost:77},true);
assert.ok(preserved);
assert.deepEqual(preserved.preserved,['boothCost','tableRental','chairRental']);
assert.equal(preserved.patch.formData.tableRental,undefined);
assert.equal(preserved.patch.formData.chairRental,undefined);
assert.equal(preserved.patch.formData.boothCost,undefined);
const plainGrid=buildReceiptReview(receiptText.replace('| 長桌 | | | | |','| 長桌 | | | ✓ | |'),null);
assert.equal(plainGrid?.equipment.find(e=>e.field==='tableRental')?.hint?.value,1);
const twoBranches=receiptText.replace('## 報名日期','## B區_ ➊手作攤位｜無供電\n報名費用：1,200元／日，保證金：1,000元\n## 報名日期');
assert.equal(buildReceiptReview(twoBranches,null)?.zoneHint,undefined);

const html='<html><body><h1>2027示範小夜市｜春節場次</h1><p>春節場次：2027.02.6（六／初一）-02.10（三／初五）活動共計5天</p><table><tr><td><input type="radio" checked></td><td>A區_ ➊手作攤位｜無供電</td></tr><tr><td><input type="radio"></td><td>B區_ ➊手作攤位｜無供電</td></tr></table><table><tr><th></th><th>0</th><th>1</th><th>2</th></tr><tr><td>遮陽傘</td><td><span role="radio" aria-checked="true"></span></td><td></td><td></td></tr><tr><td>長桌</td><td></td><td><img alt="已勾選" src="https://example.invalid/never-load"></td><td></td></tr><tr><td>折疊椅</td><td></td><td></td><td><input type="radio" checked></td></tr></table><script>malicious()</script></body></html>';
const structure=extractClipboardStructure(html);
assert.ok(structure);
assert.equal(structure.visibleText.includes('malicious'),false);
assert.equal(JSON.stringify(structure).includes('never-load'),false);
const rich=buildReceiptReview(receiptText,structure);
assert.equal(rich?.zoneHint?.source,'clipboard');
assert.deepEqual(rich?.equipment.map(e=>e.hint?.value),[0,1,2]);
const wrongIdentity=buildReceiptReview(receiptText,extractClipboardStructure(html.replace('2027示範小夜市','其他活動')));
assert.equal(wrongIdentity?.equipment.every(e=>e.hint===undefined),true);
assert.equal(extractClipboardStructure('<table><tr><td>broken'),null);
assert.equal(extractClipboardStructure('x'.repeat(250001)),null);
assert.equal(readMarketPaste({getData:type=>type==='text/plain'?'純文字':'<broken>'}).text,'純文字');
console.log('market text import V2.2 P0 clipboard, branch, touch-confirmation estimate and safe explicit patch passed');

const unmarkedDates=buildReceiptReview(receiptText.replace('| ✓ |','|   |'),null);
assert.ok(unmarkedDates?.requiresDateConfirmation);
assert.equal(calculateReceiptEstimate(unmarkedDates,answers),null);
const noDatePatch={...receiptPatch,formData:{...receiptPatch.formData,dates:undefined}};
assert.equal(buildConfirmedReceiptPatch(unmarkedDates,answers,noDatePatch,{},true),null);
assert.deepEqual(buildConfirmedReceiptPatch(unmarkedDates,{...answers,confirmDates:true},noDatePatch,{},true)?.patch.formData.dates,smart.dates);
assert.equal(buildConfirmedReceiptPatch(unmarkedDates,{...answers,confirmDates:true},noDatePatch,{dates:['2027-02-06']},true),null);
const htmlOnlyGrid=receiptText.replace('| | | 0 | 1 | 2 |','');
assert.equal(buildReceiptReview(htmlOnlyGrid,null),null);
assert.deepEqual(buildReceiptReview(htmlOnlyGrid,structure)?.equipment.map(e=>e.options),[[0,1,2],[0,1,2],[0,1,2]]);

assert.equal(buildConfirmedReceiptPatch(smart,{...answers,zone:'B區'},{...receiptPatch,formData:{...receiptPatch.formData,location:'示範藝文園區 A區紅磚道'}},{},true)?.patch.formData.location,'示範藝文園區 B區廊道');
assert.equal(buildConfirmedReceiptPatch(smart,{...answers,zone:'B區'},{...receiptPatch,formData:{...receiptPatch.formData,location:undefined}},{location:'示範藝文園區 A區紅磚道'},true),null);
