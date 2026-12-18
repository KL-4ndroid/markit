import { getMarketBoothFee } from './market-booth-fee';

/**
 * Compatibility-only accounting for already stored fixed-field records.
 * Profiles preserve historical caller behavior, NOT the new structured
 * accounting contract. Do not use these numeric-only profiles on V1 records.
 */
export type LegacyCostProfile = 'form'|'tracked'|'settlement'|'metrics'|'preparation'|'card';
export interface LegacyCostSource {
  boothCost?:number|null;
  registrationFee?:number|null;
  tableRental?:number|null;
  chairRental?:number|null;
  umbrellaRental?:number|null;
  tableclothRental?:number|null;
  tableFree?:boolean;
  chairFree?:boolean;
  umbrellaFree?:boolean;
  tableclothFree?:boolean;
}
const pairs=[
  ['tableRental','tableFree'],['chairRental','chairFree'],
  ['umbrellaRental','umbrellaFree'],['tableclothRental','tableclothFree'],
] as const;
const finite=(v:number|null|undefined)=>typeof v==='number'&&Number.isFinite(v)?v:0;

export function readLegacyMarketFixedCost(source:LegacyCostSource,profile:LegacyCostProfile){
  // Card historically reads the primary field only. The other five use the
  // legacy alias resolver. Preserve this until a separately approved migration.
  const boothAmount=profile==='card'?(source.boothCost||0):getMarketBoothFee(source);
  const includeTablecloth=profile==='form'||profile==='tracked'||profile==='settlement';
  const normalize=(v:number|null|undefined):number=>{
    if(profile==='form')return Number(v||0);
    if(profile==='metrics'||profile==='card')return v||0;
    if(profile==='preparation')return Math.max(0,finite(v));
    return finite(v);
  };
  const amounts=pairs.slice(0,includeTablecloth?4:3).map(([rental,free])=>source[free]?0:normalize(source[rental]));
  // Preserve the original addition order (including decimal edge cases).
  const equipmentAmount=amounts.slice(1).reduce((sum,amount)=>sum+amount,amounts[0]);
  const fixedCost=profile==='metrics'?boothAmount+equipmentAmount:amounts.reduce((sum,amount)=>sum+amount,boothAmount);
  return {boothAmount,equipmentAmount,fixedCost};
}
