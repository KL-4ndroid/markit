// Isolated PostgreSQL 17 test. Trusted ingress is synthetic, not an edge proof.
import assert from 'node:assert/strict';
import pg from 'pg';
import {createHash} from 'node:crypto';
import {createFixtureSessionLifecycle} from '../postgres-session-lifecycle.mjs';
import {createFixtureAuthQuota} from '../postgres-auth-quota.mjs';
import {createFixtureLogoutReserve} from '../postgres-logout-reserve.mjs';
import {createAuthTransport} from '../auth-transport.mjs';
const socket=process.argv[2];
assert.ok(socket&&/^\/tmp\/stallight-admin-socket-[A-Za-z0-9]+$/.test(socket));
const pool=new pg.Pool({host:socket,port:5432,user:'postgres',database:'admin_fixture_db',max:6,connectionTimeoutMillis:5000,statement_timeout:10000});
const roles=new Set(['fixture_lifecycle_writer','fixture_logout_lookup','fixture_quota_store','fixture_product_user']);
const queryFor=(role,serial=false)=>async(sql,values=[])=>{
  assert.ok(role===null||roles.has(role));const c=await pool.connect();
  try{await c.query(serial?'BEGIN ISOLATION LEVEL SERIALIZABLE':'BEGIN');
    if(role!==null)await c.query('SET LOCAL ROLE '+role);const r=await c.query(sql,values);await c.query('COMMIT');return r;}
  catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
};
const owner=queryFor(null,true),lookup=queryFor('fixture_logout_lookup'),quota=createFixtureAuthQuota(queryFor('fixture_quota_store'));
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const P=id(401),U=id(402),A=id(403),G=id(404),H='h'.repeat(43);
const identity=s=>({userId:U,providerSessionId:s,assurance:'aal2',verifiedTotp:true,expiresAtMs:Date.now()+600000});
const lifecycle=createFixtureSessionLifecycle({query:queryFor('fixture_lifecycle_writer',true),verifyIdentity:async p=>identity(p.identity.providerSessionId),now:Date.now});
const hash=x=>createHash('sha256').update(x).digest('hex'),origin='https://admin.example.invalid';
const issue=async n=>{const result=await lifecycle.issueSession({status:'verified_internal',identity:identity(id(n))});assert.ok(result);return result.handle;};
const usage=async()=>(await owner("SELECT used FROM admin_fixture.auth_quota_buckets WHERE bucket='logout_reserve'")).rows[0].used;
const revoked=async h=>(await owner('SELECT revoked_at FROM admin_fixture.admin_session_handles WHERE handle_digest=$1',[hash(h)])).rows[0].revoked_at;
const req=(h,p=null,action='logout')=>new Request(origin+'/api/admin/v1/auth',{method:'POST',
  headers:{origin,'x-stallight-admin-request':'1','content-type':'application/json',
    cookie:[h?'__Host-stallight-admin-session='+h:'',p?'__Host-stallight-admin-pending='+p:''].filter(Boolean).join('; ')},body:JSON.stringify({action})});
