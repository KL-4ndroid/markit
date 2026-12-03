import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createAuthTransport} from './auth-transport.mjs';
import {createFixtureLogoutReserve} from './postgres-logout-reserve.mjs';
const origin='https://admin.example.invalid', S='a'.repeat(43), P='b'.repeat(43);
const cookie='__Host-stallight-admin-session='+S;
const hash=x=>createHash('sha256').update(x).digest('hex');
const req=(action='logout',headers={},extra={})=>new Request(origin+'/api/admin/v1/auth',{method:'POST',
  headers:{origin,'x-stallight-admin-request':'1','content-type':'application/json',cookie,...headers},
  body:JSON.stringify({action,...extra})});
function harness({ingress=false,logout=true,admitted=true,actionable=true,reserved=true,ended=true,port=true}={}){
  const calls=[];
  const reserve=createFixtureLogoutReserve({admit:async()=>{calls.push('admit');return admitted;},
    query:async(sql,values)=>{calls.push('lookup');assert.equal(sql,'SELECT admin_fixture.lookup_fixture_logout($1::text,$2::text) AS actionable');assert.deepEqual(values,[hash(S),null]);assert.ok(!sql.includes(S));return {rowCount:1,rows:[{actionable}]};},
    takeQuota:async({kind})=>{calls.push(kind);return reserved;}});
  const handler=createAuthTransport({origin,now:Date.now,
    flow:{begin:async()=>{calls.push('begin');return null;},prepare:async()=>{calls.push('prepare');return null;},complete:async()=>{calls.push('complete');return null;}},
    takeQuota:async({kind})=>{calls.push(kind);return kind==='ingress'?ingress:logout;},
    issueSession:async()=>null,endSession:async()=>{calls.push('end');return ended;},reserveLogout:port?reserve:undefined});
  return {calls,handler};
}
for(const [label,config,expectedCalls] of [
  ['login ingress exhausted',{},['ingress','admit','lookup','logout_reserve','end']],
  ['ordinary logout exhausted',{ingress:true,logout:false},['ingress','logout','admit','lookup','logout_reserve','end']],
])test(label,async()=>{
  const h=harness(config);const r=await h.handler(req());
  assert.equal(r.status,200);assert.deepEqual(await r.json(),{status:'signed_out'});
  assert.equal(r.headers.getSetCookie().length,2);assert.deepEqual(h.calls,expectedCalls);
});
for(const [label,config,status,calls] of [
  ['untrusted ingress',{admitted:false},429,['ingress','admit']],
  ['unavailable ingress proof',{admitted:null},503,['ingress','admit']],
  ['unknown handle',{actionable:false},429,['ingress','admit','lookup']],
  ['ambiguous lookup',{actionable:'true'},503,['ingress','admit','lookup']],
  ['reserve exhausted',{reserved:false},429,['ingress','admit','lookup','logout_reserve']],
  ['reserve unavailable',{reserved:null},503,['ingress','admit','lookup','logout_reserve']],
  ['revocation failure',{ended:false},503,['ingress','admit','lookup','logout_reserve','end']],
  ['normal quota database unavailable',{ingress:null},503,['ingress']],
  ['reserve not configured',{port:false},429,['ingress']],
])test(label,async()=>{
  const h=harness(config);const r=await h.handler(req());
  assert.equal(r.status,status);assert.equal(r.headers.get('set-cookie'),null);assert.deepEqual(h.calls,calls);
});
for(const [label,request,status,calls] of [
  ['no cookie',req('logout',{cookie:''}),429,['ingress']],
  ['non logout',req('begin',{}, {email:'fixture@example.invalid',password:'fixture-only'}),429,['ingress']],
  ['extra field',req('logout',{}, {role:'super_admin'}),429,['ingress']],
  ['oversized body',req('logout',{}, {padding:'x'.repeat(4097)}),429,['ingress']],
  ['cross origin',req('logout',{origin:'https://other.example.invalid'}),403,[]],
  ['duplicate cookie',req('logout',{cookie:cookie+'; '+cookie}),403,[]],
])test('reserve never used for '+label,async()=>{
  const h=harness();const r=await h.handler(request);assert.equal(r.status,status);assert.deepEqual(h.calls,calls);
});
test('normal admitted logout does not consume reserve',async()=>{
  const h=harness({ingress:true});assert.equal((await h.handler(req())).status,200);
  assert.deepEqual(h.calls,['ingress','logout','end']);
});
test('pending-only cancellation checks hashed handle',async()=>{
  const reserve=createFixtureLogoutReserve({admit:async()=>true,query:async(_sql,values)=>{
    assert.deepEqual(values,[null,hash(P)]);return {rowCount:1,rows:[{actionable:true}]};
  },takeQuota:async()=>true});
  assert.equal(await reserve({request:{},sessionHandle:null,pendingHandle:P}),true);
});

test('invalid reserve input denies without admission or query',async()=>{
 const reserve=createFixtureLogoutReserve({admit:async()=>assert.fail('admission'),query:async()=>assert.fail('query'),takeQuota:async()=>assert.fail('quota')});
 for(const input of [null,undefined,{},false,1,'invalid'])assert.equal(await reserve(input),false);
});
