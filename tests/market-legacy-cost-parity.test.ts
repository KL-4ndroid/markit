import assert from 'node:assert/strict';
import { readLegacyMarketFixedCost, type LegacyCostSource, type LegacyCostProfile } from '../lib/markets/legacy-market-fixed-cost';
import { calculateMarketFixedCost } from '../lib/markets/market-form';
import { calculateTrackedMarketFixedCost, calculateEstimatedMarketNetProfit } from '../lib/analytics/market-financial-summary';
import { readMarketEquipmentCost } from '../lib/markets/market-equipment-cost';
import type { Market } from '../types/db';

// Independent frozen pre-refactor formulas, including operation order.
const finite=(v:number|null|undefined)=>typeof v==='number'&&Number.isFinite(v)?v:0;
const oldBooth=(v:LegacyCostSource)=>finite(v.boothCost)!==0?finite(v.boothCost):finite(v.registrationFee);
const oldForm=(v:LegacyCostSource)=>oldBooth(v)+(v.tableFree?0:Number(v.tableRental||0))+(v.chairFree?0:Number(v.chairRental||0))+(v.umbrellaFree?0:Number(v.umbrellaRental||0))+(v.tableclothFree?0:Number(v.tableclothRental||0));
const oldTracked=(v:LegacyCostSource)=>oldBooth(v)+(v.tableFree?0:finite(v.tableRental))+(v.chairFree?0:finite(v.chairRental))+(v.umbrellaFree?0:finite(v.umbrellaRental))+(v.tableclothFree?0:finite(v.tableclothRental));
const oldMetrics=(v:LegacyCostSource)=>oldBooth(v)+((v.tableFree?0:v.tableRental||0)+(v.chairFree?0:v.chairRental||0)+(v.umbrellaFree?0:v.umbrellaRental||0));
const oldPreparation=(v:LegacyCostSource)=>oldBooth(v)+(v.tableFree?0:Math.max(0,finite(v.tableRental)))+(v.chairFree?0:Math.max(0,finite(v.chairRental)))+(v.umbrellaFree?0:Math.max(0,finite(v.umbrellaRental)));
const oldCard=(v:LegacyCostSource)=>(v.boothCost||0)+(v.tableFree?0:v.tableRental||0)+(v.chairFree?0:v.chairRental||0)+(v.umbrellaFree?0:v.umbrellaRental||0);
const profiles:Record<LegacyCostProfile,(v:LegacyCostSource)=>number>={form:oldForm,tracked:oldTracked,settlement:oldTracked,metrics:oldMetrics,preparation:oldPreparation,card:oldCard};
const amounts=[undefined,null,0,100,-10,10.25,0.1,NaN,Infinity,-Infinity,Number.MAX_SAFE_INTEGER];
let comparisons=0;
for(let mask=0;mask<16;mask++){
  for(let i=0;i<amounts.length;i++){
    for(let j=0;j<amounts.length;j++){
      const source=Object.freeze({boothCost:amounts[i],registrationFee:amounts[j],tableRental:amounts[(i+j)%amounts.length],chairRental:amounts[(i+2*j+1)%amounts.length],umbrellaRental:amounts[(2*i+j+2)%amounts.length],tableclothRental:amounts[(i+3*j+3)%amounts.length],tableFree:Boolean(mask&1),chairFree:Boolean(mask&2),umbrellaFree:Boolean(mask&4),tableclothFree:Boolean(mask&8)});
      for(const [profile,old] of Object.entries(profiles)){
        assert.equal(readLegacyMarketFixedCost(source,profile as LegacyCostProfile).fixedCost,old(source),profile+' '+mask+'/'+i+'/'+j);comparisons++;
      }
      const market=source as Market;
      assert.equal(calculateTrackedMarketFixedCost(market),oldTracked(source));comparisons++;
      // Form's declared input permits undefined rather than null. Runtime legacy
      // compatibility is intentionally also checked against older null rows.
      assert.equal(calculateMarketFixedCost(source as Parameters<typeof calculateMarketFixedCost>[0]),oldForm(source));comparisons++;
      assert.equal(readMarketEquipmentCost(source).fixedCost,oldTracked(source));comparisons++;
    }
  }
}
const sample={boothCost:0,registrationFee:1000,tableRental:200,chairRental:-50,umbrellaRental:100,tableclothRental:300,tableFree:false,chairFree:false,umbrellaFree:true,tableclothFree:false};
assert.equal(readLegacyMarketFixedCost(sample,'tracked').fixedCost,1450);
assert.equal(readLegacyMarketFixedCost(sample,'form').fixedCost,1450);
assert.equal(readLegacyMarketFixedCost(sample,'settlement').fixedCost,1450);
assert.equal(readLegacyMarketFixedCost(sample,'metrics').fixedCost,1150);
assert.equal(readLegacyMarketFixedCost(sample,'preparation').fixedCost,1200);
assert.equal(readLegacyMarketFixedCost(sample,'card').fixedCost,150);
const withRevenue={...sample,totalRevenue:2000,totalProfit:1000,commissionRate:10,deposit:500} as Market;
assert.equal(calculateEstimatedMarketNetProfit(withRevenue),-650);
assert.equal(readMarketEquipmentCost({...sample,deposit:500}).status,'review_required');
const structured=readMarketEquipmentCost({...sample,boothCost:1000,registrationFee:0,equipmentDetails:{schemaVersion:1,revision:0,currency:'TWD',items:[{id:'power',category:'power',label:'用電',provision:'purchase',quantity:null,unit:null,pricing:{basis:'flat_total',unitPrice:null,amount:150}}]}});
assert.equal(structured.fixedCost,1150);
assert.equal(readMarketEquipmentCost({...sample,equipmentDetails:{schemaVersion:2}}).fixedCost,null);
assert.equal(comparisons,17424);
console.log('market legacy cost parity: '+comparisons+' comparisons passed (1936 synthetic combinations, 6 profiles + 3 readers)');
