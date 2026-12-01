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
  await pending.insert('a'.repeat(64),{expiresAtMs:Date.now()-1000,nonce:'x'.repeat(16),ciphertext:'x',tag:'x'.repeat(22)});
  assert.equal(await pending.cleanupExpired(),1);
  assert.equal(await pending.take('a'.repeat(64)),null);
  await assert.rejects(queryFor('fixture_product_user')('SELECT * FROM admin_fixture.pending_logins',[]),{code:'42501'});
  await assert.rejects(queryFor('fixture_session_store')('SELECT * FROM admin_fixture.pending_logins',[]),{code:'42501'});
  console.log('PASS durable encrypted pending store, 6 parallel consumers, cleanup and isolation');
  const sessions=createFixtureSessionStore(queryFor('fixture_session_store'));
  assert.equal(await sessions.issue({}),null);
  const wrong=proof();wrong.identity.assurance='aal1';assert.equal(await sessions.issue(wrong),null);
  const expired=proof();expired.identity.expiresAtMs=Date.now()-1;assert.equal(await sessions.issue(expired),null);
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
