import { buildMarketTextImportPatch } from './merge';
import { readRegistrationSelections } from './selected-registration';
import { linkRegistrationFees } from './linked-registration-fees';
import { validateParsedMarketDraft } from './validation';
import type { ParsedMarketDraft } from './types';
import { EQUIPMENT_LIMITS, type EquipmentCategory } from '../markets/market-equipment-details';
import { newEquipmentDraftLine, type EquipmentDraftLine } from '../markets/market-equipment-draft';

export interface EquipmentImportReview {
  dates: string[];
  rows: EquipmentDraftLine[];
  blocked: boolean;
  reason: 'ready'|'event_or_dates_unconfirmed'|'registration_unconfirmed'|'ledger_unconfirmed'|'no_supported_items';
  omittedCount: number;
}
const blocked=(reason:EquipmentImportReview['reason']):EquipmentImportReview=>({dates:[],rows:[],blocked:true,reason,omittedCount:0});
const categories:Readonly<Record<string,EquipmentCategory>>={table:'table',chair:'chair',umbrella:'umbrella',tablecloth:'tablecloth',tent:'tent',power:'power',lighting:'lighting',other:'other'};
const validDate=(date:string)=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||date.startsWith('0000-'))return false;
  const d=new Date(date+'T00:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===date;
};
const validAmount=(amount:number)=>Number.isSafeInteger(amount)&&amount>=0&&amount<=EQUIPMENT_LIMITS.amount;

/** Review-only bridge. Source, evidence and answers never enter the rows.
 * Never uses generic published prices or writes a market. Caller must choose
 * rows explicitly; even selected rows are not a complete registration ledger.
 */
export function buildEquipmentImportReview(inputText:string,referenceDate:string,draft:ParsedMarketDraft):EquipmentImportReview {
  if(draft.disposition!=='single_candidate'||draft.events.length!==1||draft.readiness==='blocked'||!validateParsedMarketDraft(inputText,referenceDate,draft).valid)return blocked('event_or_dates_unconfirmed');
  const event=draft.events[0];
  const dateCandidates=event.candidates.filter(c=>c.field==='dates'&&c.applyPolicy==='eligible');
  if(dateCandidates.length!==1)return blocked('event_or_dates_unconfirmed');
  const dates=buildMarketTextImportPatch(event,[{candidateId:dateCandidates[0].id}]).formData.dates;
  if(!dates?.length||dates.length>EQUIPMENT_LIMITS.billedDates||dates.some(d=>!validDate(d))||new Set(dates).size!==dates.length)return blocked('event_or_dates_unconfirmed');
  const selection=readRegistrationSelections(inputText);
  if(selection.status!=='confirmed'||selection.missingMarks||selection.conflicts.length)return blocked('registration_unconfirmed');
  const ledger=linkRegistrationFees(inputText,dates.length);
  // A present but unbalanced/partial ledger cannot prove the selected expenses.
  if(ledger.hasLedger&&ledger.totalStatus!=='matched')return blocked('ledger_unconfirmed');
  const rows:EquipmentDraftLine[]=[];
  let omittedCount=0;
  for(const item of new Set(selection.selections.map(s=>s.item))){
    if(item==='stall_type')continue;
    const chosen=selection.selections.filter(s=>s.item===item);
    const category=categories[item];
    const state=chosen[0].state;
    if(!category||state==='not_selected'||state==='unknown'){omittedCount++;continue;}
    const row=newEquipmentDraftLine('import-'+item,category);
    if(category==='other')row.label='其他加購';
    const fees=ledger.fees.filter(f=>f.item===item);
    if(state==='included_free'||state==='self_provided'){
      if(fees.length){omittedCount++;continue;}
      rows.push({...row,provision:state,basis:'flat_total'});
      continue;
    }
    // Only a matched ledger with an explicitly selected item and verified
    // calculation can contribute a paid amount. no_form_field is an explicit
    // legacy limitation, not an arithmetic failure.
    const fee=fees.length===1?fees[0]:undefined;
    const calculation=fee?.calculation;
    if(ledger.hasLedger&&fee&&calculation&&(fee.state==='verified'||fee.reason==='no_form_field')&&validAmount(calculation.total)){
      // Reuse the already validated flat total. Do not manufacture exact
      // billed dates or a physical unit from the ledger's day/count factors.
      rows.push({...row,provision:category==='power'||category==='lighting'||category==='other'?'purchase':'rental',basis:'flat_total',amountText:String(calculation.total)});
    }else{
      // Selection alone proves neither a price nor rental vs purchase.
      rows.push(row);
    }
  }
  if(!rows.length)return {...blocked('no_supported_items'),dates:[...dates],omittedCount};
  return {dates:[...dates],rows,blocked:false,reason:'ready',omittedCount};
}

/** Separate selection boundary: duplicate/unknown ids cannot generate rows. */
export function selectEquipmentImportRows(review:EquipmentImportReview,ids:readonly string[]):EquipmentDraftLine[]{
  if(review.blocked||!ids.length||ids.length>EQUIPMENT_LIMITS.items||new Set(ids).size!==ids.length||ids.some(id=>!review.rows.some(row=>row.id===id)))return [];
  return review.rows.filter(row=>ids.includes(row.id)).map(row=>({...row,billedDates:[...row.billedDates]}));
}
