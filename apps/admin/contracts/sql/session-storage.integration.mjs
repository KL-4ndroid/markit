// Run only in the disposable CI database through its isolated Unix socket.
import assert from 'node:assert/strict';
import pg from 'pg';
import { createHash } from 'node:crypto';
import { createPendingLoginVault } from '../pending-login.mjs';
import { createFixturePendingStore,createFixtureSessionStore } from '../postgres-session-store.mjs';
const socket=process.argv[2];
assert.ok(socket && /^\/tmp\/stallight-admin-socket-[A-Za-z0-9]+$/.test(socket),'Expected isolated fixture socket');
const pool=new pg.Pool({host:socket,port:5432,user:'postgres',database:'admin_fixture_db',
  max:6,connectionTimeoutMillis:5000,statement_timeout:10000});
const queryFor=role=>async(text,values)=>{
  const c=await pool.connect();
  try {
    await c.query('BEGIN');
    // role only selected from these fixed fixture constants, never caller input
    if(role==='fixture_login_store')await c.query('SET LOCAL ROLE fixture_login_store');
    else if(role==='fixture_session_store')await c.query('SET LOCAL ROLE fixture_session_store');
    else if(role==='fixture_product_user')await c.query('SET LOCAL ROLE fixture_product_user');
    else throw Error('Unexpected role');
    const result=await c.query(text,values);
    await c.query('COMMIT');return result;
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
};
const U='00000000-0000-4000-8000-000000000001', OTHER='00000000-0000-4000-8000-000000000002',
  S='00000000-0000-4000-8000-000000000042';
const hash=h=>createHash('sha256').update(h).digest('hex');
const proof=()=>({status:'verified_internal',identity:{userId:U,providerSessionId:S,assurance:'aal2',verifiedTotp:true,expiresAtMs:Date.now()+600000}});
try{
  const pending=createFixturePendingStore(queryFor('fixture_login_store'));
  const vault=createPendingLoginVault({key:Buffer.alloc(32,9),store:pending,now:Date.now});
  const state={step:'prepare',userId:U,providerSessionId:S,accessToken:'synthetic-access',refreshToken:'synthetic-refresh'};
  const key=await vault.issue(state,Date.now()+300000);
  const row=(await pool.query('SELECT * FROM admin_fixture.pending_logins WHERE handle_digest=$1',[hash(key)])).rows[0];
  assert.ok(row);assert.ok(!JSON.stringify(row).includes(state.accessToken));
  assert.ok(!JSON.stringify(row).includes(key));
  const takes=await Promise.all(Array.from({length:6},()=>vault.take(key)));
  assert.equal(takes.filter(Boolean).length,1);
  assert.deepEqual(takes.find(Boolean).state,state);
  assert.equal(await vault.take(key),null);
  const q=queryFor('fixture_login_store'), insertSql='SELECT admin_fixture.insert_fixture_pending($1,$2,$3,$4,$5) AS inserted',
    takeSql='SELECT * FROM admin_fixture.take_fixture_pending($1)', cleanSql='SELECT admin_fixture.cleanup_fixture_pending() AS removed';
  const args=['a'.repeat(64),Date.now()+60000,'x'.repeat(16),'x','x'.repeat(22)];
  for(const [index,bad] of [[0,null],[0,'invalid'],[1,null],[1,Date.now()-1000],[1,Date.now()+301000],[2,null],[2,'invalid'],[3,null],[3,''],[3,'!'],[3,'x'.repeat(64001)],[4,null],[4,'invalid']]){
    const values=[...args];values[index]=bad;
    assert.equal((await q(insertSql,values)).rows[0].inserted,false);
  }
  assert.equal((await q(insertSql,args)).rows[0].inserted,true);
  assert.equal((await q(insertSql,args)).rows[0].inserted,false);
  for(const bad of [null,'invalid','0'.repeat(64)])assert.equal((await q(takeSql,[bad])).rowCount,0);
  const direct=await q(takeSql,[args[0]]);assert.equal(direct.rowCount,1);
  assert.deepEqual(Object.keys(direct.rows[0]).sort(),['expires_at_ms','nonce','ciphertext','tag'].sort());
  assert.equal((await q(takeSql,[args[0]])).rowCount,0);
  assert.equal(await pending.insert('a'.repeat(64),{expiresAtMs:Date.now()-1000,nonce:'x'.repeat(16),ciphertext:'x',tag:'x'.repeat(22)}),false);
  // Expired synthetic fixtures seeded only by the disposable owner.
  await pool.query("INSERT INTO admin_fixture.pending_logins VALUES ($1,$2,$3,$4,$5)",['a'.repeat(64),Date.now()-1000,'x'.repeat(16),'x','x'.repeat(22)]);
  assert.equal(await pending.take('a'.repeat(64)),null);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM admin_fixture.pending_logins WHERE handle_digest=$1",['a'.repeat(64)])).rows[0].n,0);
  const live=await vault.issue(state,Date.now()+60000);
  await pool.query("INSERT INTO admin_fixture.pending_logins SELECT repeat(md5('pending-r3b2-'||n::text),2),$1,repeat('x',16),'x',repeat('x',22) FROM generate_series(1,101) n",[Date.now()-1000]);
  const expired=async()=>(await pool.query("SELECT count(*)::int AS n FROM admin_fixture.pending_logins WHERE expires_at_ms<=floor(extract(epoch FROM statement_timestamp())*1000)")).rows[0].n;
  assert.equal(await expired(),101);
  const c=await pool.connect();
  try{
   await c.query('BEGIN');await c.query('SET LOCAL ROLE fixture_login_store');
   assert.equal((await c.query(cleanSql)).rows[0].removed,100);
   await c.query('ROLLBACK');
  }finally{c.release();}
  assert.equal(await expired(),101);
  assert.equal(await pending.cleanupExpired(),100);assert.equal(await expired(),1);
  assert.equal(await pending.cleanupExpired(),1);assert.equal(await pending.cleanupExpired(),0);
  assert.deepEqual((await vault.take(live)).state,state);
  for(const sql of ['SELECT * FROM admin_fixture.pending_logins','SELECT handle_digest FROM admin_fixture.pending_logins',
    'DELETE FROM admin_fixture.pending_logins','UPDATE admin_fixture.pending_logins SET expires_at_ms=0',
    "INSERT INTO admin_fixture.pending_logins VALUES ('invalid',0,'x','x','x')"])
   await assert.rejects(q(sql),{code:'42501'});
  for(const role of ['fixture_product_user','fixture_session_store']){
   const other=queryFor(role);
   await assert.rejects(other(insertSql,args),{code:'42501'});
   await assert.rejects(other(takeSql,[args[0]]),{code:'42501'});
   await assert.rejects(other(cleanSql),{code:'42501'});
  }
  const meta=(await pool.query("SELECT pg_get_userbyid(relowner) AS owner,relrowsecurity AS rls,relforcerowsecurity AS forced FROM pg_class WHERE oid='admin_fixture.pending_logins'::regclass")).rows[0];
  assert.deepEqual(meta,{owner:'fixture_pending_owner',rls:true,forced:true});
  const boundary=(await pool.query("SELECT pg_has_role('fixture_login_store','fixture_pending_executor','MEMBER') AS executor_member,pg_has_role('fixture_login_store','fixture_pending_owner','MEMBER') AS owner_member,has_any_column_privilege('fixture_login_store','admin_fixture.pending_logins','SELECT,INSERT,UPDATE,REFERENCES') AS columns,has_table_privilege('fixture_login_store','admin_fixture.pending_logins','DELETE,TRUNCATE') AS writes,has_schema_privilege('fixture_login_store','admin_fixture','CREATE') AS schema_create")).rows[0];
  assert.ok(Object.values(boundary).every(v=>v===false));
  for(const signature of ['admin_fixture.insert_fixture_pending(text,bigint,text,text,text)','admin_fixture.take_fixture_pending(text)','admin_fixture.cleanup_fixture_pending()']){
   const f=(await pool.query(`SELECT pg_get_userbyid(p.proowner) AS owner,p.prosecdef AS definer,p.proconfig AS config,
    EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute
    FROM pg_proc p WHERE p.oid=$1::regprocedure`,[signature])).rows[0];
   assert.deepEqual(f,{owner:'fixture_pending_executor',definer:true,config:['search_path=pg_catalog, pg_temp'],public_execute:false});
  }
  console.log('PASS fixed pending operations, direct scan/write denial, expired take denial, 101-row batch cap, rollback and active preservation');
  await assert.rejects(queryFor('fixture_product_user')('SELECT * FROM admin_fixture.pending_logins',[]),{code:'42501'});
  await assert.rejects(queryFor('fixture_session_store')('SELECT * FROM admin_fixture.pending_logins',[]),{code:'42501'});
  console.log('PASS durable encrypted pending store, 6 parallel consumers, cleanup and isolation');
  const sessions=createFixtureSessionStore(queryFor('fixture_session_store'));
  assert.equal(await sessions.issue({}),null);
  const wrong=proof();wrong.identity.assurance='aal1';assert.equal(await sessions.issue(wrong),null);
  const expiredProof=proof();expiredProof.identity.expiresAtMs=Date.now()-1;assert.equal(await sessions.issue(expiredProof),null);
  await pool.query("UPDATE admin_fixture.principals SET state='inactive' WHERE id=$1",[OTHER]);
  const inactive=proof();inactive.identity.userId=OTHER;assert.equal(await sessions.issue(inactive),null);
  const session=await sessions.issue(proof());assert.ok(session);
  const saved=(await pool.query('SELECT * FROM admin_fixture.admin_session_handles WHERE handle_digest=$1',[hash(session.handle)])).rows[0];
  assert.ok(saved);assert.ok(!JSON.stringify(saved).includes(session.handle));
  assert.equal((await sessions.touch(session.handle)).principalId,U);
  assert.equal(await sessions.touch('invalid'),null);
  await pool.query("UPDATE admin_fixture.principals SET state='inactive' WHERE id=$1",[U]);
  assert.equal(await sessions.touch(session.handle),null);
  await pool.query("UPDATE admin_fixture.principals SET state='active' WHERE id=$1",[U]);
  assert.equal(await sessions.revoke(session.handle),true);
  assert.equal(await sessions.revoke(session.handle),false);
  assert.equal(await sessions.touch(session.handle),null);
  const idle=await sessions.issue(proof());assert.ok(idle);
  await pool.query(`UPDATE admin_fixture.admin_session_handles SET issued_at=statement_timestamp()-interval '31 minutes',
    last_seen_at=statement_timestamp()-interval '30 minutes' WHERE handle_digest=$1`,[hash(idle.handle)]);
  assert.equal(await sessions.touch(idle.handle),null);
  const absolute=await sessions.issue(proof());assert.ok(absolute);
  await pool.query(`UPDATE admin_fixture.admin_session_handles SET issued_at=statement_timestamp()-interval '8 hours 1 minute',
    last_seen_at=statement_timestamp()-interval '2 minutes',expires_at=statement_timestamp()-interval '1 minute'
    WHERE handle_digest=$1`,[hash(absolute.handle)]);
  assert.equal(await sessions.touch(absolute.handle),null);
  const long=proof();long.identity.expiresAtMs=Date.now()+86400000;
  const capped=await sessions.issue(long);assert.ok(capped);assert.ok(capped.expiresAtMs<=Date.now()+28800000);
  await assert.rejects(queryFor('fixture_product_user')('SELECT * FROM admin_fixture.admin_session_handles',[]),{code:'42501'});
  await assert.rejects(queryFor('fixture_login_store')('SELECT * FROM admin_fixture.admin_session_handles',[]),{code:'42501'});
  await assert.rejects(queryFor('fixture_session_store')('UPDATE admin_fixture.admin_session_handles SET principal_id=$1',[OTHER]),{code:'42501'});
  await assert.rejects(queryFor('fixture_session_store')('DELETE FROM admin_fixture.admin_session_handles',[]),{code:'42501'});
  console.log('PASS durable session issue, active principal, idle/absolute expiry, revocation and restricted roles');
}finally{await pool.end();}
