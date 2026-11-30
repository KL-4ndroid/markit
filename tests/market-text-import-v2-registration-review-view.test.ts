import assert from 'node:assert/strict';
import { groupImportCandidates, previewImportSelection, buildRegistrationPreview, defaultSelections, DIRECT_SELECTION } from '../lib/market-text-import/registration-review-view';
import { readRegistrationSelections } from '../lib/market-text-import/selected-registration';
import { linkRegistrationFees } from '../lib/market-text-import/linked-registration-fees';
import type { ParsedMarketEvent } from '../lib/market-text-import/types';

const dates=['2026-12-05','2026-12-06'];
const event:ParsedMarketEvent={id:'e',label:'測試市集',candidateIds:['d','r','f','n'],candidates:[
 {id:'d',field:'dates',status:'exact',applyPolicy:'eligible',reasonCode:'explicit_event_dates',evidenceIds:[],value:{kind:'selected_dates',dates}},
 {id:'r',field:'tableRental',status:'exact',applyPolicy:'eligible',reasonCode:'selected_registration_fee',evidenceIds:[],value:{amount:200,currency:'TWD',currencyStatus:'exact',role:'equipment_total',unit:'per_event',coversDates:dates}},
 {id:'f',field:'tableFree',status:'exact',applyPolicy:'eligible',reasonCode:'included_equipment',evidenceIds:[],value:{type:'table',provision:'included_free'}},
 {id:'n',field:'notes',status:'unsupported',applyPolicy:'never',reasonCode:'test',evidenceIds:[],value:'待確認'},
]};
const groups=groupImportCandidates(event);
assert.deepEqual(groups.basic.map(c=>c.id),['d']);
assert.deepEqual(groups.fees.map(c=>c.id),['r','f']);
assert.deepEqual(groups.review.map(c=>c.id),['n']);
const mismatch=previewImportSelection(event,{r:DIRECT_SELECTION},{dates:[dates[0]]});
assert.equal(mismatch.appliedCount,0);
assert.deepEqual(mismatch.blockedIds,['r']);
const match=previewImportSelection(event,{r:DIRECT_SELECTION},{dates});
assert.equal(match.patch.formData.tableRental,200);
assert.equal(match.appliedCount,1);
assert.deepEqual(match.blockedIds,[]);
const conflict=previewImportSelection(event,{d:DIRECT_SELECTION,r:DIRECT_SELECTION,f:DIRECT_SELECTION},{});
assert.deepEqual(conflict.blockedIds,['r','f']);
assert.equal(conflict.appliedCount,1);
assert.deepEqual(previewImportSelection(event,{n:DIRECT_SELECTION},{}).blockedIds,['n']);
const raw='您已錄取本次活動。\n報名內容\n☑ 租借桌子1張\n☐ 租借椅子\n攤型：一般傘攤\n用電：主辦免費提供\n訂單明細\n桌子租借費：NT$ 200\n應繳總額：NT$ 200';
const review=buildRegistrationPreview(readRegistrationSelections(raw),linkRegistrationFees(raw,2),event);
assert.equal(review.status,'已確認錄取');
assert.equal(review.totalStatus,'matched');
assert.equal(review.declaredTotal,200);
assert.equal(review.rows.find(r=>r.item==='stall_type')?.answer,'一般傘攤');
assert.equal(review.rows.find(r=>r.item==='chair')?.disposition,'保留原設定');
assert.equal(review.rows.find(r=>r.item==='power')?.disposition,'僅供確認，尚無完整匯入欄位');
assert.equal(review.fees[0].disposition,'可於下方選擇帶入');
const withheld=buildRegistrationPreview(readRegistrationSelections(raw),linkRegistrationFees(raw,2),{...event,candidates:[]});
assert.equal(withheld.fees[0].disposition,'待確認／不自動帶入');
assert.equal(JSON.stringify(review).includes('evidence'),false);
assert.equal(JSON.stringify(review).includes('租借桌子1張'),false);
console.log('market text import V2 registration review presentation passed');

// Invalid preselected fee combinations cannot prevent importing safe basic fields.
const simple={...event,candidates:event.candidates.filter(c=>c.id!=='f')};
assert.deepEqual(defaultSelections(simple,{dates:[dates[0]]}),{});
assert.deepEqual(defaultSelections(simple,{}),{d:DIRECT_SELECTION,r:DIRECT_SELECTION});
assert.deepEqual(defaultSelections(simple,{dates,tableFree:'需自備'}),{});
assert.deepEqual(defaultSelections(event,{}),{d:DIRECT_SELECTION});
assert.deepEqual(defaultSelections(simple,{dates}),{r:DIRECT_SELECTION});
assert.equal(previewImportSelection(event,defaultSelections(event,{}),{}).blockedIds.length,0);
