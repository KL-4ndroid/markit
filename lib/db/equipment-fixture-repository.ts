import Dexie, { type Table } from 'dexie';
import { applyEquipmentReplace, type EquipmentMarketScope, type EquipmentReceipt, type EquipmentRejectReason, type EquipmentReplaceCommand } from '../markets/market-equipment-event-contract';
import { validateEquipmentDetails, type EquipmentDetailsV1 } from '../markets/market-equipment-details';

/**
 * Disposable development database, deliberately separate from MarketPulseDB.
 * Never import in a page, production repository, sync worker or runtime event
 * handler. Authentication/scope establishment and pending queue are later work.
 */
export interface EquipmentFixtureMarket extends EquipmentMarketScope {
  snapshot: EquipmentDetailsV1 | null;
}
interface ScopedReceipt extends EquipmentReceipt {
  marketId: string;
  ownerId: string;
}
export type EquipmentLocalResult =
  | {status:'applied'|'duplicate';acceptedRevision:number}
  | {status:'rejected';reason:EquipmentRejectReason|'market_missing'};
export type EquipmentLocalRead =
  | {status:'ok';snapshot:EquipmentDetailsV1|null}
  | {status:'unavailable'};

export class EquipmentFixtureDB extends Dexie {
  markets!: Table<EquipmentFixtureMarket,string>;
  receipts!: Table<ScopedReceipt,string>;
  constructor(name:string){
    if(!/^EquipmentFixture-[A-Za-z0-9_-]+$/.test(name))throw new Error('EQUIPMENT_FIXTURE_NAME_REQUIRED');
    super(name);
    this.version(1).stores({markets:'marketId,ownerId',receipts:'eventId,marketId,ownerId'});
  }
}

/** Trusted actor is a test input, not real authorization. Current scope comes
 * from the same transaction as the projection; command cannot supply it.
 * Rejected results never expose the projection or receipt.
 */
export class EquipmentFixtureRepository {
  constructor(private readonly db:EquipmentFixtureDB,private readonly actorId:string){}
  async read(marketId:string):Promise<EquipmentLocalRead>{
    const row=await this.db.markets.get(marketId);
    if(!row||row.deleted||row.ownerId!==this.actorId)return {status:'unavailable'};
    if(row.snapshot===null)return {status:'ok',snapshot:null};
    const checked=validateEquipmentDetails(row.snapshot,row.dates);
    return checked.valid&&checked.value.revision>=1?{status:'ok',snapshot:checked.value}:{status:'unavailable'};
  }
  async replace(marketId:string,command:EquipmentReplaceCommand):Promise<EquipmentLocalResult>{
    return this.db.transaction('rw',this.db.markets,this.db.receipts,async():Promise<EquipmentLocalResult>=>{
      const row=await this.db.markets.get(marketId);
      if(!row)return {status:'rejected',reason:'market_missing'};
      if(row.ownerId!==this.actorId||command.ownerId!==row.ownerId||command.marketId!==marketId)return {status:'rejected',reason:'unauthorized'};
      if(row.deleted)return {status:'rejected',reason:'market_deleted'};
      // Probe only a valid string key. The reducer still validates every field.
      const existing=typeof command.eventId==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(command.eventId)
        ?await this.db.receipts.get(command.eventId):undefined;
      if(existing&&(existing.marketId!==marketId||existing.ownerId!==row.ownerId))return {status:'rejected',reason:'event_id_collision'};
      // A receipt surviving without its committed projection indicates a
      // broken restore/integrity boundary, not a successful retry.
      if(existing&&(!row.snapshot||!Number.isSafeInteger(existing.revision)||existing.revision<1||existing.revision>row.snapshot.revision))return {status:'rejected',reason:'invalid_projection'};
      if(row.snapshot!==null){
        const checked=validateEquipmentDetails(row.snapshot,row.dates);
        if(!checked.valid||checked.value.revision<1)return {status:'rejected',reason:'invalid_projection'};
      }
      const outcome=applyEquipmentReplace({snapshot:row.snapshot,receipts:existing?[existing]:[]},row,this.actorId,command);
      if(outcome.status==='rejected')return {status:'rejected',reason:outcome.reason};
      if(outcome.status==='duplicate')return {status:'duplicate',acceptedRevision:outcome.acceptedRevision};
      const receipt=outcome.projection.receipts[outcome.projection.receipts.length-1];
      // Both writes are awaited in one transaction. A receipt failure aborts
      // the snapshot update as well; never catch and swallow inside the tx.
      await this.db.markets.put({...row,snapshot:outcome.projection.snapshot});
      await this.db.receipts.add({...receipt,marketId,ownerId:row.ownerId});
      return {status:'applied',acceptedRevision:outcome.acceptedRevision};
    });
  }
}
