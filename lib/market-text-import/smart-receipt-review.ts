import { readNamedSessionReceipt } from './google-forms-receipt';
import { splitSourceLines } from './document-grammar';
import { normalizeForMatch } from './date-grammar';
import { isSafeMoneyAmount } from './money-grammar';
import { hasCurrentValue, pairedCurrentValue } from './registration-review-view';
import type { MarketTextImportPatch } from './merge';
import type { MarketFormField } from './types';
import type { ClipboardStructure } from '../platform/market-paste';

export type RentalField='umbrellaRental'|'tableRental'|'chairRental';
type Current=Partial<Record<MarketFormField,unknown>>;
const rentalLabels:Record<RentalField,string>={umbrellaRental:'遮陽傘',tableRental:'長桌',chairRental:'折疊椅'};
const rentalFree={umbrellaRental:'umbrellaFree',tableRental:'tableFree',chairRental:'chairFree'} as const;
export interface ReceiptReview{
  name:string; dates:string[]; commonVenue:string; requiresDateConfirmation:boolean;
  zones:Array<{id:string;label:string;daily:number;deposit:number}>;
  zoneHint?:{id:string;source:'explicit'|'structure'|'clipboard'};
  equipment:Array<{field:RentalField;label:string;unit:string;price:number;options:number[];hint?:{value:number;source:'explicit'|'clipboard'}}>;
}
export type ReceiptAnswers={zone:string|null;quantities:Partial<Record<RentalField,number>>;confirmDates?:boolean};
const sameDates=(a:unknown,b:string[])=>Array.isArray(a)&&a.length===b.length&&JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
export function buildReceiptReview(text:string,html:ClipboardStructure|null):ReceiptReview|null{
  const r=readNamedSessionReceipt(splitSourceLines(text));
  if(!r||(!r.selected&&!r.canConfirmDates)||r.prices.length!==r.zones.length||r.equipment.length!==3)return null;
  // Clipboard hints require identity and date context from the same copied document.
  const visible=html?normalizeForMatch(html.visibleText):'';
  const sourceHead=normalizeForMatch(r.head.text).replace(/^[▩\s]+|[\\\s]+$/g,'');
  const trusted=html&&visible.includes(normalizeForMatch(r.name))&&visible.includes(sourceHead)?html:null;
  const gridOptions=trusted?.tables.flatMap(table=>{
    const headers=table.rows.filter(row=>row.length>=3&&row.length<=12&&row[0].text===''&&!row.some(c=>c.ambiguous)&&row.slice(1).every((c,i)=>c.text===String(i)));
    if(headers.length!==1)return [];
    const labels=Object.values(rentalLabels);
    if(!labels.every(label=>table.rows.filter(row=>row[0]?.text===label&&row.length===headers[0].length&&!row.some(c=>c.ambiguous)).length===1))return [];
    return [headers[0].slice(1).map(c=>Number(c.text))];
  })??[];
  const options=r.quantityOptions.length?r.quantityOptions:gridOptions.length===1?gridOptions[0]:[];
  if(!options.length)return null;
  let zoneHint:ReceiptReview['zoneHint']=r.selectedZone?{id:r.selectedZone,source:'explicit'}:r.suggestedZone?{id:r.suggestedZone,source:'structure'}:undefined;
  if(trusted){
    const marks=trusted.tables.flatMap(t=>t.rows.flatMap(row=>{
      if(row.some(c=>c.ambiguous)||row.filter(c=>c.selected).length!==1)return [];
      const value=row.map(c=>c.text).join(' ').trim();
      const z=r.zones.find(z=>value.startsWith(z.zone+'_')||value.startsWith(z.zone+' '));
      return z&&/手作攤位/.test(value)?[z.zone]:[];
    }));
    if(marks.length===1&&(!r.selectedZone||r.selectedZone===marks[0]))zoneHint={id:marks[0],source:'clipboard'};
    else if(marks.length&&r.selectedZone&&marks.some(x=>x!==r.selectedZone))zoneHint=undefined;
  }
  const equipment=r.equipment.map(e=>{
    const direct=r.quantityHints.find(h=>h.field===e.field);
    let hint:ReceiptReview['equipment'][number]['hint']=direct?{value:direct.quantity,source:'explicit'}:undefined;
    if(trusted){
      const found=trusted.tables.flatMap(t=>{
        const headers=t.rows.filter(row=>row.length>=options.length+1&&row.slice(-options.length).every((c,i)=>!c.ambiguous&&c.text===String(options[i])));
        if(headers.length!==1)return [];
        return t.rows.flatMap(row=>{
          if(row.length!==headers[0].length||row.some(c=>c.ambiguous)||row[0].text!==rentalLabels[e.field])return [];
          const values=row.slice(-options.length);
          const marks=values.flatMap((c,i)=>c.selected||/^(?:✓|☑|✅)$/.test(c.text)?[options[i]]:[]);
          return marks.length===1?[marks[0]]:[];
        });
      });
      if(found.length===1&&(!direct||direct.quantity===found[0]))hint={value:found[0],source:'clipboard'};
      else if(found.length&&direct&&found.some(v=>v!==direct.quantity))hint=undefined;
    }
    return {field:e.field,label:rentalLabels[e.field],unit:e.unit,price:e.amount,options,hint};
  });
  return {name:r.name,dates:r.dates,commonVenue:r.commonVenue,requiresDateConfirmation:!r.selected,zones:r.prices.map(p=>({id:p.zone,label:r.zones.find(z=>z.zone===p.zone)?.detail??p.zone,daily:p.daily,deposit:p.deposit})),zoneHint,equipment};
}
export function calculateReceiptEstimate(model:ReceiptReview,answers:ReceiptAnswers){
  const zone=model.zones.find(z=>z.id===answers.zone);
  if(!zone||!model.dates.length||(model.requiresDateConfirmation&&!answers.confirmDates))return null;
  const rentals=model.equipment.flatMap(e=>{
    const q=answers.quantities[e.field];
    return q!==undefined&&e.options.includes(q)&&Number.isInteger(q)&&q>=0&&isSafeMoneyAmount(e.price*q)?[{field:e.field,quantity:q,amount:e.price*q}]:[];
  });
  const booth=zone.daily*model.dates.length,deposit=zone.deposit;
  if(!isSafeMoneyAmount(booth)||!isSafeMoneyAmount(deposit))return null;
  const complete=rentals.length===model.equipment.length;
  const equipmentTotal=complete?rentals.reduce((a,b)=>a+b.amount,0):null;
  const total=equipmentTotal===null?null:booth+deposit+equipmentTotal;
  if(total!==null&&!isSafeMoneyAmount(total))return null;
  return {zone,booth,deposit,rentals,equipmentTotal,total,complete};
}
// Both preview and apply share this boundary. An explicitly chosen source
// location can be refined to the confirmed zone; an unrelated existing
// location must not silently acquire fees belonging to another zone.
export function canConfirmReceiptCore(model:ReceiptReview,answers:ReceiptAnswers,base:MarketTextImportPatch,current:Current):boolean{
  const zone=model.zones.find(z=>z.id===answers.zone);
  if(!zone||(base.formData.name??current.name)!==model.name)return false;
  const dates=base.formData.dates??current.dates;
  if(!sameDates(dates,model.dates)&&!(model.requiresDateConfirmation&&answers.confirmDates&&!hasCurrentValue(dates)))return false;
  const location=base.formData.location??current.location;
  const sourceLocations=[model.commonVenue,...model.zones.map(z=>model.commonVenue+' '+z.label)];
  if(base.formData.location!==undefined)return sourceLocations.includes(base.formData.location);
  return location===model.commonVenue||location===model.commonVenue+' '+zone.label;
}
// Explicit user action only, never called by defaultSelections or parser.
// Do not persist estimates independently, overwrite existing values or infer
// free/self-provided status from a zero rental quantity.
export function buildConfirmedReceiptPatch(model:ReceiptReview,answers:ReceiptAnswers,base:MarketTextImportPatch,current:Current,confirmed:boolean){
  const estimate=calculateReceiptEstimate(model,answers);
  const existingDates=base.formData.dates??current.dates;
  const manuallyConfirmDates=model.requiresDateConfirmation&&answers.confirmDates&&!hasCurrentValue(existingDates);
  if(!confirmed||!estimate?.complete||estimate.total===null||!canConfirmReceiptCore(model,answers,base,current))return null;
  const patch:MarketTextImportPatch={...base,formData:{...base.formData},equipmentFree:{...base.equipmentFree},equipmentConditions:{...base.equipmentConditions},appliedCandidateIds:[...base.appliedCandidateIds]};
  const fields:MarketFormField[]=[],preserved:MarketFormField[]=[],resolved:MarketFormField[]=[];
  if(manuallyConfirmDates){patch.formData.dates=[...model.dates];fields.push('dates');}
  const setFee=(field:'boothCost'|'deposit'|RentalField,amount:number)=>{
    if(hasCurrentValue(pairedCurrentValue(field,current))||patch.formData[field]!==undefined){preserved.push(field);return false;}
    resolved.push(field);
    if(amount!==0){patch.formData[field]=amount;fields.push(field);}
    return true;
  };
  if(base.formData.location!==undefined){patch.formData.location=model.commonVenue+' '+estimate.zone.label;}
  setFee('boothCost',estimate.booth);setFee('deposit',estimate.deposit);
  for(const rent of estimate.rentals){
    if(setFee(rent.field,rent.amount)&&rent.quantity>0){
      const free=rentalFree[rent.field];
      patch.equipmentFree[free]=false;
      if(rent.amount>0)patch.equipmentConditions![free]='rental';
    }
  }
  return {patch,fields,preserved,resolved};
}
