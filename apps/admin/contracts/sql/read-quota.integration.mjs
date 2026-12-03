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
 for(const sql of ["DELETE FROM admin_fixture.read_quota_buckets","UPDATE admin_fixture.read_quota_buckets SET max_hits=999","SELECT * FROM admin_fixture.auth_quota_buckets","SELECT * FROM admin_fixture.admin_access_envelopes"])
  await assert.rejects(qa(sql),{code:'42501'});
 await assert.rejects(query(a,'fixture_product_user')('SELECT * FROM admin_fixture.read_quota_buckets'),{code:'42501'});
 console.log('PASS cross-pool fixed read quota, separate ingress/lookup budgets, reset and clock regression, role isolation');
}finally{await Promise.all([a.end(),b.end()]);}
