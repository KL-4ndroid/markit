import { EQUIPMENT_LIMITS, validateEquipmentDetails, type EquipmentCategory, type EquipmentProvision, type EquipmentUnit, type EquipmentPricingBasis, type EquipmentDetailsV1, type EquipmentIssue } from './market-equipment-details';
import { readMarketEquipmentCost, type EquipmentCostSource } from './market-equipment-cost';

export const CATEGORY_LABELS:Record<EquipmentCategory,string>={table:'桌子',chair:'椅子',umbrella:'陽傘',tablecloth:'桌布',tent:'帳篷',power:'用電',lighting:'照明',service:'服務',other:'自訂項目'};
export const PROVISION_LABELS:Record<EquipmentProvision,string>={included_free:'主辦免費提供',rental:'付費租借',self_provided:'自行準備',purchase:'加購',unknown:'待確認'};
export const BASIS_LABELS:Record<EquipmentPricingBasis,string>={flat_total:'整場總額',per_item:'每件',per_day:'每日',per_item_day:'每件每日',unknown:'尚未確認'};
export const UNIT_LABELS:Record<EquipmentUnit,string>={piece:'件',set:'組',day:'天',meal:'份',other:'其他'};
export interface EquipmentDraftLine {
  id:string;
  category:EquipmentCategory;
  label:string;
  provision:EquipmentProvision;
  quantityText:string;
  unit:EquipmentUnit;
  basis:EquipmentPricingBasis;
  unitPriceText:string;
  amountText:string;
  billedDates:string[];
}
const free=(p:EquipmentProvision)=>p==='included_free'||p==='self_provided';
const daily=(b:EquipmentPricingBasis)=>b==='per_day'||b==='per_item_day';
const byItem=(b:EquipmentPricingBasis)=>b==='per_item'||b==='per_item_day';
const readInteger=(text:string,min:number,max:number):number|null|undefined=>{
  if(text==='')return null;
  if(!/^\d+$/.test(text))return undefined;
  const n=Number(text);
  return Number.isSafeInteger(n)&&n>=min&&n<=max?n:undefined;
};
export function newEquipmentDraftLine(id:string,category:EquipmentCategory='table'):EquipmentDraftLine {
  return {id,category,label:category==='other'?'':CATEGORY_LABELS[category],provision:'unknown',quantityText:'',unit:'piece',basis:'unknown',unitPriceText:'',amountText:'',billedDates:[]};
}
export function changeDraftLine(row:EquipmentDraftLine,change:Partial<Omit<EquipmentDraftLine,'id'>>):EquipmentDraftLine {
  const next={...row,...change};
  if(change.category!==undefined&&change.category!==row.category){
    // An empty custom label should not survive a switch back to a named category.
    // Preserve a user-entered custom label, but never carry a confirmed price
    // or unit price across a category change.
    if(change.label===undefined&&(!row.label.trim()||row.label===CATEGORY_LABELS[row.category]))next.label=change.category==='other'?'':CATEGORY_LABELS[change.category];
    next.unitPriceText='';next.amountText='';
  }
  if(change.provision!==undefined&&change.provision!==row.provision){
    next.basis=free(next.provision)?'flat_total':next.provision==='unknown'?'unknown':'flat_total';
    next.unitPriceText='';next.amountText='';next.billedDates=[];
  }
  if(change.basis!==undefined&&change.basis!==row.basis){next.unitPriceText='';next.amountText='';next.billedDates=[];}
  if(change.quantityText!==undefined&&change.quantityText!==row.quantityText||change.unit!==undefined&&change.unit!==row.unit||change.unitPriceText!==undefined&&change.unitPriceText!==row.unitPriceText||change.billedDates!==undefined){
    next.amountText='';
  }
  if(free(next.provision)){next.basis='flat_total';next.unitPriceText='';next.amountText='';next.billedDates=[];}
  if(next.provision==='unknown'||next.basis==='unknown'){next.unitPriceText='';next.amountText='';next.billedDates=[];}
  if(!daily(next.basis))next.billedDates=[];
  if(next.basis==='flat_total')next.unitPriceText='';
  return next;
}
export function suggestDraftAmount(row:EquipmentDraftLine,marketDates:readonly string[]):number|null {
  if(free(row.provision)||row.provision==='unknown'||row.basis==='flat_total'||row.basis==='unknown')return null;
  const price=readInteger(row.unitPriceText,0,EQUIPMENT_LIMITS.amount),qty=byItem(row.basis)?readInteger(row.quantityText,1,EQUIPMENT_LIMITS.quantity):1;
  if(price==null||qty==null)return null;
  if(daily(row.basis)&&(!row.billedDates.length||new Set(row.billedDates).size!==row.billedDates.length||row.billedDates.some(d=>!marketDates.includes(d))))return null;
  const n=price*qty*(daily(row.basis)?row.billedDates.length:1);
  return Number.isSafeInteger(n)&&n<=EQUIPMENT_LIMITS.amount?n:null;
}
export function evaluateEquipmentDraft(rows:readonly EquipmentDraftLine[],context:Omit<EquipmentCostSource,'equipmentDetails'>){
  const issues:EquipmentIssue[]=[];
  const numberField=(text:string,min:number,max:number,path:string)=>{
    const n=readInteger(text,min,max);
    if(n===undefined)issues.push({path,code:'invalid_number_input'});
    return n??null;
  };
  const snapshot:EquipmentDetailsV1={schemaVersion:1,revision:0,currency:'TWD',items:rows.map((row,i)=>{
    const prefix='items.'+i;
    const quantity=numberField(row.quantityText,1,EQUIPMENT_LIMITS.quantity,prefix+'.quantity');
    const basis=free(row.provision)?'flat_total':row.provision==='unknown'?'unknown':row.basis;
    return {id:row.id,category:row.category,label:row.label.trim(),provision:row.provision,quantity,unit:quantity===null?null:row.unit,
      pricing:{basis,unitPrice:basis==='flat_total'||basis==='unknown'?null:numberField(row.unitPriceText,0,EQUIPMENT_LIMITS.amount,prefix+'.pricing.unitPrice'),
        amount:free(row.provision)?0:basis==='unknown'?null:numberField(row.amountText,0,EQUIPMENT_LIMITS.amount,prefix+'.pricing.amount'),
        ...(daily(basis)?{billedDates:[...row.billedDates]}:{})}};
  })};
  const result=validateEquipmentDetails(snapshot,context.dates);
  if(!result.valid)issues.push(...result.issues);
  if(issues.length||!result.valid)return {snapshot:null,cost:null,issues};
  return {snapshot:result.value,cost:readMarketEquipmentCost({...context,equipmentDetails:result.value}),issues};
}
