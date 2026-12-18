import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { parseMarketText } from '../lib/market-text-import/parser';
import { buildEquipmentImportReview, selectEquipmentImportRows } from '../lib/market-text-import/equipment-draft-bridge';
import { evaluateEquipmentDraft } from '../lib/markets/market-equipment-draft';
import { MarketEquipmentDraftLab } from '../components/markets/MarketEquipmentDraftLab';
import { MarketEquipmentImportReview } from '../components/markets/MarketEquipmentImportReview';

const referenceDate='2026-11-30';
const head='市集名稱：冬日手作市集\n您已錄取本次活動。\n活動日期：2026/12/05-2026/12/06\n活動地點：台南示範公園\n報名內容\n☑ 租借桌子1張\n☑ 租借椅子2張\n☐ 租借陽傘\n訂單明細\n';
const ledger='攤位費：NT$ 800/日 × 2天\n桌子租借費：NT$ 200/張/場 × 1張\n椅子租借費：NT$ 50/張/日 × 2張 × 2天\n保證金：NT$ 500\n應繳總額：NT$ 2500';
function inspect(inputText:string){
  const result=parseMarketText({inputText,referenceDate,locale:'zh-TW'});
  if(!result.ok)assert.fail(result.error.code);
  return buildEquipmentImportReview(inputText,referenceDate,result.draft);
}
const review=inspect(head+ledger);
assert.equal(review.blocked,false);
assert.deepEqual(review.dates,['2026-12-05','2026-12-06']);
assert.deepEqual(review.rows.map(r=>[r.category,r.amountText]),[['table','200'],['chair','200']]);
assert.equal(review.omittedCount,1);
assert.deepEqual(selectEquipmentImportRows(review,[]),[]);
assert.deepEqual(selectEquipmentImportRows(review,['import-table','import-table']),[]);
assert.deepEqual(selectEquipmentImportRows(review,['bogus']),[]);
const selected=selectEquipmentImportRows(review,['import-chair']);
assert.equal(evaluateEquipmentDraft(selected,{dates:review.dates}).cost?.knownEquipmentAmount,200);
assert.equal(selected[0].basis,'flat_total');
assert.equal(selected[0].quantityText,'');
assert.deepEqual(selected[0].billedDates,[]);
selected[0].amountText='999';
assert.equal(review.rows[1].amountText,'200');
for(const source of [head+ledger.replace('2500','2600'),head.replace('您已錄取本次活動。','尚待錄取')+ledger,head.replace('☑ 租借桌子','☐ 租借桌子')+ledger,head.replace('報名內容','勾選標記遺失\n報名內容')+ledger,head.replace('訂單明細','☑ 自備桌子\n訂單明細')+ledger]){
  const result=inspect(source);
  assert.equal(result.blocked,true,source);
  assert.deepEqual(selectEquipmentImportRows(result,['import-table']),[]);
}
const free=inspect(head.split('報名內容')[0]+'報名內容\n☑ 自備桌子\n☑ 主辦免費提供椅子');
assert.equal(free.blocked,false);
assert.deepEqual(free.rows.map(r=>r.provision),['self_provided','included_free']);
const unknown=inspect(head.split('訂單明細')[0]);
assert.equal(unknown.blocked,false);
assert.equal(unknown.rows[0].provision,'unknown');
assert.equal(evaluateEquipmentDraft(unknown.rows,{dates:unknown.dates}).cost?.status,'incomplete');
const extra=inspect(head.replace('訂單明細','☑ 加購用電\n訂單明細')+ledger.replace('保證金：','用電費用：NT$ 150\n保證金：').replace('2500','2650'));
assert.equal(extra.blocked,false);
assert.equal(extra.rows.find(r=>r.category==='power')?.amountText,'150');
assert.equal(extra.rows.find(r=>r.category==='power')?.provision,'purchase');
const html=renderToStaticMarkup(<MarketEquipmentImportReview review={review}/>);
assert.ok(html.includes('帶入已選設備草稿'));
assert.doesNotMatch(html,/checked=""|完整應繳金額|冬日手作市集|台南示範公園/);
const editor=renderToStaticMarkup(<MarketEquipmentDraftLab seed={{dates:review.dates,rows:review.rows}}/>);
assert.ok(editor.includes('NT$ 400'));
assert.ok(editor.includes('不能視為整場固定成本或應繳金額'));
assert.doesNotMatch(editor,/完整應繳金額：|可退還保證金：|合成市集示例/);
console.log('market equipment import bridge and isolated review passed');