try{
  await owner("INSERT INTO admin_fixture.principals(id,state) VALUES($1,'active')",[P]);
  await owner('INSERT INTO admin_fixture.admin_identity_links(principal_id,provider_user_id) VALUES($1,$2)',[P,U]);
  await owner("INSERT INTO admin_fixture.admin_role_assignments(id,principal_id,role_name) VALUES($1,$2,'ops')",[A,P]);
  await owner("INSERT INTO admin_fixture.admin_scope_grants(id,assignment_id,role_name,capability,scope_kind,scope_id) VALUES($1,$2,'ops','overview.read','platform','')",[G,A]);
  const first=await issue(405),second=await issue(406);
  const checkSql='SELECT admin_fixture.lookup_fixture_logout($1,$2) AS actionable';
  const check=async(a,b)=>(await lookup(checkSql,[a,b])).rows[0].actionable;
  assert.equal(await check(hash(first),null),true);assert.equal(await check(null,null),false);
  assert.equal(await check('0'.repeat(64),null),false);assert.equal(await check(hash(first),'invalid'),null);
  assert.equal(await check('invalid',null),null);
  await owner('INSERT INTO admin_fixture.pending_logins(handle_digest,expires_at_ms,nonce,ciphertext,tag) VALUES($1,$2,$3,$4,$5)',[hash(H),Date.now()-1000,'n'.repeat(16),'fixture','t'.repeat(22)]);
  assert.equal(await check(null,hash(H)),false);
  await owner('UPDATE admin_fixture.pending_logins SET expires_at_ms=$2 WHERE handle_digest=$1',[hash(H),Date.now()+300000]);
  assert.equal(await check(null,hash(H)),true);
  await owner('DELETE FROM admin_fixture.pending_logins WHERE handle_digest=$1',[hash(H)]);
  for(const role of ['fixture_lifecycle_writer','fixture_quota_store','fixture_product_user'])
    await assert.rejects(queryFor(role)(checkSql,[hash(first),null]),{code:'42501'});
  for(const sql of ['SELECT handle_digest FROM admin_fixture.admin_session_handles','SELECT handle_digest,expires_at_ms FROM admin_fixture.pending_logins'])
    await assert.rejects(lookup(sql),{code:'42501'});
  const meta=(await owner(`SELECT pg_get_userbyid(p.proowner) AS owner,p.prosecdef AS definer,p.proconfig AS config,
   EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute
   FROM pg_proc p WHERE p.oid='admin_fixture.lookup_fixture_logout(text,text)'::regprocedure`)).rows[0];
  assert.deepEqual(meta,{owner:'fixture_logout_lookup_executor',definer:true,config:['search_path=pg_catalog, pg_temp'],public_execute:false});
  const grants=(await owner("SELECT pg_has_role('fixture_logout_lookup','fixture_logout_lookup_executor','MEMBER') AS member,has_any_column_privilege('fixture_logout_lookup','admin_fixture.admin_session_handles','SELECT,INSERT,UPDATE,REFERENCES') AS session_cols,has_any_column_privilege('fixture_logout_lookup','admin_fixture.pending_logins','SELECT,INSERT,UPDATE,REFERENCES') AS pending_cols,has_schema_privilege('fixture_logout_lookup','admin_fixture','CREATE') AS schema_create")).rows[0];
  assert.ok(Object.values(grants).every(v=>v===false));
  console.log('PASS fixed boolean logout lookup, no direct digest scans, malformed and expired pending denial, cross-role isolation');
  await owner("UPDATE admin_fixture.auth_quota_buckets SET used=max_hits,window_started_at=clock_timestamp() WHERE bucket IN ('ingress','logout')");
  await owner("UPDATE admin_fixture.auth_quota_buckets SET used=0,window_started_at=NULL WHERE bucket='logout_reserve'");
  const reserve=createFixtureLogoutReserve({admit:async()=>true,query:lookup,takeQuota:quota});
  const endpoint=createAuthTransport({origin,now:Date.now,takeQuota:quota,reserveLogout:reserve,
    flow:{begin:async()=>{throw Error('unexpected provider');},prepare:async()=>null,complete:async()=>null},
    issueSession:async()=>null,endSession:lifecycle.endSession});
  const unknown=await endpoint(req('z'.repeat(43)));assert.equal(unknown.status,429);assert.equal(await usage(),0);
  const r=await endpoint(req(first));assert.equal(r.status,200);assert.ok(await revoked(first));assert.equal(await usage(),1);
  const replay=await endpoint(req(first));assert.equal(replay.status,429);assert.equal(await usage(),1);
  await owner("UPDATE admin_fixture.auth_quota_buckets SET used=0,window_started_at=NULL WHERE bucket='ingress'");
  await owner(`INSERT INTO admin_fixture.pending_logins(handle_digest,expires_at_ms,nonce,ciphertext,tag)
    VALUES($1,$2,$3,$4,$5)`,[hash(H),Date.now()+300000,'n'.repeat(16),'fixture','t'.repeat(22)]);
  assert.equal((await endpoint(req(second,H))).status,200);assert.ok(await revoked(second));assert.equal(await usage(),2);
  assert.equal((await owner('SELECT count(*)::int AS n FROM admin_fixture.pending_logins WHERE handle_digest=$1',[hash(H)])).rows[0].n,0);
  assert.equal((await owner("SELECT count(*)::int AS n FROM admin_fixture.admin_lifecycle_audit WHERE principal_id=$1 AND event_kind='revoked'",[P])).rows[0].n,2);
  console.log('PASS reserved local logout despite exhausted ingress/ordinary quota, unknown/revoked handle cannot consume reserve, durable audit');
  const third=await issue(407);
  await owner("UPDATE admin_fixture.auth_quota_buckets SET used=max_hits,window_started_at=clock_timestamp() WHERE bucket='logout_reserve'");
  const denied=await endpoint(req(third));assert.equal(denied.status,429);assert.equal(denied.headers.get('set-cookie'),null);assert.equal(await revoked(third),null);
  await owner("UPDATE admin_fixture.auth_quota_buckets SET used=0,window_started_at=NULL WHERE bucket='logout_reserve'");
  await owner('REVOKE INSERT ON admin_fixture.admin_lifecycle_audit FROM fixture_lifecycle_audit_executor');
  try{const fail=await endpoint(req(third));assert.equal(fail.status,503);assert.equal(fail.headers.get('set-cookie'),null);assert.equal(await revoked(third),null);}
  finally{await owner('GRANT INSERT ON admin_fixture.admin_lifecycle_audit TO fixture_lifecycle_audit_executor');}
  for(const sql of ['SELECT ciphertext FROM admin_fixture.pending_logins','SELECT provider_session_id FROM admin_fixture.admin_session_handles',
    'UPDATE admin_fixture.admin_session_handles SET revoked_at=clock_timestamp()','SELECT * FROM admin_fixture.auth_quota_buckets'])
    await assert.rejects(lookup(sql),{code:'42501'});
  await assert.rejects(queryFor('fixture_product_user')('SELECT handle_digest FROM admin_fixture.admin_session_handles'),{code:'42501'});
  console.log('PASS reserve exhaustion, failed revoke keeps cookies, restricted lookup role');
}finally{await pool.end();}
