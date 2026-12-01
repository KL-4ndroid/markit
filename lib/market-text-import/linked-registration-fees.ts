import { normalizeForMatch } from './date-grammar';
import { splitSourceLines, type SourceLine } from './document-grammar';
import { readRegistrationSelections, startsSection, endsSection, quoteBoundary, type RegistrationItem } from './selected-registration';
import { readSelectedFee, reconcileSelectedFees, type SelectedFeeCalculation } from './selected-fee';
import type { MarketFormField } from './types';

type LedgerItem = RegistrationItem | 'booth' | 'deposit';
type FeeRow = { item: LedgerItem; line: SourceLine; raw: string };
export interface LinkedRegistrationFee {
  item: LedgerItem;
  field?: MarketFormField;
  state: 'verified' | 'review';
  reason?: string;
  calculation?: SelectedFeeCalculation;
  evidence: SourceLine[];
}
export interface LinkedRegistrationReview {
  fees: LinkedRegistrationFee[];
  hasLedger: boolean;
  evidence: SourceLine[];
  totalStatus: 'absent' | 'matched' | 'review';
  declaredTotal?: number;
  /** Read-only display: only when every distinct ledger row is accounted for. */
  calculatedTotal?: number;
}
const fields: Partial<Record<LedgerItem, MarketFormField>> = {
  booth:'boothCost',deposit:'deposit',table:'tableRental',chair:'chairRental',umbrella:'umbrellaRental',
};
const items: Record<string, LedgerItem> = {
  攤位費:'booth',攤費:'booth',保證金:'deposit',押金:'deposit',
  桌子:'table',長桌:'table',椅子:'chair',折疊椅:'chair',陽傘:'umbrella',遮陽傘:'umbrella',
  桌布:'tablecloth',帳篷:'tent',用電:'power',電力:'power',燈具:'lighting',照明:'lighting',便當:'other',
};
const feePattern=/^(攤位費|攤費|保證金|押金|桌子|長桌|椅子|折疊椅|陽傘|遮陽傘|桌布|帳篷|用電|電力|燈具|照明|便當)(?:租借費|租金|費用|加購費|合計)?\s*[:|]\s*(.+)$/;
const totalPattern=/^(?:應繳總額|應付總額|總計)\s*[:|]\s*(.+)$/;
const rowValue=(line:SourceLine)=>normalizeForMatch(line.text).replace(/\*\*/g,'');
const readFeeRow=(value:string,line:SourceLine):FeeRow|null=>{
  const cells=value.match(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|$/);
  const normalized=cells?cells[1]+':'+cells[2]:value;
  const m=normalized.match(feePattern);
  if(!m) return null;
  // Plain Q/A values belong to selection grammar, not the ledger.
  if(/^(?:是|否|有|無|自備|自行準備|主辦免費提供|免費提供|已選|未選|不租借|租借|需要|不需要)$/.test(m[2])) return null;
  return {item:items[m[1]],line,raw:m[2]};
};

