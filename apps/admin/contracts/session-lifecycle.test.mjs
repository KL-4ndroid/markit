import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createFixtureSessionLifecycle } from './postgres-session-lifecycle.mjs';
const NOW=1800000000000;
const U='00000000-0000-4000-8000-000000000201',S='00000000-0000-4000-8000-000000000202',OTHER='00000000-0000-4000-8000-000000000203';
const identity=(extra={})=>({userId:U,providerSessionId:S,assurance:'aal2',verifiedTotp:true,expiresAtMs:NOW+600000,...extra});
const proof=(extra={})=>({status:'verified_internal',identity:identity(),...extra});
const hash=h=>createHash('sha256').update(h).digest('hex');
const H='a'.repeat(43),P='b'.repeat(43);
function fixture(extra={}){
  const calls=[];
  const ports={now:()=>NOW,verifyIdentity:async p=>{calls.push(['verify',p]);return identity();},
    query:async(sql,values)=>{calls.push(['query',sql,values]);return sql.includes('admin_fixture.issue_fixture_lifecycle(')?{rowCount:1,rows:[{lifecycle_id:values[4],expires_at:new Date(values[3])}]}:{rowCount:1,rows:[{revoked:1,discarded:1}]};},...extra};
  return {calls,api:createFixtureSessionLifecycle(ports)};
}
test('mapped issuance rechecks independently and passes only hashed handle, identity binding and expiry',async()=>{
  const h=fixture(),p=proof({providerSession:{accessToken:'fixture-private'}}),issued=await h.api.issueSession(p);
  assert.ok(issued);assert.equal(issued.expiresAtMs,NOW+600000);assert.match(issued.handle,/^[A-Za-z0-9_-]{43}$/);
  assert.deepEqual(h.calls.map(x=>x[0]),['verify','query']);
  const [,sql,values]=h.calls[1];assert.deepEqual(values.slice(0,4),[hash(issued.handle),U,S,NOW+600000]);
  assert.equal(sql,'SELECT lifecycle_id,expires_at,issued_at FROM admin_fixture.issue_fixture_lifecycle($1::text,$2::uuid,$3::uuid,$4::bigint,$5::uuid)');
  assert.doesNotMatch(JSON.stringify(values),/fixture-private/);assert.ok(!values.includes(issued.handle));
});
for(const [label,p] of [['missing proof',null],['wrong status',proof({status:'denied'})],['aal1',proof({identity:identity({assurance:'aal1'})})],['no TOTP',proof({identity:identity({verifiedTotp:false})})],['expired',proof({identity:identity({expiresAtMs:NOW})})],['invalid subject',proof({identity:identity({userId:'not-a-uuid'})})],['invalid session',proof({identity:identity({providerSessionId:'not-a-uuid'})})]])test('deny '+label,async()=>{const h=fixture();assert.equal(await h.api.issueSession(p),null);assert.equal(h.calls.length,0);});
for(const [label,current] of [['missing',null],['different user',identity({userId:OTHER})],['different session',identity({providerSessionId:OTHER})],['aal1',identity({assurance:'aal1'})],['removed factor',identity({verifiedTotp:false})],['expired',identity({expiresAtMs:NOW})]])test('deny current verification '+label,async()=>{const h=fixture({verifyIdentity:async()=>current});assert.equal(await h.api.issueSession(proof()),null);assert.equal(h.calls.length,0);});
test('provider verifier unavailable denies without touching database',async()=>{const h=fixture({verifyIdentity:async()=>{throw Error('fixture');}});assert.equal(await h.api.issueSession(proof()),null);assert.equal(h.calls.length,0);});
test('expiry capped by original proof and independently verified expiry',async()=>{const h=fixture({verifyIdentity:async()=>identity({expiresAtMs:NOW+30000})});assert.equal((await h.api.issueSession(proof())).expiresAtMs,NOW+30000);});
test('absolute lifetime capped at eight hours',async()=>{const h=fixture({verifyIdentity:async()=>identity({expiresAtMs:NOW+86400000})});assert.equal((await h.api.issueSession(proof({identity:identity({expiresAtMs:NOW+86400000})}))).expiresAtMs,NOW+28800000);});
for(const [label,result] of [['missing grant/mapping or replay',{rowCount:0,rows:[]}],['ambiguous',{rowCount:2,rows:[{},{}]}],['invalid id',{rowCount:1,rows:[{lifecycle_id:OTHER,expires_at:new Date(NOW+1000)}]}],['bad timestamp',{rowCount:1,rows:[{expires_at:'invalid'}]}]])test('deny database result '+label,async()=>{const h=fixture({query:async()=>result});assert.equal(await h.api.issueSession(proof()),null);});
test('transaction/audit failure produces no issued handle',async()=>{const h=fixture({query:async()=>{throw Error('rollback');}});assert.equal(await h.api.issueSession(proof()),null);});
test('logout revokes and discards in one committed query; handles never passed raw',async()=>{const h=fixture();assert.equal(await h.api.endSession({sessionHandle:H,pendingHandle:P}),true);assert.deepEqual(h.calls[0][2],[hash(H),hash(P)]);assert.equal(h.calls[0][1],'SELECT revoked,discarded FROM admin_fixture.end_fixture_lifecycle($1::text,$2::text)');});
test('already revoked or absent state is idempotent',async()=>{const h=fixture({query:async()=>({rowCount:1,rows:[{revoked:0,discarded:0}]})});assert.equal(await h.api.endSession({sessionHandle:null,pendingHandle:null}),true);});
for(const input of [null,{}, {sessionHandle:'bad',pendingHandle:null},{sessionHandle:null,pendingHandle:'bad'},{sessionHandle:H}])test('reject invalid logout shape '+JSON.stringify(input),async()=>{const h=fixture();assert.equal(await h.api.endSession(input),false);assert.equal(h.calls.length,0);});
test('logout fails closed on transaction or unexpected result',async()=>{for(const query of [async()=>{throw Error('rollback');},async()=>({rowCount:1,rows:[{revoked:2,discarded:0}]}),async()=>null])assert.equal(await fixture({query}).api.endSession({sessionHandle:H,pendingHandle:P}),false);});
test('missing required trusted port fails construction',()=>{assert.throws(()=>createFixtureSessionLifecycle({query:()=>null,now:()=>NOW}),/unavailable/);});
