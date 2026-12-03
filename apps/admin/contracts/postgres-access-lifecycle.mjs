// Disposable fixture only. Never mount or provide real tokens here.
// transaction(work) MUST rollback on throw and resolve only after SERIALIZABLE
// COMMIT including deferred constraints. query ports are role-bound.
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {FIXTURE_ISSUE} from './postgres-session-lifecycle.mjs';
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const time=x=>Number.isSafeInteger(x)&&x>=0;
const ms=x=>x instanceof Date?x.getTime():NaN;
const handle=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
const hash=x=>createHash('sha256').update(x).digest('hex');
const one=x=>x?.rowCount===1&&Array.isArray(x.rows)&&x.rows.length===1;
const valid=(p,n)=>uuid(p?.userId)&&uuid(p.providerSessionId)&&p.assurance==='aal2'&&p.verifiedTotp===true&&time(p.expiresAtMs)&&p.expiresAtMs>n;
const INSERT=`INSERT INTO admin_fixture.admin_access_envelopes(lifecycle_id,expires_at,version,key_id,nonce,ciphertext,tag)
 SELECT lifecycle_id,expires_at,$2,$3,$4,$5,$6 FROM admin_fixture.admin_session_handles
 WHERE lifecycle_id=$1 AND revoked_at IS NULL RETURNING lifecycle_id`;
const LOAD=`SELECT s.lifecycle_id,s.issued_at,s.expires_at,s.provider_session_id,l.provider_user_id,
 e.version,e.key_id,e.nonce,e.ciphertext,e.tag
 FROM admin_fixture.admin_session_handles s
 JOIN admin_fixture.principals p ON p.id=s.principal_id
 JOIN admin_fixture.admin_identity_links l ON l.principal_id=p.id
 JOIN admin_fixture.admin_access_envelopes e ON e.lifecycle_id=s.lifecycle_id AND e.expires_at=s.expires_at
 WHERE s.handle_digest=$1`;
const CLEAN=`DELETE FROM admin_fixture.admin_access_envelopes WHERE lifecycle_id IN (
 SELECT lifecycle_id FROM admin_fixture.admin_access_envelopes WHERE expires_at<=statement_timestamp()
 ORDER BY expires_at,lifecycle_id LIMIT 100)`;
export function createFixtureAccessLifecycle({transaction,readQuery,cleanupQuery,envelope,verifyAccess,now}) {
 if([transaction,readQuery,cleanupQuery,envelope?.seal,envelope?.open,verifyAccess,now].some(f=>typeof f!=='function'))throw Error('Access lifecycle unavailable');
 return Object.freeze({
  async issueSession(proof) {
   try {
    const start=now(),token=proof?.providerSession?.accessToken;
    if(!time(start)||proof?.status!=='verified_internal'||!valid(proof.identity,start)||typeof token!=='string'||!token||token.length>16384)return null;
    const current=await verifyAccess(token,proof.identity.providerSessionId),checked=now();
    if(!time(checked)||checked<start||!valid(current,checked)||!valid(proof.identity,checked)||
      current.userId!==proof.identity.userId||current.providerSessionId!==proof.identity.providerSessionId)return null;
    const expiry=Math.min(current.expiresAtMs,proof.identity.expiresAtMs,checked+28800000);
    const secret=randomBytes(32).toString('base64url'),id=randomUUID(),digest=hash(secret);
    const issued=await transaction(async query=>{
      const r=await query(FIXTURE_ISSUE+' ,issued_at',[digest,current.userId,current.providerSessionId,expiry,id]);
      if(!one(r)||r.rows[0].lifecycle_id!==id)throw Error('Fixture issue denied');
      const binding={lifecycleId:id,handleDigest:digest,userId:current.userId,providerSessionId:current.providerSessionId,
        issuedAtMs:ms(r.rows[0].issued_at),expiresAtMs:ms(r.rows[0].expires_at)};
      if(!time(binding.expiresAtMs)||binding.expiresAtMs>expiry)throw Error('Invalid expiry');
      const sealed=envelope.seal({binding,accessToken:token,providerExpiresAtMs:expiry});
      if(!sealed)throw Error('Envelope unavailable');
      const e=await query(INSERT,[id,sealed.version,sealed.keyId,sealed.nonce,sealed.ciphertext,sealed.tag]);
      if(!one(e)||e.rows[0].lifecycle_id!==id)throw Error('Envelope insert denied');
      return binding.expiresAtMs;
    });
    const end=now();
    return time(end)&&end>=checked&&time(issued)&&issued>end&&issued<=expiry?{handle:secret,expiresAtMs:issued}:null;
   }catch{return null;}
  },
  // Never return the access token. Re-verify it through the independent provider
  // port and return only a minimal identity, NOT an admin authorization.
  async verifyCurrent(sessionHandle) {
   try {
    if(!handle(sessionHandle))return null;
    const start=now(),digest=hash(sessionHandle);
    if(!time(start))return null;
    const result=await readQuery(LOAD,[digest]);
    if(!one(result))return null;
    const r=result.rows[0],binding={lifecycleId:r.lifecycle_id,handleDigest:digest,userId:r.provider_user_id,
      providerSessionId:r.provider_session_id,issuedAtMs:ms(r.issued_at),expiresAtMs:ms(r.expires_at)};
    const accessToken=envelope.open(binding,{version:r.version,keyId:r.key_id,nonce:r.nonce,ciphertext:r.ciphertext,tag:r.tag});
    if(!accessToken)return null;
    const current=await verifyAccess(accessToken,binding.providerSessionId),end=now();
    if(!time(end)||end<start||end>=binding.expiresAtMs||!valid(current,end)||
      current.userId!==binding.userId||current.providerSessionId!==binding.providerSessionId)return null;
    return {userId:current.userId,providerSessionId:current.providerSessionId,assurance:'aal2',verifiedTotp:true,
      expiresAtMs:Math.min(current.expiresAtMs,binding.expiresAtMs)};
   }catch{return null;}
  },
  async cleanupExpired() {
   try {const r=await cleanupQuery(CLEAN,[]);return Number.isInteger(r?.rowCount)&&r.rowCount>=0&&r.rowCount<=100?r.rowCount:null;}
   catch{return null;}
  }
 });
}
