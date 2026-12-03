import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createFixtureOverviewEndpoint} from './fixture-overview-endpoint.mjs';
const NOW=1800000000000,origin='https://admin.example.invalid',S='a'.repeat(43),T='b'.repeat(43);
const cookie=h=>'__Host-stallight-admin-session='+h;
const req=(headers={cookie:cookie(S)})=>new Request(origin+'/api/admin/v1/overview',{headers});
const snapshot=h=>({identityKind:'platform_admin',audience:'stallight-admin',principalState:'active',sessionState:'active',
 assurance:'aal2',principalId:h,sessionPrincipalId:h,sessionBinding:createHash('sha256').update(h).digest('hex'),
 issuedAtMs:NOW-60000,lastSeenAtMs:NOW-1000,checkedAtMs:NOW,expiresAtMs:NOW+60000,
 roles:['ops'],grants:[{capability:'overview.read',scope:{kind:'platform'}}]});
function harness(overrides={}){
 const calls=[];
 const handler=createFixtureOverviewEndpoint({origin,now:()=>NOW,
  verifyCurrent:async h=>{calls.push(['verify',h]);return {id:h};},
  loadGrants:async({sessionHandle,identity})=>{calls.push(['grants',sessionHandle]);assert.equal(identity.id,sessionHandle);return snapshot(sessionHandle);},
  consumeQuota:async()=>true,readOverview:async()=>({registeredAccounts:1,activeOwners:1,paidSubscriptions:0,monthlyRecurringTwd:0}),
  recordActivity:async({sessionHandle,identity,snapshot:s})=>{calls.push(['audit',sessionHandle]);assert.equal(identity.id,sessionHandle);assert.equal(s.principalId,sessionHandle);return true;},...overrides});
 return {calls,handler};
}
test('every recheck verifies current identity and loads grants; audit uses second proof only',async()=>{
 const h=harness();const r=await h.handler(req());assert.equal(r.status,200);
 assert.deepEqual(h.calls.map(c=>c[0]),['verify','grants','verify','grants','audit','verify','grants']);
});
for(const [label,headers] of [
 ['absent',{}],['product authorization',{authorization:'Bearer fixture'}],['mixed authorization',{authorization:'Bearer fixture',cookie:cookie(S)}],
 ['pending only',{cookie:'__Host-stallight-admin-pending='+S}],['duplicate',{cookie:cookie(S)+'; '+cookie(T)}],
 ['malformed',{cookie:cookie('invalid')}],['oversized',{cookie:cookie(S)+'; x='+'x'.repeat(8192)}]
])test('deny '+label+' without identity or database port',async()=>{
 const h=harness();assert.equal((await h.handler(req(headers))).status,403);assert.deepEqual(h.calls,[]);
});
test('parallel requests never mix proofs or audit context',async()=>{
 const h=harness();const rs=await Promise.all([h.handler(req()),h.handler(req({cookie:cookie(T)}))]);
 assert.deepEqual(rs.map(r=>r.status),[200,200]);
 assert.deepEqual(h.calls.filter(c=>c[0]==='audit').map(c=>c[1]).sort(),[S,T]);
 assert.equal(h.calls.filter(c=>c[0]==='verify').length,6);
});
test('provider unavailable on later check denies before audit',async()=>{
 let count=0;const h=harness({verifyCurrent:async h=>++count===1?{id:h}:null});
 assert.equal((await h.handler(req())).status,403);assert.equal(count,2);assert.ok(!h.calls.some(c=>c[0]==='audit'));
});
