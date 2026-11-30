import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { splitSourceLines } from '../lib/market-text-import/document-grammar';
import { findEventSegments } from '../lib/market-text-import/event-segmentation';
import { parseMarketText } from '../lib/market-text-import/parser';
import { findLongMarketFocus } from '../lib/market-text-import/long-document';
import { validateParsedMarketDraft } from '../lib/market-text-import/validation';

const ref='2026-09-16';
const header='秋日森林市集\n活動日期：2026/10/03～2026/10/04\n市集時間：14:00-19:00\n地點：嘉義公園\n';
const noise='請遵守現場清潔及動線規範。\n';
const bounded=(count:number)=>header+Array.from({length:count-Array.from(header).length},(_,index)=>Array.from(noise)[index%Array.from(noise).length]).join('');
const request=(inputText:string)=>({inputText,referenceDate:ref,locale:'zh-TW' as const});
const run=(label:string,fn:()=>void,limit:number)=>{
  const started=performance.now();fn();const elapsed=performance.now()-started;
  console.log('market text import V2 stress '+label+': '+elapsed.toFixed(1)+' ms');
  assert.ok(elapsed<limit,label+' exceeded coarse CI budget '+limit+' ms');
};
run('20k normal document',()=>{
  const text=bounded(20000);
  const first=parseMarketText(request(text));
  assert.ok(first.ok);
  if(!first.ok) return;
  assert.equal(validateParsedMarketDraft(text,ref,first.draft).valid,true);
  assert.equal(first.draft.events.length,1);
  assert.deepEqual(first.draft.events[0].candidates.find(c=>c.field==='operatingStartTime')?.value,{kind:'single',start:'14:00'});
  assert.deepEqual(parseMarketText(request(text)),first);
},8000);
assert.deepEqual(parseMarketText(request(bounded(20001))),{ok:false,error:{code:'input_too_long'}});
run('many event headings',()=>{
  const text=Array.from({length:400},(_,index)=>'活動'+(index+1)+'｜示範市集\n日期：10/03\n地點：示範公園').join('\n');
  const lines=splitSourceLines(text);
  const segments=findEventSegments(lines);
  assert.equal(segments.length,400);
  for(let index=0;index<segments.length;index++){
    assert.equal(segments[index][0],lines[index*3]);
    assert.equal(segments[index].length,3);
  }
},3000);
const focusCore=['▰ 跨年企劃《示範派對》 ▰','▰ 活動日期 ▰','12/31(四)-01/03(日)','▰ 活動時間 ▰','12/31(四) 17:00-24:30 報到時間 16:00-16:30','01/01(五)-01/03(日) 14:00-21:00 報到時間 13:00-13:30','▰ 活動地點 ▰','示範公園','▰ 注意事項 ▰'].join('\n');
run('60k ambiguous document rejection',()=>{
  const text=focusCore+'\n'+noise.repeat(3500)+focusCore;
  assert.ok(Array.from(text).length>20000);
  assert.equal(findLongMarketFocus(text),null);
},5000);
// Unique focus format is covered by the existing long-document regression.
// Here the upper-size rejection remains independent of content.
assert.equal(findLongMarketFocus('市'.repeat(60001)),null);
console.log('market text import V2 bounded stress probes passed');
