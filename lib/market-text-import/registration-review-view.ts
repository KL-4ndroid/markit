import { buildMarketTextImportPatch } from './merge';
import type { MarketFormField, ParsedMarketEvent, FieldCandidate } from './types';
import type { RegistrationSelectionReview } from './selected-registration';
import type { LinkedRegistrationReview } from './linked-registration-fees';

export const DIRECT_SELECTION = '__direct__';
type Current = Partial<Record<MarketFormField, unknown>>;
const feeFields=new Set<string>(['boothCost','deposit','commissionRate','tableRental','chairRental','umbrellaRental','tableFree','chairFree','umbrellaFree']);
export function groupImportCandidates(event:ParsedMarketEvent){
  const basic:FieldCandidate<unknown>[]=[],fees:FieldCandidate<unknown>[]=[],review:FieldCandidate<unknown>[]=[];
  for(const c of event.candidates){
    if(c.status==='not_present')continue;
    if(c.applyPolicy!=='eligible'&&c.applyPolicy!=='requires_option')review.push(c);
    else if(feeFields.has(c.field))fees.push(c);
    else basic.push(c);
  }
  return {basic,fees,review};
}

export function previewImportSelection(event:ParsedMarketEvent,selections:Record<string,string>,current:Current){
  const requested=Object.entries(selections).map(([candidateId,selected])=>({
    candidateId,...(selected===DIRECT_SELECTION?{}:{optionId:selected}),
  }));
  const dates=Array.isArray(current.dates)?current.dates.filter((v):v is string=>typeof v==='string'):undefined;
  const patch=buildMarketTextImportPatch(event,requested,dates);
  const applied=new Set(patch.appliedCandidateIds);
  const blockedIds=requested.filter(s=>!applied.has(s.candidateId)).map(s=>s.candidateId);
  return {patch,blockedIds,requestedCount:requested.length,appliedCount:applied.size};
}

export const IMPORT_FIELD_LABELS: Record<MarketFormField | 'warning_only',string>={name:'市集名稱',location:'地點',dates:'市集日期',earlyEntryTime:'提前進場',checkInTime:'報到時間',operatingStartTime:'開始營業',operatingEndTime:'結束營業',boothCost:'攤位費',deposit:'保證金',commissionRate:'抽成比例',tableRental:'桌子租金',chairRental:'椅子租金',umbrellaRental:'傘具租金',tableFree:'桌子取得方式',chairFree:'椅子取得方式',umbrellaFree:'傘具取得方式',notes:'備註',warning_only:'提醒'};
const itemLabels:Record<string,string>={table:'桌子',chair:'椅子',umbrella:'陽傘',tablecloth:'桌布',tent:'帳篷',power:'用電',lighting:'照明',stall_type:'攤型',other:'其他加購',booth:'攤位費',deposit:'保證金'};
const stateLabels:Record<string,string>={selected:'已選',not_selected:'未選',self_provided:'需自備',included_free:'免費提供',unknown:'待確認'};
const statusLabels:Record<string,string>={confirmed:'已確認錄取',submitted:'已提交報名（不等於錄取）',pending:'錄取尚未確認',unknown:'錄取狀態未確認'};
type ReviewDisposition = 'selectable'|'preserve'|'manual'|'no_field';
const dispositionLabels: Record<ReviewDisposition,string>={selectable:'可在下方勾選帶入',preserve:'保留原設定',manual:'請確認後手動填寫',no_field:'目前沒有對應的填寫欄位'};
const allowedStalls=new Set(['大攤','小攤','半攤','全攤','傘攤','一般傘攤','帳篷攤','餐車攤','一般攤']);

