import test from 'node:test';
import assert from 'node:assert/strict';
import {createFixtureReadQuota} from './postgres-read-quota.mjs';
import {createFixtureIngressAdmission,createFixtureAdmittedOverview} from './fixture-ingress-admission.mjs';
const origin='https://admin.example.invalid',url=origin+'/api/admin/v1/overview',P='00000000-0000-4000-8000-000000000701';
const row=allowed=>({rowCount:1,rows:[{allowed}]});
test('three fixed counters; principal is validated but never reaches SQL',async()=>{
 const args=[];const q=createFixtureReadQuota(async(sql,values)=>{args.push(values);assert.equal(sql,'SELECT admin_fixture.consume_read_quota($1::text) AS allowed');return row(true);});
 assert.equal(await q.takeReadIngress(),true);assert.equal(await q.takeOverview({principalId:P,capability:'overview.read'}),true);
 assert.equal(await q.takeLogoutLookup(),true);assert.deepEqual(args,[['read_ingress'],['overview'],['logout_lookup']]);
});
test('unknown capability and invalid principal do not query',async()=>{
 let calls=0;const q=createFixtureReadQuota(async()=>{calls++;return row(true);});
 for(const input of [null,{}, {principalId:P,capability:'member.read_minimal'},{principalId:'invalid',capability:'overview.read'}])
  assert.equal(await q.takeOverview(input),null);
 assert.equal(calls,0);
});
for(const [label,result,expected] of [['limited',row(false),false],['missing',row(null),null],['ambiguous',row('true'),null],['empty',{rowCount:0,rows:[]},null]])
 test('quota result '+label,async()=>assert.equal(await createFixtureReadQuota(async()=>result).takeReadIngress(),expected));
test('quota failure is unavailable',async()=>assert.equal(await createFixtureReadQuota(async()=>{throw Error('fixture');}).takeLogoutLookup(),null));
const request=(options={})=>new Request(url,options);
test('only server-held proof admits; forged header cannot substitute',async()=>{
 const trusted=new WeakSet();let calls=0;
 const admit=createFixtureIngressAdmission({verifyIngress:async r=>trusted.has(r),takeQuota:async()=>{calls++;return true;}});
 const forged=request({headers:{'x-trusted-ingress':'true','x-forwarded-for':'127.0.0.1'}});
 assert.equal(await admit(forged),false);assert.equal(calls,0);
 const r=request();trusted.add(r);assert.equal(await admit(r),true);assert.equal(calls,1);
});
for(const [label,proof,expected] of [['denied',false,false],['missing',undefined,null],['string','true',null]])
 test('admission rejects '+label+' proof before quota',async()=>{
  let calls=0;const admit=createFixtureIngressAdmission({verifyIngress:async()=>proof,takeQuota:async()=>{calls++;return true;}});
  assert.equal(await admit(request()),expected);assert.equal(calls,0);
 });
test('aborted request never consumes quota after proof lookup',async()=>{
 const c=new AbortController();let calls=0;
 const admit=createFixtureIngressAdmission({verifyIngress:async()=>{c.abort();return true;},takeQuota:async()=>{calls++;return true;}});
 assert.equal(await admit(request({signal:c.signal})),null);assert.equal(calls,0);
});
for(const [label,allowed,status] of [['allowed',true,200],['limited',false,429],['unavailable',null,503],['ambiguous','true',503]])
 test('overview ingress '+label,async()=>{
  let calls=0;const run=createFixtureAdmittedOverview({origin,admit:async()=>allowed,overview:async()=>{calls++;return new Response('ok');}});
  const r=await run(request());assert.equal(r.status,status);assert.equal(calls,status===200?1:0);
 });
test('cross-origin and wrong method/path never reach ingress',async()=>{
 let calls=0;const run=createFixtureAdmittedOverview({origin,admit:async()=>{calls++;return true;},overview:async()=>new Response()});
 for(const [r,status] of [[request({headers:{origin:'https://other.example.invalid'}}),403],[request({method:'POST'}),405],
  [new Request(url+'?x=1'),404]])assert.equal((await run(r)).status,status);
 assert.equal(calls,0);
});
