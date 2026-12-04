// Actual disposable PostgreSQL only, after earlier session/RBAC rehearsals.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { createFixtureSessionLifecycle } from '../postgres-session-lifecycle.mjs';
import { createFixtureRbacReader } from '../postgres-rbac-reader.mjs';
import { createAuthTransport } from '../auth-transport.mjs';
const socket=process.argv[2];
assert.ok(socket&&/^\/tmp\/stallight-admin-socket-[A-Za-z0-9]+$/.test(socket),'Expected isolated fixture socket');
const config={host:socket,port:5432,user:'postgres',database:'admin_fixture_db',max:6,connectionTimeoutMillis:5000,statement_timeout:10000};
const a=new pg.Pool(config),b=new pg.Pool(config);
const roles=new Set(['fixture_lifecycle_writer','fixture_rbac_reader','fixture_session_store','fixture_product_user','fixture_login_store']);
const queryFor=(pool,role)=>async(sql,values=[])=>{
  assert.ok(role===null||roles.has(role));const c=await pool.connect();
  try{await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');if(role!==null)await c.query('SET LOCAL ROLE '+role);const r=await c.query(sql,values);await c.query('COMMIT');return r;}
  catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
};
const owner=queryFor(a,null),writer=queryFor(a,'fixture_lifecycle_writer'),other=queryFor(b,'fixture_lifecycle_writer');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const P=id(201),U=id(202),S=id(203),A=id(204),G=id(205),H='x'.repeat(43),hash=x=>createHash('sha256').update(x).digest('hex');
const identity=(s=S,extra={})=>({userId:U,providerSessionId:s,assurance:'aal2',verifiedTotp:true,expiresAtMs:Date.now()+600000,...extra});
const proof=(s=S)=>({status:'verified_internal',identity:identity(s)});
const make=q=>createFixtureSessionLifecycle({query:q,verifyIdentity:async p=>identity(p.identity.providerSessionId),now:Date.now});
const api=make(writer),api2=make(other),reader=createFixtureRbacReader({query:queryFor(b,'fixture_rbac_reader'),now:Date.now});
const audit=async handle=>(await owner(`SELECT a.event_kind FROM admin_fixture.admin_lifecycle_audit a JOIN admin_fixture.admin_session_handles s ON s.lifecycle_id=a.lifecycle_id WHERE s.handle_digest=$1 ORDER BY a.event_kind`,[hash(handle)])).rows.map(r=>r.event_kind);
const active=async (handle,s=S)=>reader({sessionHandle:handle,identity:identity(s)});
const disable=()=>owner("UPDATE admin_fixture.principals SET state='inactive' WHERE id=$1",[P]);
const enable=()=>owner("UPDATE admin_fixture.principals SET state='active' WHERE id=$1",[P]);
try{
  await owner("INSERT INTO admin_fixture.principals(id,state) VALUES ($1,'active')",[P]);
  assert.equal(await api.issueSession(proof()),null);
  await owner('INSERT INTO admin_fixture.admin_identity_links(principal_id,provider_user_id) VALUES($1,$2)',[P,U]);
  assert.equal(await api.issueSession(proof()),null);
  await owner("INSERT INTO admin_fixture.admin_role_assignments(id,principal_id,role_name) VALUES($1,$2,'ops')",[A,P]);
  assert.equal(await api.issueSession(proof()),null);
  await owner("INSERT INTO admin_fixture.admin_scope_grants(id,assignment_id,role_name,capability,scope_kind,scope_id) VALUES($1,$2,'ops','overview.read','platform','')",[G,A]);
  const issueSql='SELECT * FROM admin_fixture.issue_fixture_lifecycle($1,$2,$3,$4,$5)';
  const args=[hash(H),U,id(299),Date.now()+600000,id(298)];
  for(const [index,bad] of [[0,null],[0,'invalid'],[1,null],[2,null],[3,null],[3,0],[3,253402300800000],[4,null],[1,id(297)]]){
    const invalid=[...args];invalid[index]=bad;
    assert.equal((await writer(issueSql,invalid)).rowCount,0);
  }
  await assert.rejects(writer('INSERT INTO admin_fixture.admin_session_handles(handle_digest) VALUES($1)',[hash(H)]),{code:'42501'});
  await assert.rejects(writer('SELECT * FROM admin_fixture.admin_session_handles'),{code:'42501'});
  await assert.rejects(writer('SELECT * FROM admin_fixture.admin_scope_grants'),{code:'42501'});
  for(const role of ['fixture_rbac_reader','fixture_product_user','fixture_login_store','fixture_session_store'])
    await assert.rejects(queryFor(a,role)(issueSql,args),{code:'42501'});
  const results=await Promise.all(Array.from({length:8},(_,i)=>(i%2?api:api2).issueSession(proof())));
  assert.equal(results.filter(Boolean).length,1,'one issue per provider session, even across pools');
  const first=results.find(Boolean);assert.ok(first);assert.equal((await active(first.handle)).principalId,P);
  assert.deepEqual(await audit(first.handle),['issued']);assert.equal(await api.issueSession(proof()),null);
  console.log('PASS mapped issuance requires explicit grant, 8 parallel issuers, durable audit, replay denial');
  // Force audit INSERT failure. Both issue and revoke must roll back, including
  // pending discard. Restore the fixture privilege in finally.
  await owner(`INSERT INTO admin_fixture.pending_logins(handle_digest,expires_at_ms,nonce,ciphertext,tag) VALUES($1,$2,$3,$4,$5)`,[hash(H),Date.now()+300000,'n'.repeat(16),'fixture','t'.repeat(22)]);
  // Direct SQL callers cannot mutate state on malformed handles.
  assert.equal((await writer('SELECT * FROM admin_fixture.end_fixture_lifecycle($1,$2)',[hash(first.handle),'invalid'])).rowCount,0);
  assert.equal((await writer('SELECT * FROM admin_fixture.end_fixture_lifecycle($1,$2)',['invalid',hash(H)])).rowCount,0);
  assert.ok(await active(first.handle));
  assert.equal((await owner('SELECT count(*)::int AS n FROM admin_fixture.pending_logins WHERE handle_digest=$1',[hash(H)])).rows[0].n,1);
  const lifecycleId=(await owner('SELECT lifecycle_id FROM admin_fixture.admin_session_handles WHERE handle_digest=$1',[hash(first.handle)])).rows[0].lifecycle_id;
  await assert.rejects(writer("INSERT INTO admin_fixture.admin_lifecycle_audit VALUES($1,$2,'revoked',clock_timestamp())",[lifecycleId,P]),{code:'42501'});
  await assert.rejects(writer('UPDATE admin_fixture.admin_session_handles SET revoked_at=clock_timestamp() WHERE handle_digest=$1',[hash(first.handle)]),{code:'42501'});
  await assert.rejects(writer('DELETE FROM admin_fixture.pending_logins WHERE handle_digest=$1',[hash(H)]),{code:'42501'});
  const wrongIsolation=await a.connect();
  try{
    await wrongIsolation.query('BEGIN');await wrongIsolation.query('SET LOCAL ROLE fixture_lifecycle_writer');
    await assert.rejects(wrongIsolation.query('SELECT * FROM admin_fixture.end_fixture_lifecycle($1,$2)',[hash(first.handle),hash(H)]),{code:'25000'});
  }finally{await wrongIsolation.query('ROLLBACK');wrongIsolation.release();}
  assert.ok(await active(first.handle));
  await owner('REVOKE INSERT ON admin_fixture.admin_lifecycle_audit FROM fixture_lifecycle_audit_executor');
  try{
    assert.equal(await api.issueSession(proof(id(206))),null);
    assert.equal((await owner('SELECT count(*)::int AS n FROM admin_fixture.admin_session_handles WHERE provider_session_id=$1',[id(206)])).rows[0].n,0);
    assert.equal(await api.endSession({sessionHandle:first.handle,pendingHandle:H}),false);
    assert.ok(await active(first.handle));
    assert.equal((await owner('SELECT count(*)::int AS n FROM admin_fixture.pending_logins WHERE handle_digest=$1',[hash(H)])).rows[0].n,1);
    assert.deepEqual(await audit(first.handle),['issued']);
  }finally{await owner('GRANT INSERT ON admin_fixture.admin_lifecycle_audit TO fixture_lifecycle_audit_executor');}
  // Real transport uses the committed lifecycle and synthetic identity/quota
  // ports. This is not mounted and no real credentials are submitted.
  const endpoint=createAuthTransport({origin:'https://admin.example.invalid',now:Date.now,
    flow:{begin:async()=>({status:'denied'}),prepare:async()=>({status:'denied'}),complete:async()=>({status:'denied'})},
    takeQuota:async()=>true,issueSession:api.issueSession,endSession:api.endSession});
  const logout=await endpoint(new Request('https://admin.example.invalid/api/admin/v1/auth',{method:'POST',headers:{origin:'https://admin.example.invalid','x-stallight-admin-request':'1','content-type':'application/json',cookie:'__Host-stallight-admin-session='+first.handle+'; __Host-stallight-admin-pending='+H},body:JSON.stringify({action:'logout'})}));
  assert.equal(logout.status,200);assert.deepEqual(await logout.json(),{status:'signed_out'});
  assert.equal(await active(first.handle),null);assert.deepEqual(await audit(first.handle),['issued','revoked']);
  assert.equal((await owner('SELECT count(*)::int AS n FROM admin_fixture.pending_logins WHERE handle_digest=$1',[hash(H)])).rows[0].n,0);
  assert.equal(await api2.endSession({sessionHandle:first.handle,pendingHandle:H}),true);
  assert.deepEqual(await audit(first.handle),['issued','revoked']);
  assert.equal(await api.issueSession(proof()),null);
  console.log('PASS audit failure rollback, HTTP logout + pending discard, idempotent revoke and no replay');
  const second=await api.issueSession(proof(id(207)));assert.ok(second);
  await disable();assert.equal(await active(second.handle,id(207)),null);
  await enable();assert.equal(await active(second.handle,id(207)),null);assert.deepEqual(await audit(second.handle),['issued','revoked']);
  await assert.rejects(owner('UPDATE admin_fixture.admin_session_handles SET revoked_at=NULL WHERE handle_digest=$1',[hash(second.handle)]),{code:'23514'});
  // Race issue against a committed disable. Retry maintenance only on a
  // serialization error, using a new owner transaction. The winning issue,
  // if any, must remain revoked after reactivation.
  const race=await Promise.allSettled([api2.issueSession(proof(id(210))),disable()]);
  if(race[1].status==='rejected'){assert.equal(race[1].reason.code,'40001');await disable();}
  await enable();
  assert.equal((await owner('SELECT count(*)::int AS n FROM admin_fixture.admin_session_handles WHERE principal_id=$1 AND revoked_at IS NULL',[P])).rows[0].n,0);
  if(race[0].status==='fulfilled'&&race[0].value)assert.equal(await active(race[0].value.handle,id(210)),null);
  // The actual transport completion path projects only its status and opaque
  // cookie, backed by the committed mapped session and audit fixture.
  const completion=createAuthTransport({origin:'https://admin.example.invalid',now:Date.now,
    flow:{begin:async()=>({status:'denied'}),prepare:async()=>({status:'denied'}),complete:async()=>proof(id(208))},
    takeQuota:async()=>true,issueSession:api.issueSession,endSession:api.endSession});
  const completed=await completion(new Request('https://admin.example.invalid/api/admin/v1/auth',{method:'POST',headers:{origin:'https://admin.example.invalid','x-stallight-admin-request':'1','content-type':'application/json',cookie:'__Host-stallight-admin-pending='+H},body:JSON.stringify({action:'complete',code:'012345'})}));
  assert.equal(completed.status,200);assert.deepEqual(await completed.json(),{status:'signed_in'});
  const sessionCookie=completed.headers.getSetCookie().find(c=>c.startsWith('__Host-stallight-admin-session='));
  const third={handle:sessionCookie?.split(';')[0].split('=')[1]};assert.ok(await active(third.handle,id(208)));
  assert.deepEqual(await audit(third.handle),['issued']);
  await owner('UPDATE admin_fixture.admin_identity_links SET revoked_at=statement_timestamp() WHERE principal_id=$1',[P]);
  assert.equal(await active(third.handle,id(208)),null);assert.deepEqual(await audit(third.handle),['issued','revoked']);
  await assert.rejects(owner('UPDATE admin_fixture.admin_identity_links SET revoked_at=NULL WHERE principal_id=$1',[P]),{code:'23514'});
  assert.equal(await api.issueSession(proof(id(209))),null);
  console.log('PASS disable/issue race, principal reactivation, synthetic HTTP completion and irreversible identity link revocation');
  for(const sql of ['SELECT * FROM admin_fixture.pending_logins','SELECT * FROM admin_fixture.admin_lifecycle_audit','UPDATE admin_fixture.admin_role_assignments SET revoked_at=NULL','DELETE FROM admin_fixture.admin_session_handles','UPDATE admin_fixture.principals SET state=\'active\''])await assert.rejects(writer(sql),{code:'42501'});
  await assert.rejects(queryFor(a,'fixture_session_store')('UPDATE admin_fixture.admin_session_handles SET revoked_at=NULL'),{code:'42501'});
  await assert.rejects(queryFor(a,'fixture_product_user')('SELECT * FROM admin_fixture.admin_lifecycle_audit'),{code:'42501'});
  for(const role of ['fixture_rbac_reader','fixture_product_user','fixture_login_store','fixture_session_store']){
    await assert.rejects(queryFor(a,role)('SELECT * FROM admin_fixture.end_fixture_lifecycle(NULL,NULL)'),{code:'42501'});
  }
  const boundary=(await owner(`SELECT
    pg_has_role('fixture_lifecycle_writer','fixture_lifecycle_revoke_executor','MEMBER') AS revoke_member,
    pg_has_role('fixture_lifecycle_writer','fixture_lifecycle_audit_executor','MEMBER') AS audit_member,
    pg_has_role('fixture_lifecycle_writer','fixture_lifecycle_audit_owner','MEMBER') AS owner_member,
    has_column_privilege('fixture_lifecycle_writer','admin_fixture.admin_session_handles','revoked_at','UPDATE') AS direct_revoke,
    has_table_privilege('fixture_lifecycle_writer','admin_fixture.pending_logins','DELETE') AS direct_discard,
    has_table_privilege('fixture_lifecycle_writer','admin_fixture.admin_lifecycle_audit','INSERT') AS direct_audit,
    has_schema_privilege('fixture_lifecycle_writer','admin_fixture','CREATE') AS schema_create`)).rows[0];
  assert.ok(Object.values(boundary).every(v=>v===false));
  assert.deepEqual((await owner("SELECT pg_get_userbyid(relowner) AS owner,relrowsecurity AS rls,relforcerowsecurity AS forced FROM pg_class WHERE oid='admin_fixture.admin_lifecycle_audit'::regclass")).rows[0],{owner:'fixture_lifecycle_audit_owner',rls:true,forced:true});
  for(const [signature,executor] of [['admin_fixture.end_fixture_lifecycle(text,text)','fixture_lifecycle_revoke_executor'],['admin_fixture.append_lifecycle_audit()','fixture_lifecycle_audit_executor']]){
    const meta=(await owner(`SELECT pg_get_userbyid(p.proowner) AS owner,p.prosecdef AS definer,p.proconfig AS config,
      EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute
      FROM pg_proc p WHERE p.oid=$1::regprocedure`,[signature])).rows[0];
    assert.deepEqual(meta,{owner:executor,definer:true,config:['search_path=pg_catalog, pg_temp'],public_execute:false});
  }
  const roleFlags=await owner("SELECT rolcanlogin,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolreplication FROM pg_roles WHERE rolname IN ('fixture_lifecycle_revoke_executor','fixture_lifecycle_audit_executor','fixture_lifecycle_audit_owner')");
  assert.equal(roleFlags.rowCount,3);assert.ok(roleFlags.rows.every(row=>Object.values(row).every(v=>v===false)));
  console.log('PASS lifecycle fixed logout, direct revoke/discard/audit denial, forced RLS, nonowner executors and cross-role isolation');
}finally{await Promise.all([a.end(),b.end()]);}
