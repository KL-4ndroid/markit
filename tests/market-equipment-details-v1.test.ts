import assert from 'node:assert/strict';
import { validateEquipmentDetails, type EquipmentLineV1, type EquipmentDetailsV1 } from '../lib/markets/market-equipment-details';
import { readLegacyEquipment, readMarketEquipmentCost } from '../lib/markets/market-equipment-cost';
const dates=['2026-12-05','2026-12-06'];
const line=(id:string,category:EquipmentLineV1['category'],provision:EquipmentLineV1['provision'],quantity:number|null,amount:number|null):EquipmentLineV1=>({id,category,label:id,provision,quantity,unit:quantity===null?null:'piece',pricing:{basis:'flat_total',unitPrice:null,amount}});
const snapshot=(items:EquipmentLineV1[]):EquipmentDetailsV1=>({schemaVersion:1,revision:0,currency:'TWD',items});
const items=[line('free-table','table','included_free',1,0),line('paid-table','table','rental',1,200),line('free-chair','chair','included_free',2,0),line('paid-chair','chair','rental',2,100),line('umbrella','umbrella','included_free',1,0),line('power','power','purchase',1,150),line('lunch','service','purchase',2,240)];
const data=snapshot(items);
const market={boothCost:1600,registrationFee:1600,deposit:500,dates,tableRental:200,chairRental:100,tableFree:false,chairFree:false};
const before=JSON.stringify(data);
const valid=validateEquipmentDetails(data,dates);
assert.equal(valid.valid,true);
if(valid.valid){valid.value.items[0].label='changed';assert.equal(data.items[0].label,'free-table');}
const cost=readMarketEquipmentCost({...market,equipmentDetails:data});
assert.equal(cost.source,'structured');
assert.equal(cost.status,'complete');
assert.equal(cost.knownEquipmentAmount,690);
assert.equal(cost.fixedCost,2290);
assert.equal(cost.payableAmount,2790);
assert.equal(JSON.stringify(data),before);
assert.equal(readMarketEquipmentCost(market).fixedCost,1900);
assert.equal(readMarketEquipmentCost({...market,equipmentDetails:null}).fixedCost,1900);
assert.equal(readMarketEquipmentCost({...market,equipmentDetails:snapshot([])}).fixedCost,1600);
const incomplete=readMarketEquipmentCost({...market,equipmentDetails:snapshot([...items,line('unknown','tent','rental',null,null)])});
assert.equal(incomplete.status,'incomplete');
assert.equal(incomplete.knownFixedCost,2290);
assert.equal(incomplete.fixedCost,null);
assert.equal(incomplete.payableAmount,null);
assert.deepEqual(incomplete.unresolvedItemIds,['unknown']);
const invalid=readMarketEquipmentCost({...market,equipmentDetails:{...data,schemaVersion:2}});
assert.equal(invalid.status,'invalid');
assert.equal(invalid.fixedCost,null);
assert.equal(invalid.knownEquipmentAmount,null);
assert.equal(readMarketEquipmentCost({...market,registrationFee:1700,equipmentDetails:data}).fixedCost,null);
const legacyConflict=readMarketEquipmentCost({...market,tableFree:true,tableRental:200,chairRental:10.5});
assert.equal(legacyConflict.fixedCost,1610.5);
assert.equal(legacyConflict.status,'review_required');
assert.equal(legacyConflict.payableAmount,null);
const rows=readLegacyEquipment({...market,tableFree:true,tableRental:200,registrationConditions:{umbrellaFree:'self'}});
assert.equal(rows[0].quantity,null);
assert.equal(rows[0].storedRental,200);
assert.equal(rows[0].effectiveLegacyAmount,0);
assert.ok(rows[0].issues.includes('legacy_free_rental_conflict'));
assert.equal(rows[2].provision,'self_provided');
assert.equal(readLegacyEquipment({})[0].amount,null);
const daily:EquipmentLineV1={...line('daily','chair','rental',2,200),pricing:{basis:'per_item_day',unitPrice:50,amount:200,billedDates:dates}};
assert.equal(validateEquipmentDetails(snapshot([daily]),dates).valid,true);
assert.equal(validateEquipmentDetails(snapshot([daily]),[dates[0]]).valid,false);
assert.equal(validateEquipmentDetails(snapshot([daily])).valid,false);
assert.equal(readMarketEquipmentCost({...market,dates:[dates[0]],equipmentDetails:snapshot([daily])}).fixedCost,null);
const pending={...daily,pricing:{...daily.pricing,amount:null}};
assert.equal(readMarketEquipmentCost({...market,equipmentDetails:snapshot([pending])}).status,'incomplete');
const bad=[
 {...data,currency:'USD'}, {...data,revision:-1}, {...data,rawEmail:'private'},
 snapshot([items[0],items[0]]),snapshot([{...items[0],quantity:0}]),
 snapshot([{...items[0],label:'x\nprivate'}]),snapshot([{...items[0],unit:null}]),
 snapshot([{...items[0],pricing:{basis:'flat_total',unitPrice:null,amount:200}}]),
 snapshot([{...items[1],pricing:{basis:'flat_total',unitPrice:null,amount:-1}}]),
 snapshot([{...items[1],pricing:{basis:'flat_total',unitPrice:null,amount:1.5}}]),
 snapshot([{...items[1],pricing:{basis:'flat_total',unitPrice:null,amount:10_000_001}}]),
 snapshot([{...items[1],pricing:{basis:'flat_total',unitPrice:200,amount:200}}]),
 snapshot([{...items[1],provision:'unknown'}]),
 snapshot([{...daily,pricing:{...daily.pricing,amount:201}}]),
 snapshot([{...daily,pricing:{...daily.pricing,billedDates:[dates[0],dates[0]]}}]),
 snapshot([{...daily,pricing:{...daily.pricing,billedDates:['2026-02-30']}}]),
 snapshot([{...daily,quantity:null}]),
 snapshot([{...daily,pricing:{...daily.pricing,unitPrice:null}}]),
 snapshot([{...daily,pricing:{...daily.pricing,unitPrice:10_000_000}}]),
 snapshot(Array.from({length:51},(_,i)=>line('i'+i,'other','purchase',null,1))),
];
for(const input of bad)assert.equal(validateEquipmentDetails(input,dates).valid,false,JSON.stringify(input));
assert.equal(readMarketEquipmentCost({...market,boothCost:Number.MAX_SAFE_INTEGER,registrationFee:0,equipmentDetails:data}).fixedCost,null);
console.log('market equipment details V1 validator and accounting passed');