// Read-only presentation. Never expose arbitrary answer text, raw evidence,
// or treat reconciliation as an authorization to change the form.
export function buildRegistrationPreview(selection:RegistrationSelectionReview,ledger:LinkedRegistrationReview,event:ParsedMarketEvent){
  const supported=new Set(['table','chair','umbrella']);
  const candidates=event.candidates.filter(c=>c.applyPolicy==='eligible'&&['selected_registration_fee','selected_registration_equipment'].includes(c.reasonCode));
  const rows=Array.from(new Set(selection.selections.map(s=>s.item))).map(item=>{
    const answers=selection.selections.filter(s=>s.item===item);
    const conflict=selection.conflicts.includes(item);
    const answer=answers[0];
    const label=itemLabels[item]??'其他加購';
    const state=conflict?'選項衝突':stateLabels[answer.state]??'待確認';
    const fields=item==='table'?['tableRental','tableFree']:item==='chair'?['chairRental','chairFree']:item==='umbrella'?['umbrellaRental','umbrellaFree']:[];
    const canApply=supported.has(item)&&candidates.some(c=>fields.includes(c.field));
    const dispositionCode:ReviewDisposition=canApply?'selectable':answer.state==='not_selected'&&!conflict?'preserve':supported.has(item)?'manual':'no_field';
    return {item,label,state,answer:item==='stall_type'&&!conflict&&answer.answer&&allowedStalls.has(answer.answer)?answer.answer:undefined,
      dispositionCode,disposition:dispositionLabels[dispositionCode]};
  });
  const fees=ledger.fees.map(f=>{
    const dispositionCode:ReviewDisposition=!f.field?'no_field':candidates.some(c=>c.field===f.field&&c.reasonCode==='selected_registration_fee')?'selectable':'manual';
    return {
    field:f.field,
    unitPrice:f.calculation?.unitPrice,
    unit:f.calculation?.unit,
    item:f.item,label:f.field?IMPORT_FIELD_LABELS[f.field]:itemLabels[f.item]??'其他費用',
    total:f.calculation?.total,quantity:f.calculation&&(f.calculation.unit==='per_item'||f.calculation.unit==='per_item_day')?f.calculation.quantity:undefined,
    days:f.calculation&&(f.calculation.unit==='per_day'||f.calculation.unit==='per_item_day')?f.calculation.days:undefined,
    dispositionCode,disposition:dispositionLabels[dispositionCode],
    };
  });
  const calculatedTotal=ledger.calculatedTotal;
  const difference=calculatedTotal!==undefined&&ledger.declaredTotal!==undefined?Math.abs(calculatedTotal-ledger.declaredTotal):undefined;
  const mismatch=ledger.totalStatus==='review'&&difference!==undefined&&difference>0;
  const heading=ledger.totalStatus==='matched'?'費用加總相符':mismatch?'費用金額不一致':ledger.totalStatus==='absent'?'原文未提供應繳總額':'費用尚無法核對';
  const explanation=ledger.totalStatus==='matched'?'明細與原文應繳金額相符。下方可勾選能帶入的欄位，其他費用仍需自行確認。':mismatch?'系統已辨識費用明細，但加總與原文應繳金額不同。為避免記錄錯誤，本次不帶入費用欄位。':ledger.totalStatus==='absent'?'原文缺少應繳總額，無法確認所有費用是否正確。本次不帶入這些費用。':'部分金額、數量、場次或報名選項無法確認，暫時不能可靠地核對費用。本次不帶入這些費用。';
  const pendingFields=fees.flatMap(f=>f.field&&f.dispositionCode!=='selectable'?[f.field]:[]);
  return {status:statusLabels[selection.status],rows,fees,hasLedger:ledger.hasLedger,totalStatus:ledger.totalStatus,declaredTotal:ledger.declaredTotal,calculatedTotal,difference,mismatch,heading,explanation,pendingFields,missingMarks:selection.missingMarks};
}

export const hasCurrentValue = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === 'string') return value.trim().length > 0;
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'boolean') return value;
  return value !== null && value !== undefined;
};

// A rental import changes the paired provision state, and vice versa.
export const pairedCurrentValue=(field:MarketFormField,current:Partial<Record<MarketFormField,unknown>>):unknown=>{
  const pairs=[['tableRental','tableFree'],['chairRental','chairFree'],['umbrellaRental','umbrellaFree']] as const;
  for(const [rental,free] of pairs){
    if(field===rental&&hasCurrentValue(current[free]))return current[free]===true?'主辦免費提供':current[free];
    if(field===free&&hasCurrentValue(current[rental]))return '目前租金 '+String(current[rental])+' 元';
  }
  return current[field];
};

export const defaultSelections = (
  event: ParsedMarketEvent,
  currentValues: Partial<Record<MarketFormField, unknown>>,
): Record<string, string> => {
  const output: Record<string, string> = {};
  for (const candidate of event.candidates) {
    if (candidate.applyPolicy !== 'eligible') continue;
    if (candidate.field === 'warning_only' || hasCurrentValue(pairedCurrentValue(candidate.field,currentValues))) continue;
    output[candidate.id] = DIRECT_SELECTION;
  }
  // Never preselect an option that the form's actual date/choice boundary rejects.
  // Keep it visible for deliberate review rather than blocking valid basic fields.
  const blocked=new Set(previewImportSelection(event,output,currentValues).blockedIds);
  return Object.fromEntries(Object.entries(output).filter(([id])=>!blocked.has(id)));
};


// Display unique fields rather than counts of parser candidates. Missing core
// evidence does not prove the source omitted information.
export function buildPresentationSummary(event:ParsedMarketEvent,current:Current,appliedIds:readonly string[],ledgerPending:readonly MarketFormField[]=[]){
  const applied=new Set(event.candidates.filter(c=>appliedIds.includes(c.id)&&c.field!=='warning_only').map(c=>c.field as MarketFormField));
  const eligible=new Set(event.candidates.filter(c=>c.applyPolicy==='eligible'&&c.field!=='warning_only').map(c=>c.field as MarketFormField));
  const pending=new Set<MarketFormField>(ledgerPending);
  for(const c of event.candidates){
    if(c.field==='warning_only'||c.field==='notes'||c.status==='not_present'||c.status==='ignore')continue;
    if(c.applyPolicy!=='eligible'&&!eligible.has(c.field))pending.add(c.field);
  }
  for(const f of applied)pending.delete(f);
  const missingCore=(['name','location','dates'] as const).filter(f=>!hasCurrentValue(current[f])&&!eligible.has(f)&&!pending.has(f));
  const feePending=[...pending].filter(f=>feeFields.has(f));
  return {selectedCount:applied.size,eligibleCount:eligible.size,pendingCount:pending.size,missingCore,feePending};
}
