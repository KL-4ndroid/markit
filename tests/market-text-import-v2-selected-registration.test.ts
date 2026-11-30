import assert from 'node:assert/strict';
import { readRegistrationSelections } from '../lib/market-text-import/selected-registration';

const inspect=(text:string)=>readRegistrationSelections(text);
const core='您已錄取本次活動。\n報名內容\n';
const result=inspect(core+'☑ 租借桌子\n☐ 租借椅子\n是否需要陽傘：否\n桌布：自備\n是否租借帳篷：是\n用電：主辦免費提供\n攤型：一般傘攤\n便當：是');
assert.equal(result.status,'confirmed');
assert.deepEqual(result.selections.map(s=>[s.item,s.state]),[
 ['table','selected'],['chair','not_selected'],['umbrella','not_selected'],['tablecloth','self_provided'],
 ['tent','selected'],['power','included_free'],['stall_type','selected'],['other','selected']
]);
for(const row of result.selections){
 const text=core+'☑ 租借桌子\n☐ 租借椅子\n是否需要陽傘：否\n桌布：自備\n是否租借帳篷：是\n用電：主辦免費提供\n攤型：一般傘攤\n便當：是';
 for(const line of row.evidence)assert.equal(Array.from(text).slice(line.start,line.end).join(''),line.text);
}
assert.deepEqual(inspect(core+'- [x] 租借桌子\n- [ ] 租借椅子').selections.map(s=>s.state),['selected','not_selected']);
assert.deepEqual(inspect(core+'| 是否租借桌子 | 是 |\n| 是否租借椅子 | 否 |').selections.map(s=>s.state),['selected','not_selected']);
assert.deepEqual(inspect(core+'是否租借桌子：\n是否租借椅子：待確認').selections.map(s=>s.state),['unknown','unknown']);
assert.deepEqual(inspect(core+'已選桌子一張\n自行準備椅子\n主辦免費提供陽傘').selections.map(s=>s.state),['selected','self_provided','included_free']);
assert.deepEqual(inspect(core+'☑ 租借桌子\n☐ 租借桌子').conflicts,['table']);
assert.deepEqual(inspect(core+'主辦免費提供桌子\n已加租桌子一張').conflicts,['table']);
assert.equal(inspect(core+'☑ 租借桌子\n原表選取標記遺失').selections[0].state,'unknown');
assert.equal(inspect('已收到您的報名資訊\n報名內容\n☑ 租借桌子').status,'submitted');
assert.equal(inspect('您已錄取本次活動。\n尚待審核\n報名內容\n☑ 租借桌子').status,'pending');
assert.equal(inspect('候補尚未轉正\n報名內容\n☑ 租借桌子').status,'pending');
assert.deepEqual(inspect('市集招募\n☑ 租借桌子\n桌子可租200元').selections,[]);
assert.deepEqual(inspect(core+'桌子可租200元\n椅子每張50元\n陽傘可加購').selections,[]);
assert.deepEqual(inspect(core+'☑ 不租借桌子\n☑ 租借椅子').selections.map(s=>s.state),['not_selected','selected']);
assert.deepEqual(inspect(core+'☑ 租借桌子\n聯絡資訊\n椅子：是').selections.map(s=>s.item),['table']);
assert.deepEqual(inspect(core+'☑ 租借桌子\n-----以下為原信-----\n☑ 租借椅子').selections.map(s=>s.item),['table']);
assert.deepEqual(inspect(core+'是否租借桌子：是\n公開價目表\n椅子：是').selections.map(s=>s.item),['table']);
assert.equal(inspect('報名內容\n是否租借桌子：是').status,'unknown');
assert.equal(inspect(core+'攤型：其他未確認選項').selections[0].state,'unknown');
console.log('market text import V2 selected registration grammar passed');

assert.equal(inspect(core+'☑ 自備桌子').selections[0].state,'self_provided');
assert.equal(inspect(core+'☐ 自備桌子').selections[0].state,'unknown');
assert.equal(inspect(core+'☑ 主辦免費提供桌子').selections[0].state,'included_free');
assert.equal(inspect(core+'攤型：一般傘攤').selections[0].answer,'一般傘攤');
assert.equal(inspect(core+'☑ 攤型：小攤').selections[0].answer,'小攤');
assert.deepEqual(inspect(core+'攤型：小攤\n攤型：大攤').conflicts,['stall_type']);
