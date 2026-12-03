import test from 'node:test';
import assert from 'node:assert/strict';
import { createReadBoundary } from './read-boundary.mjs';
const ORIGIN='https://admin.example.invalid', PATH='/api/admin/v1/overview', NOW=1_800_000_000_000;
const valid = overrides => ({identityKind:'platform_admin',audience:'stallight-admin',
  principalState:'active',sessionState:'active',assurance:'aal2',principalId:'synthetic-admin',
  sessionPrincipalId:'synthetic-admin',sessionBinding:'a'.repeat(64),issuedAtMs:NOW-60000,lastSeenAtMs:NOW-1000,
  checkedAtMs:NOW,expiresAtMs:NOW+60000,roles:['ops'],
  grants:[{capability:'overview.read',scope:{kind:'platform'}}],...overrides});
const source = {registeredAccounts:null,activeOwners:0,paidSubscriptions:null,monthlyRecurringTwd:null,
  extraPrivateField:'synthetic-private'};
const request = (init={},url=ORIGIN+PATH) => new Request(url,init);
function harness(overrides={}) {
  const calls=[];
  const base={origin:ORIGIN,now:()=>NOW,
    resolveIdentity:async()=>{calls.push('identity');return valid();},
    consumeQuota:async()=>{calls.push('quota');return true;},
    readOverview:async()=>{calls.push('read');return source;},
    appendAudit:async event=>{calls.push('audit');assert.deepEqual(event,{principalId:'synthetic-admin',
      capability:'overview.read',scopeKind:'platform',outcome:'authorized_read',occurredAtMs:NOW});return true;}};
  return {handle:createReadBoundary({...base,...overrides}),calls};
}
test('authorized read returns only allowlisted DTO and writes minimal audit before response',async()=>{
  const {handle,calls}=harness();
  const res=await handle(request());
  assert.equal(res.status,200);
  assert.equal(res.headers.get('cache-control'),'no-store');
  const {extraPrivateField: _ignored,...expected}=source;
  assert.deepEqual(await res.json(),{data:expected});
  assert.deepEqual(calls,['identity','quota','read','identity','audit','identity']);
});
for(const [name,req,status] of [
  ['wrong host',request({},'https://app.example.invalid'+PATH),404],
  ['wrong path',request({},ORIGIN+'/api/admin/v1/members'),404],
  ['query',request({},ORIGIN+PATH+'?scope=all'),404],
  ['POST',request({method:'POST'}),405],['DELETE',request({method:'DELETE'}),405],
  ['cross origin',request({headers:{origin:'https://app.example.invalid'}}),403],
  ['null origin',request({headers:{origin:'null'}}),403],
  ['same-site not same-origin',request({headers:{'sec-fetch-site':'same-site'}}),403],
  ['cross-site',request({headers:{'sec-fetch-site':'cross-site'}}),403],
]) test('request gate: '+name,async()=>{
  const {handle,calls}=harness();const res=await handle(req);
  assert.equal(res.status,status);assert.deepEqual(calls,[]);
});
for(const [name,snapshot] of [
  ['anonymous',null],['owner role',valid({roles:['owner']})],['revoked',valid({sessionState:'revoked'})],
  ['missing session binding',valid({sessionBinding:undefined})],['malformed session binding',valid({sessionBinding:'invalid'})],
  ['no MFA',valid({assurance:'aal1'})],['no grant',valid({grants:[]})],
  ['wrong audience',valid({audience:'stallight-app'})],
]) test('identity denial: '+name,async()=>{
  const {handle,calls}=harness({resolveIdentity:async()=>snapshot});
  const res=await handle(request({headers:{'x-admin-role':'super_admin'}}));
  assert.equal(res.status,403);assert.deepEqual(calls,[]);
});
for(const [name,overrides,status] of [
  ['no resolver',{resolveIdentity:undefined},503],
  ['invalid config',{origin:'https://admin.example.invalid/'},503],
  ['quota exhausted',{consumeQuota:async()=>false},429],
  ['quota unavailable',{consumeQuota:async()=>null},503],
  ['quota error',{consumeQuota:async()=>{throw Error('secret synthetic error');}},503],
  ['read error',{readOverview:async()=>{throw Error('secret synthetic error');}},503],
  ['audit unavailable',{appendAudit:async()=>false},503],
  ['audit error',{appendAudit:async()=>{throw Error('secret synthetic error');}},503],
  ['negative metric',{readOverview:async()=>({...source,activeOwners:-1})},503],
  ['missing metric',{readOverview:async()=>({activeOwners:0})},503],
]) test('fail closed: '+name,async()=>{
  const {handle}=harness(overrides);const res=await handle(request());
  assert.equal(res.status,status);
  assert.equal(res.headers.get('cache-control'),'no-store');
  const body=await res.json();assert.deepEqual(Object.keys(body),['error']);
});
for(const [label,second] of [
  ['revoked',valid({sessionState:'revoked'})],
  ['different actor',valid({principalId:'other',sessionPrincipalId:'other'})],
  ['grant withdrawn',valid({grants:[]})],
  ['same actor different session',valid({sessionBinding:'b'.repeat(64)})],
  ['same actor changed issuance',valid({issuedAtMs:NOW-50000})],
]) test('recheck before disclosure: '+label,async()=>{
  let count=0;
  const {handle,calls}=harness({resolveIdentity:async()=>++count===1?valid():second});
  assert.equal((await handle(request())).status,403);
  assert.equal(count,2);assert.deepEqual(calls,['quota','read']);
});
test('one request never authorizes a later request',async()=>{
  let count=0;
  const {handle}=harness({resolveIdentity:async()=>++count<=3?valid():null});
  assert.equal((await handle(request())).status,200);
  assert.equal((await handle(request())).status,403);
});

for(const [label,third] of [
  ['revocation during audit',valid({sessionState:'revoked'})],
  ['grant withdrawal during audit',valid({grants:[]})],
  ['session substitution during audit',valid({sessionBinding:'b'.repeat(64)})],
  ['missing identity during audit',null],
]) test('final disclosure check: '+label,async()=>{
  let count=0,audit=0;
  const {handle}=harness({resolveIdentity:async()=>++count<=2?valid():third,
    appendAudit:async()=>{audit++;return true;}});
  const res=await handle(request());
  assert.equal(res.status,403);assert.deepEqual(await res.json(),{error:'forbidden'});
  assert.equal(count,3);assert.equal(audit,1);
});
test('internal session binding never appears in response or audit',async()=>{
  let event;
  const {handle}=harness({appendAudit:async input=>{event=input;return true;}});
  const res=await handle(request());
  assert.equal(res.status,200);
  assert.ok(!JSON.stringify(event).includes('a'.repeat(64)));
  assert.ok(!(await res.text()).includes('a'.repeat(64)));
});
