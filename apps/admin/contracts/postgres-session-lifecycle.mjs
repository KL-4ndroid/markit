// Disposable fixture only. No provider SDK, real credentials, runtime wiring or
// production connection. The query port returns ONLY after SERIALIZABLE commit.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const handle=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
const time=x=>Number.isSafeInteger(x)&&x>=0;
const hash=x=>createHash('sha256').update(x).digest('hex');
const verified=(x,now)=>uuid(x?.userId)&&uuid(x.providerSessionId)&&x.assurance==='aal2'&&x.verifiedTotp===true&&time(x.expiresAtMs)&&x.expiresAtMs>now;
export const FIXTURE_ISSUE=`INSERT INTO admin_fixture.admin_session_handles
  (handle_digest,principal_id,provider_session_id,issued_at,last_seen_at,expires_at,lifecycle_id)
SELECT $1,p.id,$3,statement_timestamp(),statement_timestamp(),
  LEAST(statement_timestamp()+interval '8 hours',to_timestamp($4::double precision/1000)),$5
FROM admin_fixture.principals p JOIN admin_fixture.admin_identity_links l ON l.principal_id=p.id
WHERE l.provider_user_id=$2 AND p.state='active' AND l.revoked_at IS NULL AND l.linked_at<=statement_timestamp()
  AND to_timestamp($4::double precision/1000)>statement_timestamp()
  AND EXISTS (SELECT 1 FROM admin_fixture.admin_role_assignments a
    JOIN admin_fixture.admin_scope_grants g ON g.assignment_id=a.id AND g.role_name=a.role_name
    JOIN admin_fixture.admin_role_capabilities c ON c.role_name=g.role_name AND c.capability=g.capability AND c.scope_kind=g.scope_kind
    WHERE a.principal_id=p.id AND a.revoked_at IS NULL AND a.granted_at<=statement_timestamp()
      AND g.revoked_at IS NULL AND g.granted_at<=statement_timestamp())
ON CONFLICT DO NOTHING RETURNING lifecycle_id,expires_at`;
const END=`WITH revoked AS (
  UPDATE admin_fixture.admin_session_handles SET revoked_at=clock_timestamp()
  WHERE handle_digest=$1 AND lifecycle_id IS NOT NULL AND revoked_at IS NULL RETURNING 1
), discarded AS (
  DELETE FROM admin_fixture.pending_logins WHERE handle_digest=$2 RETURNING 1
)
SELECT (SELECT count(*)::int FROM revoked) AS revoked,(SELECT count(*)::int FROM discarded) AS discarded`;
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