// Never treats a public menu or quoted prior email as a selected ledger.
// Output is a review model; applying values requires a separate form boundary.
export const linkRegistrationFees=(inputText:string,selectedDays?:number):LinkedRegistrationReview=>{
  const selection=readRegistrationSelections(inputText);
  const rows=splitSourceLines(inputText);
  const feeRows:FeeRow[]=[];
  const totals:Array<{line:SourceLine;raw:string}>=[];
  let inLedger=false;
  let unknownRows=false;
  let ledgerSections=0;
  const ledgerEvidence: SourceLine[]=[];
  for(const line of rows){
    const value=rowValue(line);
    if(quoteBoundary(value)) break;
    if(startsSection(value)){
      inLedger=/^(?:#{1,6}\s*)?(?:設備租借明細|加購明細|訂單明細)\s*[:|]?$/.test(value);
      if(inLedger) { ledgerSections++; ledgerEvidence.push(line); }
      continue;
    }
    if(!inLedger) continue;
    if(value) ledgerEvidence.push(line);
    const total=value.match(totalPattern);
    if(total){totals.push({line,raw:total[1]});inLedger=false;continue;}
    if(endsSection(value)){inLedger=false;continue;}
    if(!value||/^\|?\s*[-:]+(?:\s*\|\s*[-:]+)+\s*\|?$/.test(value)||/^\|\s*(?:項目|設備)\s*\|\s*(?:金額|費用)\s*\|$/.test(value))continue;
    const fee=readFeeRow(value,line);
    if(fee) feeRows.push(fee); else unknownRows=true;
  }
  const fees:LinkedRegistrationFee[]=[];
  const stallConflict=selection.conflicts.includes('stall_type');
  const stallEvidence=selection.selections.filter(s=>s.item==='stall_type').flatMap(s=>s.evidence);
  for(const item of new Set(feeRows.map(r=>r.item))){
    const matches=feeRows.filter(r=>r.item===item);
    const chosen=selection.selections.filter(r=>r.item===item);
    const evidence=[...new Map([...chosen.flatMap(r=>r.evidence),...matches.map(r=>r.line)].map(l=>[l.index,l])).values()];
    const field=fields[item];
    const review=(reason:string):LinkedRegistrationFee=>({item,field,state:'review',reason,evidence});
    if(selection.status!=='confirmed'||selection.missingMarks){fees.push(review('attendance_or_marks_unconfirmed'));continue;}
    if(stallConflict&&(item==='booth'||item==='deposit')){
      fees.push({...review('stall_type_conflict'),evidence:[...new Map([...evidence,...stallEvidence].map(l=>[l.index,l])).values()]});continue;
    }
    if(matches.length!==1||selection.conflicts.includes(item as RegistrationItem)){fees.push(review('duplicate_or_conflicting_item'));continue;}
    if(item!=='booth'&&item!=='deposit'&&(!chosen.length||chosen.some(r=>r.state!=='selected'))){fees.push(review('equipment_not_selected'));continue;}
    const result=readSelectedFee(matches[0].raw,selectedDays);
    if(result.state==='review'){fees.push(review(result.reason));continue;}
    const c=result.calculation;
    if(item==='deposit'&&c.unit!=='per_event'||item==='booth'&&(c.unit==='per_item'||c.unit==='per_item_day')){fees.push(review('unsupported_item_unit'));continue;}
    // Quantity printed on a selected option must agree with priced quantity.
    // A flat total cannot prove a quantity; preserve the evidence without guessing.
    const quantities=chosen.flatMap(r=>r.evidence.flatMap(l=>{
      const m=rowValue(l).match(/(?:桌子|長桌|椅子|折疊椅|陽傘|遮陽傘)\s*(\d+|一|兩|二|三|四)\s*(?:張|支|座)/);
      if(!m)return [];
      const counts:Record<string,number>={一:1,兩:2,二:2,三:3,四:4};
      return [counts[m[1]]??Number(m[1])];
    }));
    if((c.unit==='per_item'||c.unit==='per_item_day')&&quantities.some(q=>q!==c.quantity)){fees.push(review('quantity_conflict'));continue;}
    if(!field){fees.push({...review('no_form_field'),calculation:c});continue;}
    fees.push({item,field,state:'verified',calculation:c,evidence});
  }
  const parsedTotal=totals.length===1?readSelectedFee(totals[0].raw):null;
  const declaredTotal=parsedTotal?.state==='verified'&&parsedTotal.calculation.unit==='per_event'?parsedTotal.calculation.total:undefined;
  // Even unsupported items must be represented in the review, never hidden in booth cost.
  const amounts=fees.flatMap(f=>f.calculation?[f.calculation.total]:[]);
  const allAccounted=fees.length===amounts.length&&!unknownRows&&ledgerSections===1;
  const sum=amounts.reduce((a,b)=>a+b,0);
  const calculatedTotal=allAccounted&&amounts.length>0&&Number.isSafeInteger(sum)&&sum>=0?sum:undefined;
  const totalStatus=totals.length===0?'absent':declaredTotal!==undefined&&allAccounted&&reconcileSelectedFees(amounts,declaredTotal)?'matched':'review';
  if(totalStatus==='review'||unknownRows||ledgerSections>1){
    for(const f of fees)if(f.state==='verified'){f.state='review';f.reason='ledger_not_reconciled';f.evidence.push(...totals.map(t=>t.line));}
  }
  return {fees,hasLedger:ledgerSections>0,evidence:ledgerEvidence,totalStatus,...(declaredTotal===undefined?{}:{declaredTotal}),...(calculatedTotal===undefined?{}:{calculatedTotal})};
};
