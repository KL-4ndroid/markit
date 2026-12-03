// Actual database rehearsal. Use only the CI container's isolated Unix socket.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { createFixtureRbacReader } from '../postgres-rbac-reader.mjs';
import { evaluateReadPolicy } from '../read-policy.mjs';
import { createReadBoundary } from '../read-boundary.mjs';
const socket=process.argv[2];
assert.ok(socket&&/^\/tmp\/stallight-admin-socket-[A-Za-z0-9]+$/.test(socket),'Expected isolated fixture socket');
const config={host:socket,port:5432,user:'postgres',database:'admin_fixture_db',max:6,connectionTimeoutMillis:5000,statement_timeout:10000};
const a=new pg.Pool(config), b=new pg.Pool(config);
const owner=(sql,values=[])=>a.query(sql,values);
const roles=new Set(['fixture_rbac_reader','fixture_product_user','fixture_login_store','fixture_session_store','fixture_quota_store']);
const queryFor=(pool,role)=>async(sql,values=[])=>{
  assert.ok(roles.has(role));
  const client=await pool.connect();
  try{await client.query('BEGIN');await client.query('SET LOCAL ROLE '+role);const result=await client.query(sql,values);await client.query('COMMIT');return result;}
  catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
};
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const P=id(101), U=id(102), S=id(103), OTHER=id(104), A=id(105), F=id(106), R=id(107), A2=id(108), P2=id(109);
const H='r'.repeat(43), H2='s'.repeat(43), H3='t'.repeat(43), hash=x=>createHash('sha256').update(x).digest('hex');
const identity=overrides=>({userId:U,providerSessionId:S,assurance:'aal2',verifiedTotp:true,expiresAtMs:Date.now()+600000,...overrides});
const reader=createFixtureRbacReader({query:queryFor(a,'fixture_rbac_reader'),now:Date.now});
const reader2=createFixtureRbacReader({query:queryFor(b,'fixture_rbac_reader'),now:Date.now});
const load=(overrides={},sessionHandle=H)=>reader({sessionHandle,identity:identity(overrides)});
const overview={capability:'overview.read',scope:{kind:'platform'}};
const member={capability:'member.read_minimal',scope:{kind:'account',id:'fixture-account-a'}};
const billing={capability:'billing.read_summary',scope:{kind:'owner',id:'fixture-owner-a'}};
const allowed=(s,r=overview)=>evaluateReadPolicy(s,r,Date.now()).allowed;
const assign=(assignment,principal,role)=>owner('INSERT INTO admin_fixture.admin_role_assignments(id,principal_id,role_name) VALUES ($1,$2,$3)',[assignment,principal,role]);
const grant=(grantId,assignment,role,cap,kind,scope)=>owner('INSERT INTO admin_fixture.admin_scope_grants(id,assignment_id,role_name,capability,scope_kind,scope_id) VALUES ($1,$2,$3,$4,$5,$6)',[grantId,assignment,role,cap,kind,scope]);
const revokeGrant=grantId=>owner('UPDATE admin_fixture.admin_scope_grants SET revoked_at=statement_timestamp() WHERE id=$1',[grantId]);
const revokeRole=assignment=>owner('UPDATE admin_fixture.admin_role_assignments SET revoked_at=statement_timestamp() WHERE id=$1',[assignment]);
try{
  assert.equal((await owner('SELECT count(*)::int AS n FROM admin_fixture.admin_role_capabilities')).rows[0].n,21);
  assert.deepEqual((await owner("SELECT rolcanlogin,rolbypassrls,rolsuper FROM pg_roles WHERE rolname='fixture_rbac_reader'")).rows[0],{rolcanlogin:false,rolbypassrls:false,rolsuper:false});
  const tables=['admin_identity_links','admin_role_capabilities','admin_role_assignments','admin_scope_grants'];
  for(const table of tables){
    assert.equal((await owner('SELECT relrowsecurity FROM pg_class WHERE oid=$1::regclass',['admin_fixture.'+table])).rows[0].relrowsecurity,true);
    for(const role of ['fixture_product_user','fixture_login_store','fixture_session_store','fixture_quota_store'])
      await assert.rejects(queryFor(a,role)('SELECT * FROM admin_fixture.'+table),{code:'42501'});
  }
  await owner("INSERT INTO admin_fixture.principals(id,state) VALUES ($1,'active'),($2,'active')",[P,P2]);
  await owner('INSERT INTO admin_fixture.admin_identity_links(principal_id,provider_user_id) VALUES ($1,$2),($3,$4)',[P,U,P2,OTHER]);
  // Fixture session seeded independently of identity mapping. Existing session
  // issuer still assumes same UUID; that issuer must be revised in a later slice.
  await owner(`INSERT INTO admin_fixture.admin_session_handles(handle_digest,principal_id,provider_session_id,issued_at,last_seen_at,expires_at)
    VALUES ($1,$2,$3,statement_timestamp()-interval '1 minute',statement_timestamp()-interval '1 second',statement_timestamp()+interval '30 minutes'),
      ($4,$5,$3,statement_timestamp()-interval '1 minute',statement_timestamp()-interval '1 second',statement_timestamp()+interval '30 minutes')`,[hash(H),P,S,hash(H2),P2]);
  assert.equal(await load(),null,'Valid identity and local session do not create roles');
  await assign(A,P,'ops');
  assert.equal(await load(),null,'Role alone does not grant capability');
  await grant(id(110),A,'ops','overview.read','platform','');
  await grant(id(111),A,'ops','member.read_minimal','account','fixture-account-a');
  await assign(F,P,'finance');
  await grant(id(112),F,'finance','billing.read_summary','owner','fixture-owner-a');
  const snap=await load();assert.ok(snap);assert.notEqual(snap.principalId,U);assert.equal(snap.principalId,P);
  assert.equal(allowed(snap),true);assert.equal(allowed(snap,member),true);assert.equal(allowed(snap,billing),true);
  assert.equal(allowed(snap,{...member,scope:{kind:'account',id:'fixture-account-b'}}),false);
  assert.equal(allowed(snap,{...billing,scope:{kind:'owner',id:'fixture-owner-b'}}),false);
  assert.equal(allowed(snap,{capability:'audit.read',scope:{kind:'platform'}}),false);
  assert.equal(await load({userId:OTHER}),null);assert.equal(await load({providerSessionId:id(199)}),null);
  assert.equal(await load({},H2),null);assert.equal(await load({assurance:'aal1'}),null);
  assert.ok(!JSON.stringify(snap).includes(H));assert.ok(!JSON.stringify(snap).includes(U));
  console.log('PASS persistent identity separation, session binding, explicit role and exact-scope grants');

  await assert.rejects(assign(R,P,'owner'),{code:'23514'});
  await assert.rejects(assign(R,P,'ops'),{code:'23505'});
  await assert.rejects(grant(id(113),A,'finance','price.read','platform',''),{code:'23503'});
  await assert.rejects(grant(id(113),A,'ops','billing.refund','platform',''),{code:'23503'});
  await assert.rejects(grant(id(113),A,'ops','member.read_minimal','account','all'),{code:'23514'});
  await assert.rejects(grant(id(113),A,'ops','overview.read','platform','all'),{code:'23514'});
  await assert.rejects(grant(id(113),A,'ops','overview.read','platform',''),{code:'23505'});
  const q=queryFor(a,'fixture_rbac_reader');
  const call='SELECT * FROM admin_fixture.load_fixture_rbac($1,$2,$3,$4)';
  const args=[hash(H),U,S,Date.now()+600000];
  const exact=await q(call,args);assert.equal(exact.rowCount,1);assert.equal(exact.rows[0].principal_id,P);
  assert.deepEqual(Object.keys(exact.rows[0]).sort(),['principal_id','provider_user_id','provider_session_id','issued_at','last_seen_at','checked_at','expires_at','roles','grants'].sort());
  for(const [index,bad] of [[0,null],[0,'invalid'],[0,hash(H2)],[1,null],[1,OTHER],[2,null],[2,id(199)],[3,null],[3,0],[3,'9223372036854775807']]){
    const invalid=[...args];invalid[index]=bad;assert.equal((await q(call,invalid)).rowCount,0);
  }
  for(const role of ['fixture_product_user','fixture_login_store','fixture_session_store','fixture_quota_store'])
    await assert.rejects(queryFor(a,role)(call,args),{code:'42501'});
  for(const table of [...tables,'principals','admin_session_handles']){
    await assert.rejects(q('SELECT * FROM admin_fixture.'+table),{code:'42501'});
    const grants=(await owner("SELECT has_any_column_privilege('fixture_rbac_reader',$1,'SELECT,INSERT,UPDATE,REFERENCES') AS columns,has_table_privilege('fixture_rbac_reader',$1,'DELETE,TRUNCATE') AS writes",['admin_fixture.'+table])).rows[0];
    assert.ok(Object.values(grants).every(v=>v===false));
  }
  for(const table of tables){
    const meta=(await owner('SELECT pg_get_userbyid(relowner) AS owner,relrowsecurity AS rls,relforcerowsecurity AS forced FROM pg_class WHERE oid=$1::regclass',['admin_fixture.'+table])).rows[0];
    assert.deepEqual(meta,{owner:'fixture_rbac_owner',rls:true,forced:true});
  }
  const meta=(await owner(`SELECT pg_get_userbyid(p.proowner) AS owner,p.prosecdef AS definer,p.proconfig AS config,
   EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute
   FROM pg_proc p WHERE p.oid='admin_fixture.load_fixture_rbac(text,uuid,uuid,bigint)'::regprocedure`)).rows[0];
  assert.deepEqual(meta,{owner:'fixture_rbac_read_executor',definer:true,config:['search_path=pg_catalog, pg_temp'],public_execute:false});
  const boundary=(await owner("SELECT pg_has_role('fixture_rbac_reader','fixture_rbac_read_executor','MEMBER') AS executor_member,pg_has_role('fixture_rbac_reader','fixture_rbac_owner','MEMBER') AS owner_member,has_schema_privilege('fixture_rbac_reader','admin_fixture','CREATE') AS schema_create")).rows[0];
  assert.ok(Object.values(boundary).every(v=>v===false));
  console.log('PASS fixed RBAC projection, direct scan denial, exact binding, distinct owner and cross-role operation denial');
  for(const sql of [
    "UPDATE admin_fixture.admin_identity_links SET revoked_at=NULL",
    "UPDATE admin_fixture.admin_role_assignments SET revoked_at=NULL",
    "DELETE FROM admin_fixture.admin_scope_grants",
    "UPDATE admin_fixture.admin_role_capabilities SET capability='billing.refund'",
    "UPDATE admin_fixture.principals SET state='active'",
    "UPDATE admin_fixture.admin_session_handles SET revoked_at=NULL",
    'SELECT * FROM admin_fixture.pending_logins','SELECT * FROM admin_fixture.auth_quota_buckets',
  ]) await assert.rejects(q(sql),{code:'42501'});
  console.log('PASS constraints, fixture read-only role, no wildcard/write grant or credential/quota access');

  await revokeGrant(id(110));
  const after=await reader2({sessionHandle:H,identity:identity()});
  assert.ok(after);assert.equal(allowed(after),false);assert.equal(allowed(after,member),true);
  await revokeRole(A);
  assert.equal(allowed(await load(),member),false);
  await assign(A2,P,'ops');
  const reassigned=await load();assert.ok(reassigned);assert.equal(allowed(reassigned,member),false);assert.equal(allowed(reassigned),false);
  await grant(id(114),A2,'ops','overview.read','platform','');
  assert.equal(allowed(await load()),true);
  // Revocation committed while the existing overview handler is retrieving the
  // synthetic DTO must be caught by its second authoritative read.
  let auditCalls=0, resolveCalls=0;
  const endpoint=createReadBoundary({origin:'https://admin.example.invalid',now:Date.now,
    resolveIdentity:async()=>{resolveCalls++;return reader2({sessionHandle:H,identity:identity()});},
    consumeQuota:async()=>true,
    readOverview:async()=>{await revokeGrant(id(114));return {registeredAccounts:1,activeOwners:1,paidSubscriptions:0,monthlyRecurringTwd:0};},
    appendAudit:async()=>{auditCalls++;return true;}});
  const response=await endpoint(new Request('https://admin.example.invalid/api/admin/v1/overview'));
  assert.equal(response.status,403);assert.deepEqual(await response.json(),{error:'forbidden'});
  assert.equal(resolveCalls,2);assert.equal(auditCalls,0);
  console.log('PASS cross-pool committed grant/role revocation, reassignment does not resurrect grants, second-read denial');

  await owner("UPDATE admin_fixture.principals SET state='inactive' WHERE id=$1",[P]);assert.equal(await load(),null);
  await owner("UPDATE admin_fixture.principals SET state='active' WHERE id=$1",[P]);
  assert.equal(allowed(await load(),billing),true);
  await owner("UPDATE admin_fixture.admin_session_handles SET issued_at=statement_timestamp()-interval '31 minutes',last_seen_at=statement_timestamp()-interval '30 minutes' WHERE handle_digest=$1",[hash(H)]);
  assert.equal(await load(),null);
  await owner("UPDATE admin_fixture.admin_session_handles SET last_seen_at=statement_timestamp(),revoked_at=statement_timestamp() WHERE handle_digest=$1",[hash(H)]);
  assert.equal(await load(),null);
  await owner(`INSERT INTO admin_fixture.admin_session_handles(handle_digest,principal_id,provider_session_id,issued_at,last_seen_at,expires_at)
    VALUES ($1,$2,$3,statement_timestamp()-interval '1 minute',statement_timestamp()-interval '1 second',statement_timestamp()+interval '30 minutes')`,[hash(H3),P,S]);
  assert.equal(allowed(await load({},H3),billing),true);
  await owner('UPDATE admin_fixture.admin_identity_links SET revoked_at=statement_timestamp() WHERE principal_id=$1',[P]);
  assert.equal(await load({},H3),null);
  console.log('PASS inactive principal, idle session, local session revocation and identity-link revocation denial');
}finally{await Promise.all([a.end(),b.end()]);}
