import assert from 'node:assert/strict';
import { applyEquipmentReplace, reviewEquipmentPending, type EquipmentMarketScope, type EquipmentProjection, type EquipmentReplaceCommand } from '../lib/markets/market-equipment-event-contract';
import type { EquipmentDetailsV1 } from '../lib/markets/market-equipment-details';

const dates=['2026-12-05','2026-12-06'];
const scope:EquipmentMarketScope={marketId:'market-1',ownerId:'owner-1',dates,deleted:false,legacyBasis:'legacy-reviewed-v1'};
const empty:EquipmentProjection={snapshot:null,receipts:[]};
const snapshot=(revision:number,amount=200):EquipmentDetailsV1=>({schemaVersion:1,revision,currency:'TWD',items:[
  {id:'free-table',category:'table',label:'桌子',provision:'included_free',quantity:1,unit:'piece',pricing:{basis:'flat_total',unitPrice:null,amount:0}},
  {id:'paid-table',category:'table',label:'額外租桌',provision:'rental',quantity:1,unit:'piece',pricing:{basis:'flat_total',unitPrice:null,amount}},
]});
const cmd=(eventId:string,baseRevision:number|null,amount=200):EquipmentReplaceCommand=>({version:1,eventId,marketId:scope.marketId,ownerId:scope.ownerId,baseRevision,expectedDates:[...dates],expectedLegacyBasis:baseRevision===null?scope.legacyBasis:null,snapshot:snapshot((baseRevision??0)+1,amount)});
const first=cmd('event-first',null);
const original=JSON.stringify(first);
const applied=applyEquipmentReplace(empty,scope,scope.ownerId,first);
assert.equal(applied.status,'applied');
assert.equal(applied.projection.snapshot?.revision,1);
assert.equal(applied.projection.snapshot?.items[1].pricing.amount,200);
assert.equal(empty.snapshot,null);
assert.equal(JSON.stringify(first),original);
assert.notEqual(applied.projection.snapshot,first.snapshot);
const a=cmd('device-a',1,300),b=cmd('device-b',1,400);
assert.equal(reviewEquipmentPending(applied.projection,scope,scope.ownerId,a).status,'ready');
const next=applyEquipmentReplace(applied.projection,scope,scope.ownerId,a);
assert.equal(next.status,'applied');
const conflict=applyEquipmentReplace(next.projection,scope,scope.ownerId,b);
assert.equal(conflict.status,'rejected');
if(conflict.status==='rejected')assert.equal(conflict.reason,'revision_conflict');
assert.equal(conflict.projection,next.projection);
assert.equal(conflict.projection.snapshot?.items[1].pricing.amount,300);
assert.equal(b.snapshot.items[1].pricing.amount,400);
assert.deepEqual(reviewEquipmentPending(next.projection,scope,scope.ownerId,b),{status:'needs_review',reason:'revision_conflict'});
const duplicate=applyEquipmentReplace(next.projection,scope,scope.ownerId,first);
assert.equal(duplicate.status,'duplicate');
if(duplicate.status!=='rejected')assert.equal(duplicate.acceptedRevision,1);
assert.equal(duplicate.projection,next.projection);
assert.equal(reviewEquipmentPending(next.projection,scope,scope.ownerId,a).status,'already_accepted');
const expectReject=(projection:EquipmentProjection,market:EquipmentMarketScope,actor:string,command:unknown,reason:string)=>{
  const r=applyEquipmentReplace(projection,market,actor,command);
  assert.equal(r.status,'rejected');
  if(r.status==='rejected')assert.equal(r.reason,reason);
  assert.equal(r.projection,projection);
};
expectReject(next.projection,scope,scope.ownerId,{...first,snapshot:snapshot(1,999)},'event_id_collision');
expectReject(empty,scope,'staff-1',first,'unauthorized');
expectReject(empty,scope,scope.ownerId,{...first,marketId:'other-market'},'unauthorized');
expectReject(empty,scope,scope.ownerId,{...first,ownerId:'other-owner'},'unauthorized');
expectReject(empty,{...scope,deleted:true},scope.ownerId,first,'market_deleted');
expectReject(empty,{...scope,legacyBasis:'changed'},scope.ownerId,first,'legacy_basis_conflict');
expectReject(empty,{...scope,dates:[dates[0]]},scope.ownerId,first,'date_scope_conflict');
expectReject(empty,scope,scope.ownerId,{...first,expectedDates:[dates[0],dates[0]]},'invalid_command');
expectReject(empty,scope,scope.ownerId,{...first,snapshot:snapshot(2)},'invalid_command');
expectReject(empty,scope,scope.ownerId,{...first,rawSource:'private'},'invalid_command');
expectReject(empty,scope,scope.ownerId,{...first,snapshot:{...first.snapshot,rawEvidence:'private'}},'invalid_command');
expectReject({...empty,snapshot:{...snapshot(1),schemaVersion:2} as unknown as EquipmentDetailsV1},scope,scope.ownerId,a,'invalid_projection');
const max={snapshot:snapshot(Number.MAX_SAFE_INTEGER),receipts:[]};
expectReject(max,scope,scope.ownerId,{...a,baseRevision:Number.MAX_SAFE_INTEGER,snapshot:snapshot(Number.MAX_SAFE_INTEGER)},'revision_exhausted');
const confirmedEmpty={...cmd('explicit-empty',2),snapshot:{...snapshot(3),items:[]}};
const cleared=applyEquipmentReplace(next.projection,scope,scope.ownerId,confirmedEmpty);
assert.equal(cleared.status,'applied');
assert.deepEqual(cleared.projection.snapshot?.items,[]);
assert.equal(cleared.projection.snapshot?.revision,3);
const daily=snapshot(1);
daily.items[1].pricing={basis:'per_item_day',unitPrice:100,amount:200,billedDates:dates};
expectReject(empty,{...scope,dates:[dates[0]]},scope.ownerId,{...first,snapshot:daily},'date_scope_conflict');
const acceptedDaily=applyEquipmentReplace(empty,scope,scope.ownerId,{...first,snapshot:daily});
assert.equal(acceptedDaily.status,'applied');
expectReject(acceptedDaily.projection,{...scope,dates:[dates[0]]},scope.ownerId,{...a,expectedDates:[dates[0]]},'invalid_projection');
// Deterministic replay in accepted revision order, with duplicate delivery.
let replay=empty;
for(const event of [first,a,first,confirmedEmpty]){
  const r=applyEquipmentReplace(replay,scope,scope.ownerId,event);
  assert.notEqual(r.status,'rejected');
  replay=r.projection;
}
assert.deepEqual(replay,cleared.projection);
assert.deepEqual(JSON.parse(JSON.stringify(replay)),cleared.projection);
console.log('market equipment event contract CAS, replay and conflict tests passed');
