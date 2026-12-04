import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createFixtureRbacReader } from './postgres-rbac-reader.mjs';
import { evaluateReadPolicy, POLICY_ROLES, READ_CAPABILITIES } from './read-policy.mjs';

const NOW=1800000000000;
const U='00000000-0000-4000-8000-000000000011', P='00000000-0000-4000-8000-000000000012', S='00000000-0000-4000-8000-000000000013';
const H='a'.repeat(43), identity={userId:U,providerSessionId:S,assurance:'aal2',verifiedTotp:true,expiresAtMs:NOW+600000};
const overview={capability:'overview.read',scope:{kind:'platform'}};
const member={capability:'member.read_minimal',scope:{kind:'account',id:'fixture-a'}};
const fixture=overrides=>({principal_id:P,provider_user_id:U,provider_session_id:S,
  issued_at:new Date(NOW-60000),last_seen_at:new Date(NOW-1000),checked_at:new Date(NOW),expires_at:new Date(NOW+60000),
  roles:['ops'],grants:[overview,member],...overrides});
const load=async (row=fixture(),overrides={})=>createFixtureRbacReader({now:()=>NOW,query:async()=>({rowCount:1,rows:[row]}),...overrides})({sessionHandle:H,identity});
const allow=(snapshot,request=overview)=>evaluateReadPolicy(snapshot,request,NOW).allowed;

test('query binds only opaque digest and trusted provider identity; projected snapshot is immutable',async()=>{
  let queries=0;
  const snapshot=await load(fixture({providerToken:'never-return',other:'never-return'}),{query:async(sql,args)=>{
    queries++;
    assert.deepEqual(args,[createHash('sha256').update(H).digest('hex'),U,S,identity.expiresAtMs]);
    assert.ok(!sql.includes(H)&&!args.includes(H));
    assert.equal(sql,'SELECT * FROM admin_fixture.load_fixture_rbac($1::text,$2::uuid,$3::uuid,$4::bigint)');
    sql=readFileSync(new URL('./sql/admin-rbac-fixture.sql',import.meta.url),'utf8');
    assert.match(sql,/s\.handle_digest=\$1 AND l\.provider_user_id=\$2 AND s\.provider_session_id=\$3/);
    assert.match(sql,/a\.revoked_at IS NULL/);assert.match(sql,/g\.revoked_at IS NULL/);
    assert.match(sql,/a\.id=g\.assignment_id/);assert.match(sql,/p\.state='active'/);
    return {rowCount:1,rows:[fixture({providerToken:'never-return'})]};
  }});
  assert.equal(queries,1); assert.equal(snapshot.principalId,P);
  assert.equal(snapshot.sessionBinding,createHash('sha256').update('stallight-admin-read-binding:v1:').update(H).digest('hex'));
  assert.notEqual(snapshot.sessionBinding,createHash('sha256').update(H).digest('hex')); assert.equal(allow(snapshot),true);
  assert.equal(allow(snapshot,member),true);
  assert.equal(allow(snapshot,{...member,scope:{kind:'account',id:'fixture-b'}}),false);
  assert.ok(!JSON.stringify(snapshot).includes('never-return'));assert.ok(!JSON.stringify(snapshot).includes(H));
  assert.ok(Object.isFrozen(snapshot)&&Object.isFrozen(snapshot.roles)&&Object.isFrozen(snapshot.grants[0].scope));
});

