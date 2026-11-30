import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { EquipmentFixtureDB, EquipmentFixtureRepository, type EquipmentFixtureMarket } from '../lib/db/equipment-fixture-repository';
import type { EquipmentReplaceCommand } from '../lib/markets/market-equipment-event-contract';
import type { EquipmentDetailsV1 } from '../lib/markets/market-equipment-details';

const dates=['2026-12-05','2026-12-06'];
const market:EquipmentFixtureMarket={marketId:'market-a',ownerId:'owner-a',dates,deleted:false,legacyBasis:'reviewed-v1',snapshot:null};
const snapshot=(revision:number,amount:number):EquipmentDetailsV1=>({schemaVersion:1,revision,currency:'TWD',items:[{id:'paid-table',category:'table',label:'桌子',provision:'rental',quantity:1,unit:'piece',pricing:{basis:'flat_total',unitPrice:null,amount}}]});
const command=(eventId:string,baseRevision:number|null,amount:number,scope=market):EquipmentReplaceCommand=>({version:1,eventId,marketId:scope.marketId,ownerId:scope.ownerId,baseRevision,expectedDates:[...scope.dates],expectedLegacyBasis:baseRevision===null?scope.legacyBasis:null,snapshot:snapshot((baseRevision??0)+1,amount)});
async function main(){
  assert.throws(()=>new EquipmentFixtureDB('MarketPulseDB'),/EQUIPMENT_FIXTURE_NAME_REQUIRED/);
  const db=new EquipmentFixtureDB('EquipmentFixture-AtomicTest');
  const second=new EquipmentFixtureDB(db.name);
  const repo=new EquipmentFixtureRepository(db,'owner-a');
  const other=new EquipmentFixtureRepository(db,'owner-b');
  try{
    await db.open();
    await db.markets.add(market);
    assert.deepEqual(await repo.read(market.marketId),{status:'ok',snapshot:null});
    assert.deepEqual(await other.read(market.marketId),{status:'unavailable'});
    const first=command('initial',null,200);
    assert.deepEqual(await other.replace(market.marketId,first),{status:'rejected',reason:'unauthorized'});
    assert.deepEqual(await repo.replace(market.marketId,first),{status:'applied',acceptedRevision:1});
    assert.deepEqual(await repo.replace(market.marketId,first),{status:'duplicate',acceptedRevision:1});
    assert.equal(await db.receipts.count(),1);
    assert.deepEqual(await repo.replace(market.marketId,{...first,snapshot:snapshot(1,999)}),{status:'rejected',reason:'event_id_collision'});
    // Independent connections contend for the same transaction, not
    // independent offline devices; cloud reconciliation remains future work.
    await second.open();
    const secondRepo=new EquipmentFixtureRepository(second,'owner-a');
    const candidates=[command('a',1,300),command('b',1,400)];
    const outcomes=await Promise.all([repo.replace(market.marketId,candidates[0]),secondRepo.replace(market.marketId,candidates[1])]);
    assert.equal(outcomes.filter(r=>r.status==='applied').length,1);
    assert.deepEqual(outcomes.find(r=>r.status==='rejected'),{status:'rejected',reason:'revision_conflict'});
    const accepted=candidates[outcomes.findIndex(r=>r.status==='applied')];
    const acceptedSnapshot=accepted.snapshot;
    assert.deepEqual(await repo.read(market.marketId),{status:'ok',snapshot:acceptedSnapshot});
    assert.equal(await db.receipts.count(),2);
    second.close();
    db.close();await db.open();
    assert.deepEqual(await repo.read(market.marketId),{status:'ok',snapshot:acceptedSnapshot});
    assert.deepEqual(await repo.replace(market.marketId,first),{status:'duplicate',acceptedRevision:1});
    // Inject a receipt write failure after the projection put.
    const fail=()=>{throw new Error('fixture_receipt_failure');};
    db.receipts.hook('creating',fail);
    const third=command('third',2,500);
    try{await assert.rejects(repo.replace(market.marketId,third),/fixture_receipt_failure/);}
    finally{db.receipts.hook('creating').unsubscribe(fail);}
    assert.deepEqual(await repo.read(market.marketId),{status:'ok',snapshot:acceptedSnapshot});
    assert.equal(await db.receipts.count(),2);
    assert.equal(await db.receipts.get('third'),undefined);
    assert.deepEqual(await repo.replace(market.marketId,third),{status:'applied',acceptedRevision:3});
    assert.equal(await db.receipts.count(),3);
    // Global event ID collisions cannot leak or overwrite another market.
    const marketB={...market,marketId:'market-b',ownerId:'owner-b'};
    await db.markets.add(marketB);
    assert.deepEqual(await other.replace(marketB.marketId,command('initial',null,700,marketB)),{status:'rejected',reason:'event_id_collision'});
    assert.deepEqual(await other.read(marketB.marketId),{status:'ok',snapshot:null});
    await db.markets.update(marketB.marketId,{legacyBasis:'changed'});
    assert.deepEqual(await other.replace(marketB.marketId,command('other-event',null,700,marketB)),{status:'rejected',reason:'legacy_basis_conflict'});
    await db.markets.update(market.marketId,{dates:[dates[0]]});
    assert.deepEqual(await repo.replace(market.marketId,command('fourth',3,600)),{status:'rejected',reason:'date_scope_conflict'});
    await db.markets.update(market.marketId,{dates,deleted:true});
    assert.deepEqual(await repo.read(market.marketId),{status:'unavailable'});
    assert.deepEqual(await repo.replace(market.marketId,third),{status:'rejected',reason:'market_deleted'});
    await db.markets.update(market.marketId,{deleted:false,snapshot:null});
    assert.deepEqual(await repo.replace(market.marketId,first),{status:'rejected',reason:'invalid_projection'});
    assert.equal(await db.receipts.count(),3);
    console.log('market equipment disposable Dexie atomic transaction, rollback and reopen passed');
  }finally{second.close();db.close();await db.delete();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
