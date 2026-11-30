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

const itemLabels:Record<string,string>={table:'桌子',chair:'椅子',umbrella:'陽傘',tablecloth:'桌布',tent:'帳篷',power:'用電',lighting:'照明',stall_type:'攤型',other:'其他加購',booth:'攤位費',deposit:'保證金'};
const stateLabels:Record<string,string>={selected:'已選',not_selected:'未選',self_provided:'需自備',included_free:'免費提供',unknown:'待確認'};
const statusLabels:Record<string,string>={confirmed:'已確認錄取',submitted:'已提交報名（不等於錄取）',pending:'錄取尚未確認',unknown:'錄取狀態未確認'};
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
    return {item,label,state,answer:item==='stall_type'&&!conflict&&answer.answer&&allowedStalls.has(answer.answer)?answer.answer:undefined,
      disposition:canApply?'可於下方選擇帶入':answer.state==='not_selected'&&!conflict?'保留原設定':supported.has(item)?'待確認／不自動帶入':'僅供確認，尚無完整匯入欄位'};
  });
  const fees=ledger.fees.map(f=>({
    item:f.item,label:itemLabels[f.item]??'其他費用',
    total:f.calculation?.total,quantity:f.calculation&&(f.calculation.unit==='per_item'||f.calculation.unit==='per_item_day')?f.calculation.quantity:undefined,
    days:f.calculation&&(f.calculation.unit==='per_day'||f.calculation.unit==='per_item_day')?f.calculation.days:undefined,
    disposition:f.field&&candidates.some(c=>c.field===f.field&&c.reasonCode==='selected_registration_fee')?'可於下方選擇帶入':'待確認／不自動帶入',
  }));
  return {status:statusLabels[selection.status],rows,fees,hasLedger:ledger.hasLedger,totalStatus:ledger.totalStatus,declaredTotal:ledger.declaredTotal,missingMarks:selection.missingMarks};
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

