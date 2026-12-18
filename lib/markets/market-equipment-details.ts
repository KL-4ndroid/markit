/**
 * Phase 6A: standalone, versioned owner-draft contract.
 * Not yet part of Market, event payloads, or persisted writes.
 */
export const EQUIPMENT_LIMITS = { items:50, label:60, quantity:1000, amount:10_000_000, billedDates:366 } as const;
export type EquipmentCategory = 'table'|'chair'|'umbrella'|'tablecloth'|'tent'|'power'|'lighting'|'service'|'other';
export type EquipmentProvision = 'included_free'|'rental'|'self_provided'|'purchase'|'unknown';
export type EquipmentUnit = 'piece'|'set'|'day'|'meal'|'other';
export type EquipmentPricingBasis = 'flat_total'|'per_item'|'per_day'|'per_item_day'|'unknown';
export interface EquipmentLineV1 {
  id:string;
  category:EquipmentCategory;
  label:string;
  provision:EquipmentProvision;
  quantity:number|null;
  unit:EquipmentUnit|null;
  pricing:{
    basis:EquipmentPricingBasis;
    unitPrice:number|null;
    amount:number|null;
    billedDates?:string[];
  };
}
export interface EquipmentDetailsV1 {
  schemaVersion:1;
  revision:number;
  currency:'TWD';
  items:EquipmentLineV1[];
}
export interface EquipmentIssue { path:string; code:string }
export type EquipmentValidation = {valid:true; value:EquipmentDetailsV1} | {valid:false; issues:EquipmentIssue[]};
const categories=new Set(['table','chair','umbrella','tablecloth','tent','power','lighting','service','other']);
const provisions=new Set(['included_free','rental','self_provided','purchase','unknown']);
const units=new Set(['piece','set','day','meal','other']);
const bases=new Set(['flat_total','per_item','per_day','per_item_day','unknown']);
const isRecord=(v:unknown):v is Record<string,unknown> => v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const hasKeys=(v:Record<string,unknown>,required:string[],optional:string[]=[])=>required.every(k=>Object.prototype.hasOwnProperty.call(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k));
const member=(s:Set<string>,v:unknown)=>typeof v==='string'&&s.has(v);
const boundedInt=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const validAmount=(v:unknown)=>v===null||boundedInt(v,0,EQUIPMENT_LIMITS.amount);
const validDate=(v:unknown):v is string=>{
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000-'))return false;
  const t=new Date(v+'T00:00:00.000Z');
  return Number.isFinite(t.getTime())&&t.toISOString().slice(0,10)===v;
};