test('SQL seed catalog is exactly the existing role/capability/scope matrix',()=>{
  const sql=readFileSync(new URL('./sql/admin-rbac-fixture.sql',import.meta.url),'utf8');
  const values=sql.split('INSERT INTO admin_fixture.admin_role_capabilities VALUES')[1].split(';')[0];
  const entries=[...values.matchAll(/\('([^']+)','([^']+)','([^']+)'\)/g)].map(m=>m.slice(1));
  assert.equal(entries.length,21);assert.equal(new Set(entries.map(x=>x.join('|'))).size,21);
  assert.deepEqual([...new Set(entries.map(x=>x[0]))].sort(),[...POLICY_ROLES].sort());
  assert.deepEqual([...new Set(entries.map(x=>x[1]))].sort(),[...READ_CAPABILITIES].sort());
  const actual=new Set(entries.map(x=>x.join('|')));
  const expected=new Set();
  for(const role of POLICY_ROLES) for(const cap of READ_CAPABILITIES) for(const kind of ['platform','account','owner','ticket']){
    const grant={capability:cap,scope:kind==='platform'?{kind}:{kind,id:'fixture-scope'}};
    const s={identityKind:'platform_admin',audience:'stallight-admin',principalState:'active',sessionState:'active',assurance:'aal2',principalId:P,sessionPrincipalId:P,issuedAtMs:NOW-60000,lastSeenAtMs:NOW-1000,checkedAtMs:NOW,expiresAtMs:NOW+60000,roles:[role],grants:[grant]};
    if(allow(s,grant))expected.add([role,cap,kind].join('|'));
  }
  assert.deepEqual([...actual].sort(),[...expected].sort());
});

for(const [name,proof] of [
  ['missing identity',undefined],['malformed subject',{...identity,userId:'fake'}],['wrong session format',{...identity,providerSessionId:'fake'}],
  ['aal1',{...identity,assurance:'aal1'}],['missing TOTP',{...identity,verifiedTotp:false}],['expired identity',{...identity,expiresAtMs:NOW}],
  ['malformed expiry',{...identity,expiresAtMs:Infinity}],['no assurance',{...identity,assurance:undefined}],
])test('no database call for '+name,async()=>{
  let called=false;
  const resolver=createFixtureRbacReader({now:()=>NOW,query:async()=>{called=true;throw Error('must not query');}});
  assert.equal(await resolver({sessionHandle:H,identity:proof}),null);assert.equal(called,false);
});
for(const value of ['',null,'a'.repeat(42),'%invalid'.repeat(7)])test('reject invalid handle '+String(value).slice(0,8),async()=>{
  let called=false;
  const resolver=createFixtureRbacReader({now:()=>NOW,query:async()=>{called=true;}});
  assert.equal(await resolver({sessionHandle:value,identity}),null);assert.equal(called,false);
});
for(const [name,overrides] of [
  ['different subject',{provider_user_id:P}],['different session',{provider_session_id:P}],['invalid principal',{principal_id:'invalid'}],
  ['product role',{roles:['owner']}],['unknown role',{roles:['ops','other']}],['duplicate roles',{roles:['ops','ops']}],['no roles',{roles:[]}],
  ['no grants',{grants:[]}],['null grant',{grants:[null]}],['malformed role grants',{grants:[{capability:'audit.read',scope:{kind:'platform'}}]}],
  ['write capability',{grants:[{capability:'billing.refund',scope:{kind:'platform'}}]}],['wildcard',{grants:[{capability:'*',scope:{kind:'platform'}}]}],
  ['wildcard scope',{grants:[{...member,scope:{kind:'account',id:'all'}}]}],['cross-scope',{grants:[{...member,scope:{kind:'ticket',id:'fixture-a'}}]}],
  ['extra platform id',{grants:[{...overview,scope:{kind:'platform',id:'all'}}]}],['extra field',{grants:[{...overview,unsafe:true}]}],
  ['duplicate grants',{grants:[overview,overview]}],['expired session',{expires_at:new Date(NOW)}],['provider expiry exceeded',{expires_at:new Date(identity.expiresAtMs+1)}],
  ['idle boundary',{issued_at:new Date(NOW-1800001),last_seen_at:new Date(NOW-1800000)}],['stale check',{checked_at:new Date(NOW-31000),last_seen_at:new Date(NOW-31000)}],
  ['future check',{checked_at:new Date(NOW+1)}],['invalid database date',{checked_at:'2026-01-01'}],
])test('fail closed for '+name,async()=>assert.equal(await load(fixture(overrides)),null));

test('super_admin does not inherit operations or wildcard permissions',async()=>{
  const grant={capability:'audit.read',scope:{kind:'platform'}};
  const s=await load(fixture({roles:['super_admin'],grants:[grant]}));
  assert.ok(s);assert.equal(allow(s,grant),true);assert.equal(allow(s),false);assert.equal(allow(s,member),false);
});
test('fresh lookup observes revocation without cached snapshots',async()=>{
  let rows=[fixture()];let calls=0;
  const resolver=createFixtureRbacReader({now:()=>NOW,query:async()=>{calls++;return {rowCount:rows.length,rows};}});
  assert.equal(allow(await resolver({sessionHandle:H,identity})),true);
  rows=[fixture({grants:[member]})];assert.equal(allow(await resolver({sessionHandle:H,identity})),false);
  rows=[];assert.equal(await resolver({sessionHandle:H,identity}),null);assert.equal(calls,3);
});
for(const [name,query] of [
  ['database unavailable',async()=>{throw Error('private database error');}],['empty result',async()=>({rowCount:0,rows:[]})],
  ['ambiguous result',async()=>({rowCount:2,rows:[fixture(),fixture()]})],['malformed result',async()=>({rowCount:1,rows:null})],
])test('deny '+name,async()=>assert.equal(await load(fixture(),{query}),null));
test('deny provider expiry during query and clock regression',async()=>{
  for(const finish of [identity.expiresAtMs,NOW-1]){
    let n=0;assert.equal(await load(fixture(),{now:()=>n++===0?NOW:finish}),null);
  }
});

test('invalid resolver input denies without querying',async()=>{
  const resolver=createFixtureRbacReader({now:()=>NOW,query:async()=>assert.fail('must not query')});
  for(const value of [null,undefined,[],false,'invalid']) assert.equal(await resolver(value),null);
});
