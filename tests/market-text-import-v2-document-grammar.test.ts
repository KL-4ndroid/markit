import assert from 'node:assert/strict';
import { classifyDocument } from '../lib/market-text-import/document-classifier';
import { splitSourceLines, structuredText, phase3Rows } from '../lib/market-text-import/document-grammar';
import { findEventSegments } from '../lib/market-text-import/event-segmentation';

const raw = '🎪星光市集\r\n｜日期：２０２６／１０／０３\r\n地點：示範公園\n';
const lines=splitSourceLines(raw);
assert.equal(lines.length,4);
for (const line of lines) assert.equal(Array.from(raw).slice(line.start,line.end).join(''),line.text);
assert.equal(structuredText(lines[1]),'|日期:2026/10/03');
assert.equal(phase3Rows({lines})[1].value,'日期:2026/10/03');
const classify=(text:string)=>classifyDocument(text,{lines:splitSourceLines(text)});
assert.equal(classify('自動回覆：秋日市集\n已收到您的來信，將儘速回覆。'),'unconfirmed_acknowledgement');
assert.equal(classify('【活動取消通知】秋日市集\n確定取消本次活動。'),'closed_or_unselected');
assert.equal(classify('【延期公告】秋日市集\n活動確定延期。\n新日期尚未確認。'),'closed_or_unselected');
assert.equal(classify('【已收到款項通知】秋日市集\n已收到您的款項。'),'administrative_only');
assert.equal(classify('秋日森林市集\n活動日期：2026/10/03\n地點：示範公園\n若遇天災可能取消活動。'),'candidate_document');
assert.equal(classify('【活動取消通知】秋日市集\n確定取消本次活動。\n取消通知作廢，恢復舉辦。'),'candidate_document');
assert.equal(classify('【延期公告】秋日市集\n活動確定延期。\n新日期：2026/11/07'),'candidate_document');
const two=splitSourceLines('星光市集\n日期：10/03\n地點：示範公園\n秋日市集\n日期：10/04\n地點：示範廣場');
const segments=findEventSegments(two);
assert.equal(segments.length,2);
assert.equal(segments[0][0],two[0]);
assert.equal(segments[1][0],two[3]);
console.log('market text import V2 document classification and segmentation passed');

assert.equal(classify('手作主辦自動回覆信件 Re: 報名 4/6.7 春日市集\n這是主辦的自動回覆信件，我們已收到您的來信。'),'unconfirmed_acknowledgement');
assert.equal(classify('春日市集 - 場次取消聲明\n確定取消。\n日後可享攤位費9折優惠。'),'closed_or_unselected');
assert.equal(classify('【3/4-3/7 // 活動取消公告】\n本次活動取消。\n另有4/6-4/7招募資訊。'),'closed_or_unselected');

assert.equal(classify('秋日市集｜行前說明會及食品安全課程通知信\n市集營業日期另依錄取信。\n日期：2025/09/24'),'administrative_only');
assert.equal(classify('秋日市集行前通知\n活動日期：2025/10/03\n活動地點：示範公園\n現場有食品安全課程。'),'candidate_document');
assert.equal(classify('[重要信件][詐騙手法提醒] 示範市集\n假招募宣稱11/15活動，請勿付款。'),'administrative_only');
assert.equal(classify('秋日市集行前通知\n活動日期：2025/10/03\n請留意詐騙手法提醒。'),'candidate_document');
assert.equal(classify('星球市集 匯款確認表單\n本表單僅供核對款項。'),'administrative_only');

const deadlineRows=['一、活動基本資訊及繳費連結','・活動名稱：2027 正月吉市・新春日和','・活動日期：2027.02.07－02.10（日、一、二、三）','・活動時間：11:00－17:00','・活動地點：台南・水交社文化園區','・繳費連結：https://example.invalid/pay','・繳費截止日期：2026 年 12 月 20 日（日）23:59 止'];
assert.equal(findEventSegments(splitSourceLines(deadlineRows.join('\n'))).length,1);
const separate=splitSourceLines('星光市集\n日期：10/03\n地點：示範公園\n・繳費截止日期：2026/09/20\n秋日市集\n日期：10/04\n地點：示範廣場\n・繳費截止日期：2026/09/21');
const separateSegments=findEventSegments(separate);
assert.equal(separateSegments.length,2);
assert.equal(separateSegments[0][0].text,'星光市集');
assert.equal(separateSegments[1][0].text,'秋日市集');

// Historical Gold MTI-REP-0002-P02: the first admission already has its own
// identity and date in its heading. Its following payment reminder must not
// be necessary for detecting two independent events.
const admissionHeading='本封信件通知您錄取 開嘉｜11.14–11.15｜芫荽趴踢';
for(const reminder of ['', '繳費期限：2026/07/18 23:59 前完成繳費。']){
  const mixed=splitSourceLines([admissionHeading,'',reminder,'確認附件內的租借設備、總金額是否有誤。','','開嘉｜雞啤節','日期｜10.17–10.18','時間｜14:00－19:00','地點｜嘉義公園'].join('\n'));
  const pieces=findEventSegments(mixed);
  assert.equal(pieces.length,2);
  assert.equal(pieces[0][0].text,admissionHeading);
  assert.equal(pieces[1][0].text,'開嘉｜雞啤節');
}
