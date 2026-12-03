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
 // A second connection observes the first backend disappear before releasing
 // the blocked JS callback. This is actual server termination, not a JS race.
 const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const backendExists=async pid=>(await run(q=>q('SELECT EXISTS(SELECT 1 FROM pg_stat_activity WHERE pid=$1) AS present',[pid]))).rows[0].present;
 const waitForBackendExit=async pid=>{
  const deadline=performance.now()+8000;
  while(await backendExists(pid)){
   assert.ok(performance.now()<deadline,'Backend was not terminated');
   await sleep(100);
  }
 };
 const verifyRecovery=async pid=>{
  const recovered=(await run(q=>q('SELECT pg_backend_pid() AS pid, value FROM admin_fixture.resource_probe WHERE id=2'))).rows[0];
  assert.notEqual(recovered.pid,pid);
  assert.equal(recovered.value,0);
 };
 const idleReady=deferred(),idleRelease=deferred();
 const idle=run(async q=>{
  await q('UPDATE admin_fixture.resource_probe SET value=111 WHERE id=2');
  const r=await q('SELECT pg_backend_pid() AS pid');idleReady.resolve(r.rows[0].pid);
  await idleRelease.promise;
  await q('SELECT 1');
 });
 const idleResult=idle.then(()=>null,error=>error);
 try{
  const pid=await Promise.race([idleReady.promise,idleResult.then(error=>{
   throw error??Error('Idle transaction ended before readiness');
  })]);
  await waitForBackendExit(pid);
 }finally{idleRelease.resolve();}
 assert.equal((await idleResult)?.code,'25P03');
 await verifyRecovery(await idleReady.promise);
 console.log('PASS idle-in-transaction server termination 25P03, rollback and pool recovery');
 // Active short statements avoid the 1s statement and 3s idle limits;
 // their combined duration must hit the 5s total transaction limit.
 let activePid,steps=0;
 await assert.rejects(run(async q=>{
  await q('UPDATE admin_fixture.resource_probe SET value=222 WHERE id=2');
  activePid=(await q('SELECT pg_backend_pid() AS pid')).rows[0].pid;
  for(let i=0;i<45;i++){await q('SELECT pg_sleep(0.2)');steps++;}
 }),{code:'25P04'});
 assert.ok(steps>=5&&steps<45);
 await waitForBackendExit(activePid);
 await verifyRecovery(activePid);
 console.log('PASS total transaction server termination 25P04, rollback and pool recovery');
 // Explicit termination must retain its own SQLSTATE and roll back the write.
 let terminatedPid;
 await assert.rejects(run(async q=>{
  await q('UPDATE admin_fixture.resource_probe SET value=333 WHERE id=2');
  terminatedPid=(await q('SELECT pg_backend_pid() AS pid')).rows[0].pid;
  // Only the disposable fixture's postgres login can terminate its backend.
  await q('RESET ROLE');
  await q('SELECT pg_terminate_backend(pg_backend_pid())');
  await q('SELECT pg_sleep(0.2)');
 }),{code:'57P01'});
 await waitForBackendExit(terminatedPid);
 await verifyRecovery(terminatedPid);
 console.log('PASS explicit termination reports 57P01 and cannot satisfy either timeout assertion');
}finally{await pool.close();}
