import assert from 'node:assert/strict';
import { splitSourceLines } from '../lib/market-text-import/document-grammar';
import { parseMarketText } from '../lib/market-text-import/parser';
import { validateParsedMarketDraft } from '../lib/market-text-import/validation';
import { defaultSelections, previewImportSelection } from '../lib/market-text-import/registration-review-view';
import { readLabelledDateRange, readLabelledFactSheet } from '../lib/market-text-import/labelled-fact-sheet';

const referenceDate='2026-12-06';
const name='2027 正月吉市・新春日和';
const location='台南・水交社文化園區';
// User-reported structure; the payment URL is replaced with a synthetic URL.
const rows=['活動名稱：'+name,'活動日期：2027.02.07－02.10（日、一、二、三）','活動時間：11:00－17:00','活動地點：'+location,'繳費連結：https://example.invalid/pay','繳費截止日期：2026 年 12 月 20 日（日）23:59 止'];
const heading='一、活動基本資訊及繳費連結';
const dates=['2027-02-07','2027-02-08','2027-02-09','2027-02-10'];
function inspect(inputText:string){
  const response=parseMarketText({inputText,referenceDate,locale:'zh-TW'});
  if(!response.ok)assert.fail(response.error.code);
  assert.equal(validateParsedMarketDraft(inputText,referenceDate,response.draft).valid,true);
  assert.equal(response.draft.disposition,'single_candidate');
  const event=response.draft.events[0];
  const selections=defaultSelections(event,{});
  const preview=previewImportSelection(event,selections,{});
  assert.deepEqual(preview.blockedIds,[]);
  return {draft:response.draft,event,patch:preview.patch.formData};
}
for(const bullet of ['・','• ','● ','◆ ','※ ','- ','* ','1. ','']){
  const result=inspect([heading,'',...rows.map(row=>bullet+row)].join('\r\n'));
  assert.equal(result.draft.readiness,'reviewable_core',bullet);
  assert.deepEqual(result.patch,{name,location,dates,operatingStartTime:'11:00',operatingEndTime:'17:00'},bullet);
  const review=result.event.candidates.filter(candidate=>candidate.reasonCode==='administrative_information_review_only');
  assert.equal(review.length,2);
  assert.ok(review.every(candidate=>candidate.applyPolicy==='never'));
  assert.ok(review.some(candidate=>String(candidate.value).includes('2026 年 12 月 20 日')));
}
for(const date of ['2027/2/7～2/10','2027年2月7日至10日','2027-02-07 至 2027-02-10','2027.02.07－02.10（日、一、二、三）']){
  assert.deepEqual(readLabelledDateRange(date),dates,date);
  const result=inspect(['◆ 地點：'+location,'◆ 營業時間：11：00～17：00','◆ 市集名稱：'+name,'◆ 日期：'+date].join('\n'));
  assert.deepEqual(result.patch,{name,location,dates,operatingStartTime:'11:00',operatingEndTime:'17:00'});
}
assert.deepEqual(readLabelledDateRange('2026/12/31-1/3'),['2026-12-31','2027-01-01','2027-01-02','2027-01-03']);
for(const bad of ['2027.02.07－02.10（一、二、三、四）','2027.02.07－02.10（日、二、二、三）','2027/02/30-03/02','2027/02/10-02/07']){
  assert.equal(readLabelledDateRange(bad),null);
  const r=inspect([heading,...rows.map(row=>row.startsWith('活動日期')?'活動日期：'+bad:row)].join('\n'));
  assert.equal(r.patch.dates,undefined);
  assert.equal(r.patch.name,name);
  assert.ok(r.draft.warnings.some(warning=>warning.code==='core_conflict'&&warning.field==='dates'));
}
const conflicting=inspect([heading,...rows,'活動日期：2027/2/8-2/10'].join('\n'));
assert.equal(conflicting.patch.dates,undefined);
const badHours=inspect([heading,...rows,'營業時間：12:00-17:00'].join('\n'));
assert.equal(badHours.patch.operatingStartTime,undefined);
assert.equal(badHours.patch.operatingEndTime,undefined);
const existing=inspect([heading,...rows].join('\n')).event;
const current={name:'保留原市集',location:'保留原地點',dates:['2027-01-01'],operatingStartTime:'09:00',operatingEndTime:'10:00',notes:'原始備註'};
assert.deepEqual(previewImportSelection(existing,defaultSelections(existing,current),current).patch.formData,{});
console.log('market text import V2.3 P0 labelled fact sheet, date/clock conflicts, evidence, payment review and form patch passed');

// Unselected option glyphs are not decoration in the new fact-sheet path.
for(const marker of ['□','☐','○'])assert.equal(readLabelledFactSheet(splitSourceLines([heading,...rows.map(row=>marker+row)].join('\n'))),null);

// Browser clipboard variants: formatting marks, CR-only and Unicode line
// separators, Markdown labels and the payment service URL shape (dummy path).
for(const separator of ['\n','\r','\u2028','\u2029']){
  const formatted=[heading,'\u200B',...rows.map(row=>'\u200B・\u2060'+row.replace(/^([^：]+)：/u,'**$1：** ').replace('https://example.invalid/pay','https://a.ecpay.tw/EXAMPLE'))].join(separator);
  const result=inspect(formatted);
  assert.equal(result.draft.readiness,'reviewable_core');
  assert.deepEqual(result.patch,{name,location,dates,operatingStartTime:'11:00',operatingEndTime:'17:00'});
}

// Paired full-width braces are present in the new field report. The same
// core patch must result regardless of deadline count, placement or syntax.
const expected={name,location,dates,operatingStartTime:'11:00',operatingEndTime:'17:00'};
const core=rows.slice(0,4);
const admin=['繳費連結：https://a.ecpay.tw/EXAMPLE','繳費截止日期：2026 年 12 月 20 日（日）23:59 止','報名截止日期：2026/12/15','匯款截止時間：2026-12-22 23:59','錄取公告日期：2026/12/18'];
for(const wrapper of [['｛','｝'],['{','}'],['','']]){
  for(const order of [core,[...core,...admin],[...admin,...core],[...core.slice(0,2),...admin,...core.slice(2)]]){
    const input=[wrapper[0],heading,'',...order.map(row=>'・'+row),'',wrapper[1]].join('\n');
    const result=inspect(input);
    assert.equal(result.draft.readiness,'reviewable_core');
    assert.deepEqual(result.patch,expected);
    const dateCandidate=result.event.candidates.find(c=>c.field==='dates');
    assert.ok(dateCandidate?.evidenceIds.every(id=>result.draft.evidence.find(e=>e.id===id)?.text.includes('活動日期')));
    if(order.includes(admin[1])){
      assert.ok(result.draft.ignoreSpans.some(span=>span.reasonCode==='administrative_date'&&result.draft.evidence.find(e=>e.id===span.evidenceId)?.text.includes('繳費截止日期')));
    }
  }
}
// Force the generic parser route with a non-field paragraph: deadline must
// not turn the generic section or a labelled row into a second event.
const fallback=inspect([heading,'請記得準時完成繳費。',...core.map(row=>'・'+row),...admin.map(row=>'・'+row)].join('\n'));
assert.deepEqual(fallback.patch,expected);
console.log('V2.3.2 date-role invariance: wrapped fact sheets, admin date positions, original evidence and generic fallback passed');
