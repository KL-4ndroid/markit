import { EQUIPMENT_LIMITS, validateEquipmentDetails, type EquipmentDetailsV1 } from './market-equipment-details';

/**
 * Development-only command/projection contract. Not a registered app event.
 * A trusted caller must supply the authenticated actor and current market scope.
 * The actual transaction, durable receipt lookup and authorization belong to
 * a later adapter; this pure reducer does not confer permission to write.
 */
export interface EquipmentMarketScope {
  marketId: string;
  ownerId: string;
  dates: readonly string[];
  deleted: boolean;
  // Required on legacy conversion: opaque canonical fingerprint of reviewed
  // legacy equipment fields from the trusted adapter, not an auth token.
  legacyBasis: string | null;
}
export interface EquipmentReplaceCommand {
  version: 1;
  eventId: string;
  marketId: string;
  ownerId: string;
  baseRevision: number | null;
  expectedDates: string[];
  expectedLegacyBasis: string | null;
  snapshot: EquipmentDetailsV1;
}
export interface EquipmentReceipt {
  eventId: string;
  commandKey: string;
  revision: number;
}
export interface EquipmentProjection {
  snapshot: EquipmentDetailsV1 | null;
  receipts: readonly EquipmentReceipt[];
}
export type EquipmentRejectReason =
  | 'unauthorized'|'market_deleted'|'invalid_scope'|'invalid_command'|'event_id_collision'
  | 'invalid_projection'|'revision_conflict'|'date_scope_conflict'|'legacy_basis_conflict'|'revision_exhausted';
export type EquipmentApplyResult =
  | {status:'applied'|'duplicate';projection:EquipmentProjection;acceptedRevision:number}
  | {status:'rejected';projection:EquipmentProjection;reason:EquipmentRejectReason};

const isRecord=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const exactKeys=(v:Record<string,unknown>,keys:readonly string[])=>Object.keys(v).length===keys.length&&keys.every(k=>Object.prototype.hasOwnProperty.call(v,k));
const id=(v:unknown):v is string=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/.test(v);
const revision=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=1;
const basis=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=4096&&!/[\u0000-\u001f\u007f]/.test(v);
const validDate=(v:unknown):v is string=>{
  if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v)||v.startsWith('0000-'))return false;
  const d=new Date(v+'T00:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
};
const validDates=(v:unknown):v is string[]=>Array.isArray(v)&&v.length>0&&v.length<=EQUIPMENT_LIMITS.billedDates&&v.every(validDate)&&new Set(v).size===v.length;
const sameDates=(a:readonly string[],b:readonly string[])=>a.length===b.length&&[...a].sort().every((d,i)=>d===[...b].sort()[i]);
// Canonical JSON for exact idempotency comparison, not a cryptographic hash.
// Keep array order (line order is part of the reviewed snapshot).
function canonical(v:unknown):string {
  if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
  if(isRecord(v))return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
  return JSON.stringify(v);
}
const commandKeys=['version','eventId','marketId','ownerId','baseRevision','expectedDates','expectedLegacyBasis','snapshot'] as const;
function parseCommand(raw:unknown):EquipmentReplaceCommand|null {
  if(!isRecord(raw)||!exactKeys(raw,commandKeys)||raw.version!==1||!id(raw.eventId)||!id(raw.marketId)||!id(raw.ownerId)||!(raw.baseRevision===null||revision(raw.baseRevision))||!validDates(raw.expectedDates))return null;
  if(raw.baseRevision===null?!basis(raw.expectedLegacyBasis):raw.expectedLegacyBasis!==null)return null;
  const validated=validateEquipmentDetails(raw.snapshot,raw.expectedDates);
  if(!validated.valid||!revision(validated.value.revision))return null;
  return {version:1,eventId:raw.eventId,marketId:raw.marketId,ownerId:raw.ownerId,baseRevision:raw.baseRevision,expectedDates:[...raw.expectedDates],expectedLegacyBasis:raw.expectedLegacyBasis as string|null,snapshot:validated.value};
}

/** Apply in authoritative acceptance order, not device timestamps.
 * An exact duplicate returns its original revision without reapplying.
 * A conflict returns the original projection; the caller keeps the command.
 */
export function applyEquipmentReplace(
  projection:EquipmentProjection,scope:EquipmentMarketScope,authenticatedActorId:string,raw:unknown,
):EquipmentApplyResult {
  const reject=(reason:EquipmentRejectReason):EquipmentApplyResult=>({status:'rejected',projection,reason});
  if(!id(authenticatedActorId)||authenticatedActorId!==scope.ownerId)return reject('unauthorized');
  if(scope.deleted)return reject('market_deleted');
  if(!id(scope.marketId)||!id(scope.ownerId)||!validDates(scope.dates))return reject('invalid_scope');
  const command=parseCommand(raw);
  if(!command)return reject('invalid_command');
  if(command.ownerId!==scope.ownerId||command.marketId!==scope.marketId)return reject('unauthorized');
  const key=canonical(command);
  const existing=projection.receipts.find(r=>r.eventId===command.eventId);
  if(existing)return existing.commandKey===key?{status:'duplicate',projection,acceptedRevision:existing.revision}:reject('event_id_collision');
  // Check the existing snapshot against the command's current dates below.
  // Invalid/unsupported current data must never become an implicit legacy reset.
  if(projection.snapshot!==null){
    const current=validateEquipmentDetails(projection.snapshot,scope.dates);
    if(!current.valid||!revision(current.value.revision))return reject('invalid_projection');
  }
  const currentRevision=projection.snapshot?.revision??null;
  if(command.baseRevision!==currentRevision)return reject('revision_conflict');
  if(currentRevision===Number.MAX_SAFE_INTEGER)return reject('revision_exhausted');
  if(!sameDates(command.expectedDates,scope.dates))return reject('date_scope_conflict');
  if(currentRevision===null&&(!basis(scope.legacyBasis)||command.expectedLegacyBasis!==scope.legacyBasis))return reject('legacy_basis_conflict');
  const nextRevision=(currentRevision??0)+1;
  if(command.snapshot.revision!==nextRevision)return reject('invalid_command');
  const next=validateEquipmentDetails(command.snapshot,scope.dates);
  if(!next.valid)return reject('invalid_command');
  return {status:'applied',acceptedRevision:nextRevision,projection:{snapshot:next.value,receipts:[...projection.receipts,{eventId:command.eventId,commandKey:key,revision:nextRevision}]}};
}

/** A caller can display a rejected proposal for explicit human rebase.
 * Never automatically advances baseRevision or overwrites a newer snapshot.
 */
export function reviewEquipmentPending(
  projection:EquipmentProjection,scope:EquipmentMarketScope,actorId:string,command:EquipmentReplaceCommand,
):{status:'ready'|'already_accepted'|'needs_review';reason?:EquipmentRejectReason}{
  const result=applyEquipmentReplace(projection,scope,actorId,command);
  if(result.status==='rejected')return {status:'needs_review',reason:result.reason};
  return {status:result.status==='duplicate'?'already_accepted':'ready'};
}
