import { resolveMarketBoothFee } from './market-booth-fee';
import { readLegacyMarketFixedCost } from './legacy-market-fixed-cost';
import { validateEquipmentDetails, type EquipmentIssue, type EquipmentProvision } from './market-equipment-details';

export interface EquipmentCostSource {
  equipmentDetails?:unknown;
  dates?:readonly string[];
  boothCost?:number|null;
  registrationFee?:number|null;
  deposit?:number|null;
  tableRental?:number|null;
  chairRental?:number|null;
  umbrellaRental?:number|null;
  tableclothRental?:number|null;
  tableFree?:boolean;
  chairFree?:boolean;
  umbrellaFree?:boolean;
  tableclothFree?:boolean;
  registrationConditions?:Partial<Record<'tableFree'|'chairFree'|'umbrellaFree','free'|'rental'|'self'|'unknown'>>;
}
const pairs=[
  ['table','桌子','tableRental','tableFree'],
  ['chair','椅子','chairRental','chairFree'],
  ['umbrella','陽傘','umbrellaRental','umbrellaFree'],
  ['tablecloth','桌布','tableclothRental','tableclothFree']
] as const;
const finite=(v:number|null|undefined)=>typeof v==='number'&&Number.isFinite(v)?v:0;
const anomaly=(v:number|null|undefined)=>v!=null&&(!Number.isFinite(v)||v<0||!Number.isInteger(v)||!Number.isSafeInteger(v));
export interface LegacyEquipmentReading {
  category:typeof pairs[number][0];
  label:string;
  provision:EquipmentProvision;
  quantity:null;
  amount:number|null;
  effectiveLegacyAmount:number;
  storedRental:number|null|undefined;
  issues:string[];
}
/** Read-only historical interpretation, NOT a conversion to writable V1. */
export function readLegacyEquipment(source:EquipmentCostSource):LegacyEquipmentReading[]{
  return pairs.map(([category,label,rental,free])=>{
    const storedRental=source[rental],r=finite(storedRental);
    const state=free==='tableclothFree'?undefined:source.registrationConditions?.[free];
    const provision:EquipmentProvision=source[free]?'included_free':r>0?'rental':state==='self'?'self_provided':state==='rental'?'rental':'unknown';
    const issues:string[]=[];
    if(source[free]&&r!==0)issues.push('legacy_free_rental_conflict');
    if((state==='self'||state==='free')&&r>0)issues.push('legacy_condition_rental_conflict');
    if(anomaly(storedRental))issues.push('legacy_amount_anomaly');
    const amount=provision==='included_free'||provision==='self_provided'?0:provision==='rental'&&r>0?r:null;
    return {category,label,provision,quantity:null,amount,effectiveLegacyAmount:source[free]?0:r,storedRental,issues};
  });
}
export interface EquipmentCostReading {
  source:'legacy'|'structured'|'invalid';
  status:'complete'|'incomplete'|'review_required'|'invalid';
  knownEquipmentAmount:number|null;
  knownFixedCost:number|null;
  fixedCost:number|null;
  payableAmount:number|null;
  boothAmount:number;
  depositAmount:number;
  unresolvedItemIds:string[];
  issues:EquipmentIssue[];
}
/**
 * Read-only accounting. V1 is authoritative when present, even when empty.
 * Legacy preserves the historical finite-number formula and flags anomalies.
 * Do not connect this to old numeric-only reports until all callers are audited.
 */
export function readMarketEquipmentCost(source:EquipmentCostSource):EquipmentCostReading{
  const booth=resolveMarketBoothFee(source),deposit=finite(source.deposit);
  const common={boothAmount:booth.amount,depositAmount:deposit,unresolvedItemIds:[] as string[]};
  const issues:EquipmentIssue[]=[];
  if(booth.conflict)issues.push({path:'boothCost',code:'legacy_booth_alias_conflict'});
  for(const key of ['boothCost','registrationFee','deposit'] as const)if(anomaly(source[key]))issues.push({path:key,code:'legacy_amount_anomaly'});
  if(source.equipmentDetails==null){
    const rows=readLegacyEquipment(source);
    for(const row of rows)for(const code of row.issues)issues.push({path:row.category,code});
    const {equipmentAmount:equipment,fixedCost:fixed}=readLegacyMarketFixedCost(source,'tracked');
    if(!Number.isSafeInteger(fixed)||!Number.isSafeInteger(fixed+deposit))issues.push({path:'total',code:'unsafe_or_noninteger_total'});
    // Compatibility: retain historical effective cost even if review is needed.
    return {...common,source:'legacy',status:issues.length?'review_required':'complete',knownEquipmentAmount:equipment,knownFixedCost:fixed,fixedCost:fixed,payableAmount:issues.length?null:fixed+deposit,issues};
  }
  const validation=validateEquipmentDetails(source.equipmentDetails,source.dates);
  if(!validation.valid)return {...common,source:'invalid',status:'invalid',knownEquipmentAmount:null,knownFixedCost:null,fixedCost:null,payableAmount:null,issues:[...issues,...validation.issues]};
  const items=validation.value.items;
  const unresolvedItemIds=items.filter(row=>row.pricing.amount===null).map(row=>row.id);
  const equipment=items.reduce((sum,row)=>sum+(row.pricing.amount??0),0);
  const knownFixedCost=booth.amount+equipment;
  if(!Number.isSafeInteger(knownFixedCost)||!Number.isSafeInteger(knownFixedCost+deposit))issues.push({path:'total',code:'unsafe_or_noninteger_total'});
  const status=issues.length?'review_required':unresolvedItemIds.length?'incomplete':'complete';
  return {...common,source:'structured',status,knownEquipmentAmount:equipment,knownFixedCost,
    fixedCost:status==='complete'?knownFixedCost:null,
    payableAmount:status==='complete'?knownFixedCost+deposit:null,unresolvedItemIds,issues};
}
