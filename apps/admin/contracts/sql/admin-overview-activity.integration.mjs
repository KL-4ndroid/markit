// Actual disposable PostgreSQL, after lifecycle fixture. No provider network.
import assert from 'node:assert/strict';
import pg from 'pg';
import {createHash} from 'node:crypto';
import {createFixtureSessionLifecycle} from '../postgres-session-lifecycle.mjs';
import {createFixtureRbacReader} from '../postgres-rbac-reader.mjs';
import {createFixtureOverviewActivity} from '../postgres-overview-activity.mjs';
import {createReadBoundary} from '../read-boundary.mjs';
const socket=process.argv[2];
assert.ok(socket&&/^\/tmp\/stallight-admin-socket-[A-Za-z0-9]+$/.test(socket),'Expected isolated socket');
const pool=new pg.Pool({host:socket,port:5432,user:'postgres',database:'admin_fixture_db',max:6,connectionTimeoutMillis:5000,statement_timeout:10000});
const roles=new Set(['fixture_lifecycle_writer','fixture_rbac_reader','fixture_activity_writer','fixture_product_user']);
const queryFor=role=>async(sql,values=[])=>{
  assert.ok(role===null||roles.has(role));const c=await pool.connect();
  try{await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');if(role!==null)await c.query('SET LOCAL ROLE '+role);const r=await c.query(sql,values);await c.query('COMMIT');return r;}
  catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
};
const owner=queryFor(null),activityQuery=queryFor('fixture_activity_writer');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const P=id(301),U=id(302),S=id(303),A=id(304),G=id(305);
const identity=()=>({userId:U,providerSessionId:S,assurance:'aal2',verifiedTotp:true,expiresAtMs:Date.now()+600000});
const lifecycle=createFixtureSessionLifecycle({query:queryFor('fixture_lifecycle_writer'),verifyIdentity:async()=>identity(),now:Date.now});
const reader=createFixtureRbacReader({query:queryFor('fixture_rbac_reader'),now:Date.now});
const record=createFixtureOverviewActivity({query:activityQuery,now:Date.now});
const origin='https://admin.example.invalid';
const hash=x=>createHash('sha256').update(x).digest('hex');
try{
  await owner("INSERT INTO admin_fixture.principals(id,state) VALUES($1,'active')",[P]);
  await owner('INSERT INTO admin_fixture.admin_identity_links(principal_id,provider_user_id) VALUES($1,$2)',[P,U]);
  await owner("INSERT INTO admin_fixture.admin_role_assignments(id,principal_id,role_name) VALUES($1,$2,'ops')",[A,P]);
  await owner("INSERT INTO admin_fixture.admin_scope_grants(id,assignment_id,role_name,capability,scope_kind,scope_id) VALUES($1,$2,'ops','overview.read','platform','')",[G,A]);
  const session=await lifecycle.issueSession({status:'verified_internal',identity:identity()});assert.ok(session);
  const handle=session.handle,digest=hash(handle);
  const row=async()=>(await owner('SELECT last_seen_at,expires_at FROM admin_fixture.admin_session_handles WHERE handle_digest=$1',[digest])).rows[0];
  const count=async()=>(await owner('SELECT count(*)::int AS n FROM admin_fixture.admin_read_audit WHERE principal_id=$1',[P])).rows[0].n;
  const resolve=()=>reader({sessionHandle:handle,identity:identity()});
  const input=async()=>({sessionHandle:handle,identity:identity(),snapshot:await resolve()});
  const wait=()=>new Promise(r=>setTimeout(r,20));
  const before=await row();await wait();
  assert.equal(await record(await input()),true);const after=await row();
  assert.ok(after.last_seen_at>before.last_seen_at);assert.equal(after.expires_at.getTime(),before.expires_at.getTime());assert.equal(await count(),1);
  const api=createReadBoundary({origin,now:Date.now,resolveIdentity:resolve,consumeQuota:async()=>true,
    readOverview:async()=>({registeredAccounts:1,activeOwners:1,paidSubscriptions:0,monthlyRecurringTwd:0}),
    appendAudit:async(_event,snapshot)=>record({sessionHandle:handle,identity:identity(),snapshot})});
  const response=await api(new Request(origin+'/api/admin/v1/overview'));
  assert.equal(response.status,200);assert.equal(await count(),2);
  const snapshot=await resolve(),callSql='SELECT admin_fixture.record_overview_activity($1,$2,$3,$4,$5,$6,$7) AS recorded';
  const parameters=[digest,P,U,S,snapshot.issuedAtMs,identity().expiresAtMs,id(306)];
  const beforeInvalid=await row();
  for(const [index,bad] of [[0,null],[0,'bad'],[1,null],[2,null],[3,null],[4,null],[4,-1],[5,null],[5,253402300800000],[6,null],[2,id(399)]]){
    const args=[...parameters];args[index]=bad;
    assert.equal((await activityQuery(callSql,args)).rows[0].recorded,false);
  }
  assert.equal(await count(),2);
  assert.equal((await row()).last_seen_at.getTime(),beforeInvalid.last_seen_at.getTime());
  console.log('PASS direct malformed or mismatched activity operation denied without touch/audit');
  const prior=await row();
  await owner('REVOKE INSERT ON admin_fixture.admin_read_audit FROM fixture_activity_executor');
  try{
    await wait();assert.equal(await record(await input()),false);
    assert.equal((await row()).last_seen_at.getTime(),prior.last_seen_at.getTime());assert.equal(await count(),2);
    assert.equal((await api(new Request(origin+'/api/admin/v1/overview'))).status,503);
    assert.equal((await row()).last_seen_at.getTime(),prior.last_seen_at.getTime());
  }finally{await owner('GRANT INSERT ON admin_fixture.admin_read_audit TO fixture_activity_executor');}
  const stale=await input();
  await owner('UPDATE admin_fixture.admin_scope_grants SET revoked_at=statement_timestamp() WHERE id=$1',[G]);
  assert.equal(await record(stale),false);assert.equal(await count(),2);
  assert.equal((await row()).last_seen_at.getTime(),prior.last_seen_at.getTime());
  assert.equal((await api(new Request(origin+'/api/admin/v1/overview'))).status,403);
  console.log('PASS authorized overview touch and append audit, rollback on audit failure, committed grant revocation denial');
  const events=(await owner('SELECT * FROM admin_fixture.admin_read_audit WHERE principal_id=$1',[P])).rows;
  assert.equal(events.length,2);assert.ok(events.every(e=>e.capability==='overview.read'&&e.outcome==='authorized_read'));
  assert.ok(!JSON.stringify(events).includes(handle)&&!JSON.stringify(events).includes(digest)&&!JSON.stringify(events).includes(U));
  for(const sql of ['SELECT * FROM admin_fixture.admin_session_handles','SELECT * FROM admin_fixture.admin_scope_grants','UPDATE admin_fixture.admin_session_handles SET last_seen_at=clock_timestamp()',"INSERT INTO admin_fixture.admin_read_audit(event_id,lifecycle_id,principal_id,capability,scope_kind,outcome,occurred_at) VALUES(NULL,NULL,NULL,'overview.read','platform','authorized_read',clock_timestamp())",'SELECT * FROM admin_fixture.admin_read_audit','DELETE FROM admin_fixture.admin_read_audit','UPDATE admin_fixture.admin_read_audit SET outcome=\'authorized_read\'','UPDATE admin_fixture.admin_session_handles SET revoked_at=NULL','SELECT * FROM admin_fixture.pending_logins'])
    await assert.rejects(activityQuery(sql),{code:'42501'});
  await assert.rejects(queryFor('fixture_product_user')('SELECT * FROM admin_fixture.admin_read_audit'),{code:'42501'});
  const signature='admin_fixture.record_overview_activity(text,uuid,uuid,uuid,bigint,bigint,uuid)';
  const meta=(await owner(`SELECT pg_get_userbyid(p.proowner) AS owner,p.prosecdef AS definer,p.proconfig AS config,
    EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute
    FROM pg_proc p WHERE p.oid=$1::regprocedure`,[signature])).rows[0];
  assert.deepEqual(meta,{owner:'fixture_activity_executor',definer:true,config:['search_path=pg_catalog, pg_temp'],public_execute:false});
  assert.deepEqual((await owner("SELECT pg_get_userbyid(relowner) AS owner,relrowsecurity AS rls,relforcerowsecurity AS forced FROM pg_class WHERE oid='admin_fixture.admin_read_audit'::regclass")).rows[0],{owner:'fixture_read_audit_owner',rls:true,forced:true});
  const rolesResult=await owner("SELECT rolname,rolcanlogin,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolreplication FROM pg_roles WHERE rolname IN ('fixture_activity_writer','fixture_activity_executor','fixture_read_audit_owner')");
  assert.equal(rolesResult.rowCount,3);
  for(const {rolname,...flags} of rolesResult.rows)assert.ok(Object.values(flags).every(v=>v===false),rolname);
  const boundary=(await owner(`SELECT pg_has_role('fixture_activity_writer','fixture_activity_executor','MEMBER') AS executor_member,
    pg_has_role('fixture_activity_writer','fixture_read_audit_owner','MEMBER') AS owner_member,
    has_any_column_privilege('fixture_activity_writer','admin_fixture.admin_session_handles','SELECT,UPDATE,INSERT,REFERENCES') AS session_columns,
    has_table_privilege('fixture_activity_writer','admin_fixture.admin_read_audit','SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS audit_access,
    has_schema_privilege('fixture_activity_writer','admin_fixture','CREATE') AS schema_create`)).rows[0];
  assert.ok(Object.values(boundary).every(v=>v===false));
  await assert.rejects(queryFor('fixture_product_user')(callSql,parameters),{code:'42501'});
  await assert.rejects(queryFor('fixture_lifecycle_writer')(callSql,parameters),{code:'42501'});
  await assert.rejects(queryFor('fixture_rbac_reader')(callSql,parameters),{code:'42501'});
  console.log('PASS append-only activity audit, fixed operation caller, forced RLS, nonowner executor and cross-role isolation');
}finally{await pool.end();}
