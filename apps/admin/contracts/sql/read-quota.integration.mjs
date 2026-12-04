// Real disposable PG17, two pools, fixed counters. No production connections.
import assert from 'node:assert/strict';
import pg from 'pg';
import {createFixtureReadQuota} from '../postgres-read-quota.mjs';
const socket=process.argv[2];assert.ok(socket&&/^\/tmp\/stallight-admin-socket-[A-Za-z0-9]+$/.test(socket));
const config={host:socket,port:5432,user:'postgres',database:'admin_fixture_db',max:6,connectionTimeoutMillis:5000,statement_timeout:10000};
const a=new pg.Pool(config),b=new pg.Pool(config);
const query=(pool,role)=>async(sql,values=[])=>{
 const c=await pool.connect();
 try{await c.query('BEGIN');if(role)await c.query('SET LOCAL ROLE '+role);
  const r=await c.query(sql,values);await c.query('COMMIT');return r;
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
};
const owner=query(a,null),qa=query(a,'fixture_read_quota'),qb=query(b,'fixture_read_quota');
const x=createFixtureReadQuota(qa),y=createFixtureReadQuota(qb);
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const used=async bucket=>(await owner('SELECT used FROM admin_fixture.read_quota_buckets WHERE bucket=$1',[bucket])).rows[0].used;
try{
 await owner('UPDATE admin_fixture.read_quota_buckets SET used=0,window_started_at=NULL');
 const results=await Promise.all(Array.from({length:40},(_,i)=>(i%2?x:y).takeOverview({principalId:id(700+i),capability:'overview.read'})));
 assert.equal(results.filter(v=>v===true).length,20);assert.equal(results.filter(v=>v===false).length,20);
 assert.equal(await used('overview'),20);assert.equal(await used('read_ingress'),0);assert.equal(await used('logout_lookup'),0);
 assert.equal(await x.takeReadIngress(),true);assert.equal(await y.takeLogoutLookup(),true);
 const reserve=await Promise.all(Array.from({length:24},(_,i)=>(i%2?x:y).takeLogoutLookup()));
 assert.equal(reserve.filter(v=>v===true).length,14);assert.equal(reserve.filter(v=>v===false).length,10);
 assert.equal(await used('logout_lookup'),15);
 await owner("UPDATE admin_fixture.read_quota_buckets SET window_started_at=clock_timestamp()-interval '61 seconds' WHERE bucket='overview'");
 assert.equal(await y.takeOverview({principalId:id(701),capability:'overview.read'}),true);assert.equal(await used('overview'),1);
 await owner("UPDATE admin_fixture.read_quota_buckets SET window_started_at=clock_timestamp()+interval '1 hour' WHERE bucket='overview'");
 assert.equal(await x.takeOverview({principalId:id(701),capability:'overview.read'}),false);assert.equal(await used('overview'),1);
 assert.equal((await owner('SELECT count(*)::int AS n FROM admin_fixture.read_quota_buckets')).rows[0].n,3);
 for(const sql of ['SELECT * FROM admin_fixture.read_quota_buckets','UPDATE admin_fixture.read_quota_buckets SET used=0,window_started_at=NULL',"DELETE FROM admin_fixture.read_quota_buckets","UPDATE admin_fixture.read_quota_buckets SET max_hits=999","SELECT * FROM admin_fixture.auth_quota_buckets","SELECT * FROM admin_fixture.admin_access_envelopes"])
  await assert.rejects(qa(sql),{code:'42501'});
 await assert.rejects(query(a,'fixture_product_user')('SELECT * FROM admin_fixture.read_quota_buckets'),{code:'42501'});
 console.log('PASS cross-pool fixed read quota, separate ingress/lookup budgets, reset and clock regression, role isolation');
 // Inspect actual catalog and effective permissions, not just the source grants.
 const definitions=[
  ['auth','fixture_quota_store','fixture_auth_quota_owner','fixture_auth_quota_executor'],
  ['read','fixture_read_quota','fixture_read_quota_owner','fixture_read_quota_executor']
 ];
 for(const [kind,caller,tableOwner,executor] of definitions){
  const table='admin_fixture.'+kind+'_quota_buckets',fn='admin_fixture.consume_'+kind+'_quota(text)';
  const meta=(await owner(`SELECT pg_get_userbyid(c.relowner) AS owner,c.relrowsecurity AS rls,c.relforcerowsecurity AS forced
   FROM pg_class c WHERE c.oid=$1::regclass`,[table])).rows[0];
  assert.deepEqual(meta,{owner:tableOwner,rls:true,forced:true});
  const f=(await owner(`SELECT pg_get_userbyid(p.proowner) AS owner,p.prosecdef AS definer,p.provolatile AS volatility,
   p.proconfig AS config,has_function_privilege($2,p.oid,'EXECUTE') AS can_execute,
   EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute
   FROM pg_proc p WHERE p.oid=$1::regprocedure`,[fn,caller])).rows[0];
  assert.deepEqual(f,{owner:executor,definer:true,volatility:'v',config:['search_path=pg_catalog, pg_temp'],can_execute:true,public_execute:false});
  for(const role of [caller,tableOwner,executor]){
   const flags=(await owner("SELECT rolcanlogin,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolreplication FROM pg_roles WHERE rolname=$1",[role])).rows[0];
   assert.ok(flags);assert.ok(Object.values(flags).every(v=>v===false));
  }
  const grants=(await owner(`SELECT has_table_privilege($1,$2,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE') AS table_access,
    has_any_column_privilege($1,$2,'SELECT,INSERT,UPDATE,REFERENCES') AS column_access,
    pg_has_role($1,$3,'MEMBER') AS owner_member,pg_has_role($1,$4,'MEMBER') AS executor_member,
    has_schema_privilege($1,'admin_fixture','CREATE') AS schema_create`,[caller,table,tableOwner,executor])).rows[0];
  assert.ok(Object.values(grants).every(v=>v===false));
  assert.equal((await owner("SELECT has_table_privilege($1,$2,'SELECT') AS allowed",[executor,table])).rows[0].allowed,true);
  assert.equal((await owner("SELECT has_column_privilege($1,$2,'used','UPDATE') AS allowed",[executor,table])).rows[0].allowed,true);
  assert.equal((await owner("SELECT has_column_privilege($1,$2,'max_hits','UPDATE') AS allowed",[executor,table])).rows[0].allowed,false);
 }
 await assert.rejects(qa("SELECT admin_fixture.consume_auth_quota('ingress')"),{code:'42501'});
 await assert.rejects(query(a,'fixture_quota_store')("SELECT admin_fixture.consume_read_quota('overview')"),{code:'42501'});
 await assert.rejects(query(a,'fixture_product_user')("SELECT admin_fixture.consume_read_quota('overview')"),{code:'42501'});
 assert.equal((await qa("SELECT admin_fixture.consume_read_quota('extra') AS allowed")).rows[0].allowed,null);
 // Rollback of a consumed slot must not leave a durable increment.
 await owner("UPDATE admin_fixture.read_quota_buckets SET used=0,window_started_at=NULL WHERE bucket='overview'");
 const c=await a.connect();
 try{
  await c.query('BEGIN');await c.query('SET LOCAL ROLE fixture_read_quota');
  assert.equal((await c.query("SELECT admin_fixture.consume_read_quota('overview') AS allowed")).rows[0].allowed,true);
  await c.query('ROLLBACK');
 }finally{c.release();}
 assert.equal(await used('overview'),0);
 assert.equal(await y.takeOverview({principalId:id(701),capability:'overview.read'}),true);
 assert.equal(await used('overview'),1);
 console.log('PASS quota object ownership, forced RLS, nonowner execution, no PUBLIC execute, no direct caller ACL, cross-lane denial and rollback');
}finally{await Promise.all([a.end(),b.end()]);}
