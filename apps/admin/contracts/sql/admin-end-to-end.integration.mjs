// Real disposable PG17 + synthetic SDK-shaped provider. No network or real accounts.
import assert from 'node:assert/strict';
import pg from 'pg';
import {createHash} from 'node:crypto';
import {createProviderIdentity} from '../provider-identity.mjs';
import {createProviderMfa} from '../provider-mfa.mjs';
import {createPendingLoginVault,createPendingLoginFlow} from '../pending-login.mjs';
import {createFixturePendingStore} from '../postgres-session-store.mjs';
import {createAccessEnvelope} from '../access-envelope.mjs';
import {createFixtureAccessLifecycle} from '../postgres-access-lifecycle.mjs';
import {createFixtureSessionLifecycle} from '../postgres-session-lifecycle.mjs';
import {createFixtureRbacReader} from '../postgres-rbac-reader.mjs';
import {createFixtureOverviewActivity} from '../postgres-overview-activity.mjs';
import {createFixtureAuthQuota} from '../postgres-auth-quota.mjs';
import {createFixtureLogoutReserve} from '../postgres-logout-reserve.mjs';
import {createAuthTransport} from '../auth-transport.mjs';
import {createFixtureOverviewEndpoint} from '../fixture-overview-endpoint.mjs';
import {createFixtureReadQuota} from '../postgres-read-quota.mjs';
import {createFixtureIngressAdmission,createFixtureAdmittedOverview} from '../fixture-ingress-admission.mjs';
const socket=process.argv[2];assert.ok(socket&&/^\/tmp\/stallight-admin-socket-[A-Za-z0-9]+$/.test(socket));
const pool=new pg.Pool({host:socket,port:5432,user:'postgres',database:'admin_fixture_db',max:6,connectionTimeoutMillis:5000,statement_timeout:10000});
const roles=new Set(['fixture_lifecycle_writer','fixture_access_reader','fixture_access_cleanup','fixture_login_store','fixture_rbac_reader','fixture_activity_writer','fixture_quota_store','fixture_logout_lookup','fixture_read_quota']);
const tx=(role,serial=true)=>async work=>{
 assert.ok(role===null||roles.has(role));const c=await pool.connect();
 try{await c.query(serial?'BEGIN ISOLATION LEVEL SERIALIZABLE':'BEGIN');if(role)await c.query('SET LOCAL ROLE '+role);
  const result=await work((sql,values=[])=>c.query(sql,values));await c.query('COMMIT');return result;
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
};
const query=(role,serial=true)=>(sql,values=[])=>tx(role,serial)(q=>q(sql,values));
const owner=query(null),id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const P=id(601),U=id(602),A=id(603),G=id(604),F=id(605),C=id(606);
const origin='https://admin.example.invalid',providerOrigin='https://provider.example.invalid',email='e2e@example.invalid';
const user={id:U,email,email_confirmed_at:'2026-01-01T00:00:00Z'};
const sessions=new Map(),tokens=new Map();let seq=610,liveChecks=0,lastSession;
function createAuth(){
 let restored;
 return {
  signInWithPassword:async input=>{
   if(input.email!==email||input.password!=='fixture-password')return {error:{message:'denied'}};
   const s={id:id(seq++),active:true,aal:'aal1',factorId:null,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+600};
   sessions.set(s.id,s);lastSession=s;
   const access='fixture-access-one-'+s.id,refresh='fixture-refresh-'+s.id;
   tokens.set(access,{s,aal:'aal1'});s.refresh=refresh;
   return {data:{user,session:{access_token:access,refresh_token:refresh}}};
  },
  getClaims:async access=>{
    const t=tokens.get(access);
    if(!t) return {error:{message:'unknown'}};
    const amr=[{method:'password',timestamp:t.s.iat}];
    if(t.aal==='aal2') amr.push({method:'totp',timestamp:t.s.iat});
    return {data:{claims:{iss:providerOrigin+'/auth/v1',aud:'authenticated',role:'authenticated',
      sub:U,session_id:t.s.id,iat:t.s.iat,exp:t.s.exp,aal:t.aal,amr}}};
  },
  getUser:async access=>tokens.has(access)?{data:{user}}:{error:{message:'unknown'}},
  setSession:async input=>{const t=tokens.get(input.access_token);if(!t||t.s.refresh!==input.refresh_token)return {error:{message:'denied'}};
   restored=t.s;return {data:{session:input}};},
  mfa:{
   listFactors:async()=>({data:{totp:[{id:F,status:'verified'}]}}),
   challenge:async input=>input.factorId===F?{data:{id:C}}:{error:{message:'denied'}},
   verify:async input=>{
    if(!restored||input.factorId!==F||input.challengeId!==C||input.code!=='012345')return {error:{message:'denied'}};
    restored.aal='aal2';restored.factorId=F;
    const access='fixture-access-two-'+restored.id;tokens.set(access,{s:restored,aal:'aal2'});
    return {data:{access_token:access,refresh_token:restored.refresh}};
   }
  }
 };
}
const identity=createProviderIdentity({origin:providerOrigin,enrolledEmail:email,enrolledUserId:U,createAuth,now:Date.now,
 checkLiveSession:async({userId,providerSessionId})=>{liveChecks++;const s=sessions.get(providerSessionId);
  return s?{userId,providerSessionId,active:s.active,sessionAssurance:s.aal,verifiedTotp:true,
    sessionTotpVerified:s.factorId===F,checkedAtMs:Date.now()}:null;}});
const mfa=createProviderMfa({createAuth,identity});
const vault=createPendingLoginVault({key:Buffer.alloc(32,8),store:createFixturePendingStore(query('fixture_login_store')),now:Date.now});
const flow=createPendingLoginFlow({identity,mfa,vault,now:Date.now});
const envelope=createAccessEnvelope({keys:new Map([['fixture',Buffer.alloc(32,7)]]),activeKeyId:'fixture',now:Date.now});
const access=createFixtureAccessLifecycle({transaction:tx('fixture_lifecycle_writer'),readQuery:query('fixture_access_reader'),cleanupQuery:query('fixture_access_cleanup'),envelope,verifyAccess:identity.verifyMfaSession,now:Date.now});
const lifecycle=createFixtureSessionLifecycle({query:query('fixture_lifecycle_writer'),verifyIdentity:async p=>identity.verifyMfaSession(p.providerSession.accessToken,p.identity.providerSessionId),now:Date.now});
const quota=createFixtureAuthQuota(query('fixture_quota_store',false));
const readQuota=createFixtureReadQuota(query('fixture_read_quota',false));
// Synthetic server provenance only. Never infer from a client-supplied header.
const trusted=new WeakSet(),verifyIngress=async r=>trusted.has(r);
const reserve=createFixtureLogoutReserve({admit:createFixtureIngressAdmission({verifyIngress,takeQuota:readQuota.takeLogoutLookup}),query:query('fixture_logout_lookup'),takeQuota:quota});
const auth=createAuthTransport({origin,flow,takeQuota:quota,issueSession:access.issueSession,endSession:lifecycle.endSession,reserveLogout:reserve,now:Date.now});
const read=createFixtureRbacReader({query:query('fixture_rbac_reader'),now:Date.now});
const activity=createFixtureOverviewActivity({query:query('fixture_activity_writer'),now:Date.now});
const data={registeredAccounts:2,activeOwners:1,paidSubscriptions:0,monthlyRecurringTwd:0};
let reads=0,readHook=async()=>{};
const rawOverview=createFixtureOverviewEndpoint({origin,verifyCurrent:access.verifyCurrent,loadGrants:read,
 recordActivity:activity,consumeQuota:readQuota.takeOverview,readOverview:async()=>{reads++;await readHook();return {...data,privateFixture:'not disclosed'};},now:Date.now});
const overview=createFixtureAdmittedOverview({origin,admit:createFixtureIngressAdmission({verifyIngress,takeQuota:readQuota.takeReadIngress}),overview:rawOverview});
const pendingName='__Host-stallight-admin-pending',sessionName='__Host-stallight-admin-session';
const call=(input,cookie='')=>{const r=new Request(origin+'/api/admin/v1/auth',{method:'POST',headers:{origin,'x-stallight-admin-request':'1','content-type':'application/json',cookie},body:JSON.stringify(input)});trusted.add(r);return auth(r);};
const get=(cookie='',extra={})=>{const r=new Request(origin+'/api/admin/v1/overview',{headers:{cookie,...extra}});trusted.add(r);return overview(r);};
function cookieFrom(r,name){
 const value=r.headers.getSetCookie().find(x=>x.startsWith(name+'='));
 assert.ok(value);assert.match(value,/Path=\/; Secure; HttpOnly; SameSite=Strict/);
 const c=value.split(';')[0];assert.match(c.slice(name.length+1),/^[A-Za-z0-9_-]{43}$/);return c;
}
async function status(r,expected){assert.equal(r.status,200);assert.deepEqual(await r.json(),{status:expected});assert.equal(r.headers.get('cache-control'),'no-store');}
const begin=()=>call({action:'begin',email,password:'fixture-password'});
async function login(){
 const start=await begin();await status(start,'mfa_required');const p=cookieFrom(start,pendingName);
 assert.equal((await get(p)).status,403);
 const prepared=await call({action:'prepare',confirmEnrollment:false},p);await status(prepared,'challenge_required');
 const next=cookieFrom(prepared,pendingName);assert.notEqual(p,next);
 assert.equal((await call({action:'prepare',confirmEnrollment:false},p)).status,403);
 const completed=await call({action:'complete',code:'012345'},next);await status(completed,'signed_in');
 assert.ok(completed.headers.getSetCookie().some(c=>c.startsWith(pendingName+'=;')&&c.endsWith('Max-Age=0')));
 assert.equal((await call({action:'complete',code:'012345'},next)).status,403);
 return {cookie:cookieFrom(completed,sessionName),provider:lastSession};
}
const hash=h=>createHash('sha256').update(h).digest('hex');
const state=async cookie=>(await owner('SELECT s.revoked_at,EXISTS(SELECT 1 FROM admin_fixture.admin_access_envelopes e WHERE e.lifecycle_id=s.lifecycle_id) AS has_envelope FROM admin_fixture.admin_session_handles s WHERE s.handle_digest=$1',[hash(cookie.slice(sessionName.length+1))])).rows[0];
const audit=async()=>(await owner('SELECT count(*)::int AS n FROM admin_fixture.admin_read_audit WHERE principal_id=$1',[P])).rows[0].n;
try{
 await owner("INSERT INTO admin_fixture.principals(id,state) VALUES($1,'active')",[P]);
 await owner('INSERT INTO admin_fixture.admin_identity_links(principal_id,provider_user_id) VALUES($1,$2)',[P,U]);
 await owner("INSERT INTO admin_fixture.admin_role_assignments(id,principal_id,role_name) VALUES($1,$2,'ops')",[A,P]);
 await owner("INSERT INTO admin_fixture.admin_scope_grants(id,assignment_id,role_name,capability,scope_kind,scope_id) VALUES($1,$2,'ops','overview.read','platform','')",[G,A]);
 await owner('UPDATE admin_fixture.auth_quota_buckets SET used=0,window_started_at=NULL');
 await owner('UPDATE admin_fixture.read_quota_buckets SET used=0,window_started_at=NULL');
 assert.equal((await overview(new Request(origin+'/api/admin/v1/overview',{headers:{'x-trusted-ingress':'true'}}))).status,429);
 assert.equal(liveChecks,0);
 assert.equal((await get()).status,403);assert.equal((await get('',{authorization:'Bearer fixture-product'})).status,403);
 const first=await login();assert.equal((await state(first.cookie)).has_envelope,true);
 const before=liveChecks;const response=await get(first.cookie);assert.equal(response.status,200);assert.deepEqual(await response.json(),{data});
 assert.equal(liveChecks-before,3);assert.equal(await audit(),1);assert.equal(reads,1);
 assert.equal((await get(first.cookie+'; '+first.cookie)).status,403);assert.equal(reads,1);
 await owner("UPDATE admin_fixture.read_quota_buckets SET used=max_hits,window_started_at=clock_timestamp() WHERE bucket='overview'");
 assert.equal((await get(first.cookie)).status,429);assert.equal(reads,1);assert.equal(await audit(),1);
 await owner("UPDATE admin_fixture.read_quota_buckets SET used=0,window_started_at=NULL WHERE bucket='overview'");
 await owner("UPDATE admin_fixture.read_quota_buckets SET used=max_hits,window_started_at=clock_timestamp() WHERE bucket='read_ingress'");
 const checksBefore=liveChecks;assert.equal((await get(first.cookie)).status,429);assert.equal(liveChecks,checksBefore);assert.equal(reads,1);
 await owner("UPDATE admin_fixture.read_quota_buckets SET used=0,window_started_at=NULL WHERE bucket='read_ingress'");
 console.log('PASS HTTP read ingress denied before provider; overview quota denied before aggregate/audit');
 // Revocation during business read must prevent both disclosure and audit.
 readHook=async()=>{first.provider.active=false;};
 assert.equal((await get(first.cookie)).status,403);assert.equal(await audit(),1);
 readHook=async()=>{};assert.equal((await get(first.cookie)).status,403);
 // Local logout remains possible with revoked provider and exhausted ordinary quota.
 await owner("UPDATE admin_fixture.auth_quota_buckets SET used=max_hits,window_started_at=clock_timestamp() WHERE bucket='ingress'");
 const logout=await call({action:'logout'},first.cookie);await status(logout,'signed_out');
 assert.equal((await state(first.cookie)).has_envelope,false);assert.ok((await state(first.cookie)).revoked_at);
 assert.equal((await get(first.cookie)).status,403);
 console.log('PASS full HTTP password/MFA/pending replay/credential issue, current provider x3, projected overview and reserved local logout');
 await owner('UPDATE admin_fixture.auth_quota_buckets SET used=0,window_started_at=NULL');
 const second=await login();
 readHook=async()=>{await owner('UPDATE admin_fixture.admin_scope_grants SET revoked_at=clock_timestamp() WHERE id=$1',[G]);};
 assert.equal((await get(second.cookie)).status,403);assert.equal(await audit(),1);
 readHook=async()=>{};assert.equal((await get(second.cookie)).status,403);
 await status(await call({action:'logout'},second.cookie),'signed_out');
 assert.equal((await state(second.cookie)).has_envelope,false);
 assert.equal((await get(second.cookie)).status,403);
 assert.equal((await owner("SELECT count(*)::int AS n FROM admin_fixture.admin_lifecycle_audit WHERE principal_id=$1 AND event_kind='revoked'",[P])).rows[0].n,2);
 console.log('PASS committed RBAC withdrawal during read, no disclosure/audit, durable local revoke and stale cookie denial');
}finally{await pool.end();}
