import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createFixtureOverviewActivity} from './postgres-overview-activity.mjs';
const NOW=1800000000000, H='a'.repeat(43);
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const hash=x=>createHash('sha256').update(x).digest('hex');
const identity={userId:id(1),providerSessionId:id(2),assurance:'aal2',verifiedTotp:true,expiresAtMs:NOW+60000};
const snapshot={identityKind:'platform_admin',audience:'stallight-admin',principalState:'active',sessionState:'active',
  assurance:'aal2',principalId:id(3),sessionPrincipalId:id(3),sessionBinding:hash('stallight-admin-read-binding:v1:'+H),
  issuedAtMs:NOW-60000,lastSeenAtMs:NOW-1000,checkedAtMs:NOW,expiresAtMs:NOW+60000,roles:['ops'],
  grants:[{capability:'overview.read',scope:{kind:'platform'}}]};
const input={sessionHandle:H,identity,snapshot};
test('uses only fixed SQL, opaque digest, trusted identity and audit UUID',async()=>{
  const record=createFixtureOverviewActivity({now:()=>NOW,query:async(sql,values)=>{
    assert.equal(sql,'SELECT admin_fixture.record_overview_activity($1,$2,$3,$4,$5,$6,$7) AS recorded');
    assert.deepEqual(values.slice(0,6),[hash(H),id(3),id(1),id(2),snapshot.issuedAtMs,identity.expiresAtMs]);
    assert.match(values[6],/^[a-f0-9-]{36}$/);assert.ok(!values.includes(H));
    return {rowCount:1,rows:[{recorded:true}]};
  }});assert.equal(await record(input),true);
});
for(const [name,overrides] of [
  ['missing identity',{identity:null}],['wrong assurance',{identity:{...identity,assurance:'aal1'}}],
  ['missing factor',{identity:{...identity,verifiedTotp:false}}],
  ['expired identity',{identity:{...identity,expiresAtMs:NOW}}],
  ['wrong binding',{sessionHandle:'b'.repeat(43)}],['missing binding',{snapshot:{...snapshot,sessionBinding:null}}],
  ['revoked session',{snapshot:{...snapshot,sessionState:'revoked'}}],
  ['missing grant',{snapshot:{...snapshot,grants:[]}}],
  ['idle boundary',{snapshot:{...snapshot,issuedAtMs:NOW-1800000,lastSeenAtMs:NOW-1800000}}],
  ['stale snapshot',{snapshot:{...snapshot,checkedAtMs:NOW-31000,lastSeenAtMs:NOW-31000}}],
  ['provider expiry mismatch',{snapshot:{...snapshot,expiresAtMs:NOW+60001}}],
])test('does not touch denied '+name,async()=>{
  let called=false;
  const record=createFixtureOverviewActivity({now:()=>NOW,query:async()=>{called=true;}});
  assert.equal(await record({...input,...overrides}),false);assert.equal(called,false);
});
for(const [label,result] of [['false',{rowCount:1,rows:[{recorded:false}]}],['string',{rowCount:1,rows:[{recorded:'true'}]}],['missing',{rowCount:0,rows:[]}]])
test('rejects '+label+' storage result',async()=>assert.equal(await createFixtureOverviewActivity({now:()=>NOW,query:async()=>result})(input),false));
test('database failure denies without retry',async()=>{
  let attempts=0;const record=createFixtureOverviewActivity({now:()=>NOW,query:async()=>{attempts++;throw Error('fixture');}});
  assert.equal(await record(input),false);assert.equal(attempts,1);
});

test('null and nonobject activity input deny without throwing or querying',async()=>{
 let calls=0;const record=createFixtureOverviewActivity({now:()=>NOW,query:async()=>{calls++;}});
 for(const input of [null,undefined,false,1,'invalid'])assert.equal(await record(input),false);
 assert.equal(calls,0);
});
