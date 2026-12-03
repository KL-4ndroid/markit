import test from 'node:test';
import assert from 'node:assert/strict';
import {createFixtureAccessLifecycle} from './postgres-access-lifecycle.mjs';
import {createAccessEnvelope} from './access-envelope.mjs';
const NOW=1800000000000,id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const identity={userId:id(1),providerSessionId:id(2),assurance:'aal2',verifiedTotp:true,expiresAtMs:NOW+60000};
const proof={status:'verified_internal',identity,providerSession:{accessToken:'fixture-access',refreshToken:'fixture-never-save'}};
function harness(overrides={}){
 const calls=[],envelope=createAccessEnvelope({keys:new Map([['fixture',Buffer.alloc(32,7)]]),activeKeyId:'fixture',now:()=>NOW});
 let saved;
 const api=createFixtureAccessLifecycle({now:()=>NOW,envelope,verifyAccess:async()=>identity,
  transaction:async work=>work(async(sql,args)=>{
   calls.push({sql,args});
   if(calls.length===1){saved={lifecycle_id:args[4],provider_user_id:args[1],provider_session_id:args[2],issued_at:new Date(NOW),expires_at:new Date(args[3])};return {rowCount:1,rows:[saved]};}
   Object.assign(saved,{version:args[1],key_id:args[2],nonce:args[3],ciphertext:args[4],tag:args[5]});
   return {rowCount:1,rows:[{lifecycle_id:args[0]}]};
  }),readQuery:async()=>({rowCount:1,rows:[saved]}),cleanupQuery:async()=>({rowCount:1,rows:[{removed:2}]}),...overrides});
 return {api,calls};
}
test('issue persists only sealed fields and current lookup projects minimal identity',async()=>{
 const h=harness(),r=await h.api.issueSession(proof);assert.ok(r);assert.deepEqual(Object.keys(r).sort(),['expiresAtMs','handle']);
 assert.equal(h.calls.length,2);assert.ok(!JSON.stringify(h.calls).includes('fixture-access'));assert.ok(!JSON.stringify(h.calls).includes('fixture-never-save'));
 assert.deepEqual(await h.api.verifyCurrent(r.handle),identity);assert.equal(await h.api.verifyCurrent('z'.repeat(43)),null);
});
for(const [name,changed] of [['missing token',{providerSession:{}}],['invalid assurance',{identity:{...identity,assurance:'aal1'}}],['expired proof',{identity:{...identity,expiresAtMs:NOW}}]])
 test('deny '+name+' without transaction',async()=>{
  const h=harness();assert.equal(await h.api.issueSession({...proof,...changed}),null);assert.equal(h.calls.length,0);
 });
test('different independently verified provider subject denies',async()=>{
 const h=harness({verifyAccess:async()=>({...identity,userId:id(8)})});assert.equal(await h.api.issueSession(proof),null);assert.equal(h.calls.length,0);
});
test('transaction rejection returns no session',async()=>{
 const h=harness({transaction:async()=>{throw Error('commit failure');}});assert.equal(await h.api.issueSession(proof),null);
});
test('missing credential read and provider failure deny',async()=>{
 assert.equal(await harness({readQuery:async()=>({rowCount:0,rows:[]})}).api.verifyCurrent('a'.repeat(43)),null);
 const h=harness({verifyAccess:async()=>null});assert.equal(await h.api.issueSession(proof),null);
});
test('bounded cleanup rejects ambiguous result',async()=>{
 assert.equal(await harness().api.cleanupExpired(),2);
 for(const r of [{rowCount:1,rows:[{removed:101}]},{rowCount:1,rows:[{removed:-1}]},{rowCount:1,rows:[{removed:'2'}]},{rowCount:2,rows:[{removed:1},{removed:1}]},{rowCount:1,rows:[]},{rowCount:0,rows:[]}])
  assert.equal(await harness({cleanupQuery:async()=>r}).api.cleanupExpired(),null);
 assert.equal(await harness({cleanupQuery:async()=>{throw Error('fixture');}}).api.cleanupExpired(),null);
});

test('cleanup calls only fixed zero-argument operation',async()=>{
 const h=harness({cleanupQuery:async(sql,args)=>{assert.equal(sql,'SELECT admin_fixture.cleanup_fixture_envelopes() AS removed');assert.deepEqual(args,[]);return {rowCount:1,rows:[{removed:0}]};}});
 assert.equal(await h.api.cleanupExpired(),0);
});
