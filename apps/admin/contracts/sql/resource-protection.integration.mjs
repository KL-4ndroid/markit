// Real PG17 statement, lock and pool admission tests, never a live database.
import assert from 'node:assert/strict';
import {createFixtureResourcePool,FIXTURE_DB_LIMITS} from '../fixture-resource-pool.mjs';
const pool=createFixtureResourcePool(process.argv[2]);
const run=work=>pool.transaction(work);
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {resolve,promise};};
const value=async n=>(await run(q=>q('SELECT value FROM admin_fixture.resource_probe WHERE id=$1',[n]))).rows[0].value;
try{
 const settings=(await run(q=>q(`SELECT current_setting('statement_timeout') AS statement,
 current_setting('lock_timeout') AS lock,current_setting('idle_in_transaction_session_timeout') AS idle,
 current_setting('transaction_timeout') AS transaction,current_user AS role`))).rows[0];
 assert.deepEqual(settings,{statement:'1s',lock:'200ms',idle:'3s',transaction:'5s',role:'fixture_resource_worker'});
 assert.equal(FIXTURE_DB_LIMITS.max,2);
 await assert.rejects(run(async q=>{
  await q('UPDATE admin_fixture.resource_probe SET value=10 WHERE id=1');
  await q('SELECT pg_sleep(3)');
 }),{code:'57014'});
 assert.equal(await value(1),0);
 console.log('PASS server statement cancellation and full rollback');
 const ready=deferred(),release=deferred();
 const holder=run(async q=>{await q('UPDATE admin_fixture.resource_probe SET value=1 WHERE id=1');ready.resolve();await release.promise;});
 try{
  await ready.promise;
  await assert.rejects(run(q=>q('UPDATE admin_fixture.resource_probe SET value=2 WHERE id=1')),{code:'55P03'});
 }finally{release.resolve();await holder;}
 assert.equal(await value(1),1);
 console.log('PASS actual row lock timeout and connection recovery');
 const readyA=deferred(),readyB=deferred(),releaseBoth=deferred();
 const hold=ready=>run(async q=>{await q('SELECT 1');ready.resolve();await releaseBoth.promise;});
 const a=hold(readyA),b=hold(readyB);
 try{
  await Promise.all([readyA.promise,readyB.promise]);let invoked=false;
  await assert.rejects(run(async()=>{invoked=true;}));assert.equal(invoked,false);
 }finally{releaseBoth.resolve();await Promise.all([a,b]);}
 assert.equal(await value(2),0);
 console.log('PASS bounded pool acquisition, no work on exhausted pool, subsequent recovery');
 await assert.rejects(run(q=>q('SELECT * FROM admin_fixture.admin_access_envelopes')),{code:'42501'});
 assert.equal(await value(2),0);
 console.log('PASS fixture timeout worker isolated from credential table');
}finally{await pool.close();}
