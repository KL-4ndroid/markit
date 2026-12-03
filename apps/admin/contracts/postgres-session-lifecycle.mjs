// Disposable fixture only. No provider SDK, real credentials, runtime wiring or
// production connection. The query port returns ONLY after SERIALIZABLE commit.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const handle=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
const time=x=>Number.isSafeInteger(x)&&x>=0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const verified=(x,now)=>uuid(x?.userId)&&uuid(x.providerSessionId)&&x.assurance==='aal2'&&x.verifiedTotp===true&&time(x.expiresAtMs)&&x.expiresAtMs>now;
export const FIXTURE_ISSUE='SELECT lifecycle_id,expires_at,issued_at FROM admin_fixture.issue_fixture_lifecycle($1::text,$2::uuid,$3::uuid,$4::bigint,$5::uuid)';
const END='SELECT revoked,discarded FROM admin_fixture.end_fixture_lifecycle($1::text,$2::text)';
const one=r=>r?.rowCount===1&&Array.isArray(r.rows)&&r.rows.length===1;
export function createFixtureSessionLifecycle({query,verifyIdentity,now}) {
  if([query,verifyIdentity,now].some(f=>typeof f!=='function'))throw Error('Session lifecycle unavailable');
  return Object.freeze({
    async issueSession(proof){
      try{
        const start=now();
        if(!time(start)||proof?.status!=='verified_internal'||!verified(proof.identity,start))return null;
        // This server port independently verifies provider identity and current
        // session/factor state; it must not merely echo the supplied proof.
        const current=await verifyIdentity(proof);
        const checked=now();
        if(!time(checked)||checked<start||!verified(current,checked)||!verified(proof.identity,checked)||
          current.userId!==proof.identity.userId||current.providerSessionId!==proof.identity.providerSessionId)return null;
        const expires=Math.min(current.expiresAtMs,proof.identity.expiresAtMs,checked+28800000);
        const secret=randomBytes(32).toString('base64url'),id=randomUUID();
        const result=await query(FIXTURE_ISSUE,[hash(secret),current.userId,current.providerSessionId,expires,id]);
        const end=now(),row=result?.rows?.[0],expiry=row?.expires_at instanceof Date?row.expires_at.getTime():NaN;
        if(!one(result)||row.lifecycle_id!==id||!time(end)||end<checked||!time(expiry)||expiry<=end||expiry>expires)return null;
        return {handle:secret,expiresAtMs:expiry};
      }catch{return null;}
    },
    async endSession(input){
      try{
        if(!input||typeof input!=='object'||!Object.hasOwn(input,'sessionHandle')||!Object.hasOwn(input,'pendingHandle'))return false;
        const {sessionHandle,pendingHandle}=input;
        if((sessionHandle!==null&&!handle(sessionHandle))||(pendingHandle!==null&&!handle(pendingHandle)))return false;
        const result=await query(END,[sessionHandle===null?null:hash(sessionHandle),pendingHandle===null?null:hash(pendingHandle)]);
        const r=result?.rows?.[0];
        // Absent/already revoked is an idempotent successful local logout.
        return one(result)&&[0,1].includes(r.revoked)&&[0,1].includes(r.discarded);
      }catch{return false;}
    }
  });
}