/** Strict JSON-shape validation. No coercion, guessed quantities, or mutation. */
export function validateEquipmentDetails(input:unknown,marketDates?:readonly string[]):EquipmentValidation {
  const issues:EquipmentIssue[]=[];
  const fail=(path:string,code:string)=>issues.push({path,code});
  if(!isRecord(input))return {valid:false,issues:[{path:'$',code:'invalid_object'}]};
  if(input.schemaVersion!==1)return {valid:false,issues:[{path:'schemaVersion',code:'unsupported_version'}]};
  if(!hasKeys(input,['schemaVersion','revision','currency','items']))fail('$','unexpected_or_missing_keys');
  if(!boundedInt(input.revision,0,Number.MAX_SAFE_INTEGER))fail('revision','invalid_revision');
  if(input.currency!=='TWD')fail('currency','unsupported_currency');
  if(!Array.isArray(input.items)||input.items.length>EQUIPMENT_LIMITS.items)return {valid:false,issues:[...issues,{path:'items',code:'invalid_items'}]};
  const ids=new Set<string>();
  const marketScope=Array.isArray(marketDates)&&marketDates.length>0&&marketDates.every(validDate)&&new Set(marketDates).size===marketDates.length?new Set(marketDates):null;
  for(let i=0;i<input.items.length;i++){
    const row:unknown=input.items[i],path='items.'+i;
    if(!isRecord(row)||!hasKeys(row,['id','category','label','provision','quantity','unit','pricing'])){fail(path,'invalid_line_shape');continue;}
    if(typeof row.id!=='string'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(row.id))fail(path+'.id','invalid_id');
    else if(ids.has(row.id))fail(path+'.id','duplicate_id');else ids.add(row.id);
    if(!member(categories,row.category))fail(path+'.category','invalid_category');
    if(typeof row.label!=='string'||!row.label.trim()||row.label!==row.label.trim()||Array.from(row.label).length>EQUIPMENT_LIMITS.label||/[\u0000-\u001f\u007f]/.test(row.label))fail(path+'.label','invalid_label');
    if(!member(provisions,row.provision))fail(path+'.provision','invalid_provision');
    if(row.quantity!==null&&!boundedInt(row.quantity,1,EQUIPMENT_LIMITS.quantity))fail(path+'.quantity','invalid_quantity');
    if(row.unit!==null&&!member(units,row.unit))fail(path+'.unit','invalid_unit');
    if(row.quantity!==null&&row.unit===null)fail(path+'.unit','missing_quantity_unit');
    const p=row.pricing;
    if(!isRecord(p)||!hasKeys(p,['basis','unitPrice','amount'],['billedDates'])){fail(path+'.pricing','invalid_pricing_shape');continue;}
    if(!member(bases,p.basis))fail(path+'.pricing.basis','invalid_basis');
    if(!validAmount(p.unitPrice)||!validAmount(p.amount)){fail(path+'.pricing','invalid_amount');continue;}
    const perItem=p.basis==='per_item'||p.basis==='per_item_day';
    const perDay=p.basis==='per_day'||p.basis==='per_item_day';
    const free=row.provision==='included_free'||row.provision==='self_provided';
    if(free&&(p.basis!=='flat_total'||p.amount!==0||p.unitPrice!==null))fail(path+'.pricing','free_or_self_must_be_zero');
    if(row.provision==='unknown'&&p.amount!==null)fail(path+'.pricing','unknown_provision_amount');
    if(p.basis==='unknown'&&(p.amount!==null||p.unitPrice!==null))fail(path+'.pricing','unknown_basis_amount');
    if(p.basis==='flat_total'&&p.unitPrice!==null)fail(path+'.pricing.unitPrice','flat_total_has_unit_price');
    let days=1;
    if(perDay){
      if(!Array.isArray(p.billedDates)||p.billedDates.length<1||p.billedDates.length>EQUIPMENT_LIMITS.billedDates||!p.billedDates.every(validDate)||new Set(p.billedDates).size!==p.billedDates.length){fail(path+'.pricing.billedDates','invalid_billed_dates');continue;}
      if(!marketScope||p.billedDates.some(date=>!marketScope.has(date)))fail(path+'.pricing.billedDates','date_scope_unconfirmed');
      days=p.billedDates.length;
    }else if(Object.prototype.hasOwnProperty.call(p,'billedDates'))fail(path+'.pricing.billedDates','unexpected_billed_dates');
    if(perItem&&!boundedInt(row.quantity,1,EQUIPMENT_LIMITS.quantity))fail(path+'.quantity','missing_priced_quantity');
    if(perItem||perDay){
      // A null amount stays unresolved, even if the user has typed a unit price.
      // Confirmed arithmetic must agree exactly; the validator never fills it in.
      if(p.amount!==null){
        if(!boundedInt(p.unitPrice,0,EQUIPMENT_LIMITS.amount)|| (perItem&&!boundedInt(row.quantity,1,EQUIPMENT_LIMITS.quantity)))fail(path+'.pricing','missing_price_factors');
        else{
          const total=p.unitPrice*(perItem?Number(row.quantity):1)*days;
          if(!boundedInt(total,0,EQUIPMENT_LIMITS.amount)||total!==p.amount)fail(path+'.pricing','arithmetic_conflict');
        }
      }
    }
  }
  if(issues.length)return {valid:false,issues};
  // The validated input is JSON-compatible; return a detached snapshot.
  return {valid:true,value:JSON.parse(JSON.stringify(input)) as EquipmentDetailsV1};
}
