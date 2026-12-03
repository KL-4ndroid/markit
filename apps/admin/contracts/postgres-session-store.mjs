// Fixed disposable schema; not a production adapter. No connection creation.
// The two query ports must be role-bound trusted server database connections.
import { randomBytes, createHash } from 'node:crypto';
const digest=h=>createHash('sha256').update(h).digest('hex');
const handle=h=>typeof h==='string'&&/^[A-Za-z0-9_-]{43}$/.test(h);
const hash=h=>typeof h==='string'&&/^[0-9a-f]{64}$/.test(h);
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const ms=n=>Number.isSafeInteger(n)&&n>=0;
export function createFixturePendingStore(query) {
  if(typeof query!=='function')throw Error('Store unavailable');
  return Object.freeze({
    async insert(id,row){
      if(!hash(id)||!ms(row?.expiresAtMs))return false;
      const r=await query('SELECT admin_fixture.insert_fixture_pending($1::text,$2::bigint,$3::text,$4::text,$5::text) AS inserted',
        [id,row.expiresAtMs,row.nonce,row.ciphertext,row.tag]);
      return r?.rowCount===1&&r.rows?.length===1&&r.rows[0]?.inserted===true;
    },
    async take(id){
      if(!hash(id))return null;
      // Atomic destructive read: concurrent transactions cannot both get a row.
      const r=await query('SELECT * FROM admin_fixture.take_fixture_pending($1::text)',[id]);
      if(r?.rowCount!==1||r.rows?.length!==1)return null;
      const row=r.rows[0],expiresAtMs=Number(row?.expires_at_ms);
      return ms(expiresAtMs)&&typeof row.nonce==='string'&&typeof row.ciphertext==='string'&&typeof row.tag==='string'
        ?{expiresAtMs,nonce:row.nonce,ciphertext:row.ciphertext,tag:row.tag}:null;
    },
    async cleanupExpired(){
      const r=await query('SELECT admin_fixture.cleanup_fixture_pending() AS removed',[]);
      const n=r?.rows?.[0]?.removed;
      return r?.rowCount===1&&r.rows?.length===1&&Number.isInteger(n)&&n>=0&&n<=100?n:null;
    }
  });
}
export function createFixtureSessionStore(query) {
  if(typeof query!=='function')throw Error('Store unavailable');
  return Object.freeze({
    // Accept only internal verified MFA proof. No product-token exchange.
    // No provider tokens stored here; a future live verification adapter is required.
    async issue(proof){
      if(proof?.status!=='verified_internal'||proof.identity?.assurance!=='aal2'||
         proof.identity.verifiedTotp!==true||!uuid(proof.identity.userId)||
         !uuid(proof.identity.providerSessionId)||!ms(proof.identity.expiresAtMs))return null;
      const secret=randomBytes(32).toString('base64url');
      const result=await query(`INSERT INTO admin_fixture.admin_session_handles
        (handle_digest,principal_id,provider_session_id,issued_at,last_seen_at,expires_at)
        SELECT $1,p.id,$3,statement_timestamp(),statement_timestamp(),
          LEAST(statement_timestamp()+interval '8 hours',to_timestamp($4::double precision/1000))
        FROM admin_fixture.principals p
        WHERE p.id=$2 AND p.state='active' AND to_timestamp($4::double precision/1000)>statement_timestamp()
        ON CONFLICT DO NOTHING RETURNING expires_at`,
        [digest(secret),proof.identity.userId,proof.identity.providerSessionId,proof.identity.expiresAtMs]);
      return result.rowCount===1?{handle:secret,expiresAtMs:result.rows[0].expires_at.getTime()}:null;
    },
    // Local candidate only. This is not sufficient to authorize an API call.
    async touch(secret){
      if(!handle(secret))return null;
      const result=await query(`UPDATE admin_fixture.admin_session_handles s
        SET last_seen_at=statement_timestamp()
        FROM admin_fixture.principals p
        WHERE s.handle_digest=$1 AND p.id=s.principal_id AND p.state='active'
          AND s.revoked_at IS NULL AND s.expires_at>statement_timestamp()
          AND s.last_seen_at>statement_timestamp()-interval '30 minutes'
          AND s.last_seen_at<=statement_timestamp()
        RETURNING s.principal_id,s.provider_session_id,s.issued_at,s.last_seen_at,s.expires_at`,[digest(secret)]);
      if(result.rowCount!==1)return null;
      const r=result.rows[0];
      return {principalId:r.principal_id,providerSessionId:r.provider_session_id,
        issuedAtMs:r.issued_at.getTime(),lastSeenAtMs:r.last_seen_at.getTime(),expiresAtMs:r.expires_at.getTime()};
    },
    async revoke(secret){
      if(!handle(secret))return false;
      const r=await query(`UPDATE admin_fixture.admin_session_handles SET revoked_at=statement_timestamp()
        WHERE handle_digest=$1 AND revoked_at IS NULL`,[digest(secret)]);
      return r.rowCount===1;
    }
  });
}
