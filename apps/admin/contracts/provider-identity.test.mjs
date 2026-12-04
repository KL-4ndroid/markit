import test from 'node:test';
import assert from 'node:assert/strict';
import { createProviderIdentity, PROVIDER_CHECK_BUDGET_MS } from './provider-identity.mjs';
import { createReadBoundary } from './read-boundary.mjs';
const USER='00000000-0000-4000-8000-000000000001';
const SESSION='00000000-0000-4000-8000-000000000002';
const OTHER='00000000-0000-4000-8000-000000000003';
const ORIGIN='https://fixture.example.invalid';
const EMAIL='fixture@example.invalid';
const NOW=1800000000000;
const claims={iss:ORIGIN+'/auth/v1',aud:'authenticated',role:'authenticated',sub:USER,
  session_id:SESSION,exp:NOW/1000+300,iat:NOW/1000-1,aal:'aal2',
  amr:[{method:'password',timestamp:NOW/1000-10},{method:'totp',timestamp:NOW/1000-2}]};
const user={id:USER,email:EMAIL,email_confirmed_at:'2026-01-01T00:00:00Z'};
const live={userId:USER,providerSessionId:SESSION,active:true,sessionAssurance:'aal2',
  verifiedTotp:true,sessionTotpVerified:true,checkedAtMs:NOW};
function fixture(options={}) {
  const calls=[];
  const auth={
    signInWithPassword:async input=>{calls.push('password');assert.deepEqual(input,{email:EMAIL,password:'fixture-password'});
      return {data:{user,session:{access_token:'fixture-access',refresh_token:'fixture-refresh'}}};},
    getClaims:async()=>{calls.push('claims');return {data:{claims}};},
    getUser:async()=>{calls.push('user');return {data:{user}};},
    ...options.auth,
  };
  const model=createProviderIdentity({origin:ORIGIN,enrolledEmail:EMAIL,enrolledUserId:USER,
    now:()=>NOW,createAuth:()=>auth,checkLiveSession:async()=>{calls.push('live');return live;},...options.config});
  return {model,calls};
}
test('existing password delegated unchanged; never grants admin access',async()=>{
  const {model,calls}=fixture({
    auth:{getClaims:async()=>({data:{claims:{...claims,aal:'aal1',amr:[claims.amr[0]]}}})},
    config:{checkLiveSession:async()=>({...live,sessionAssurance:'aal1',sessionTotpVerified:false})},
  });
  const result=await model.beginPasswordLogin({email:EMAIL.toUpperCase(),password:'fixture-password'});
  assert.equal(result.status,'mfa_required');
  assert.deepEqual(result.pendingProviderSession,{accessToken:'fixture-access',refreshToken:'fixture-refresh'});
  assert.equal(result.identity.userId,USER);
  assert.equal('roles' in result.identity,false);
  assert.deepEqual(calls,['password','user']);
});
test('no enrolled TOTP requires enrollment',async()=>{
  const {model}=fixture({
    auth:{getClaims:async()=>({data:{claims:{...claims,aal:'aal1',amr:[claims.amr[0]]}}})},
    config:{checkLiveSession:async()=>({...live,sessionAssurance:'aal1',verifiedTotp:false,sessionTotpVerified:false})},
  });
  assert.equal((await model.beginPasswordLogin({email:EMAIL,password:'fixture-password'})).status,'mfa_enrollment_required');
  assert.equal(await model.verifyMfaSession('fixture-access',SESSION),null);
});
test('other email never calls provider',async()=>{
  const {model,calls}=fixture();
  assert.deepEqual(await model.beginPasswordLogin({email:'other@example.invalid',password:'fixture-password'}),{status:'denied'});
  assert.deepEqual(calls,[]);
});
test('MFA provider identity is verified, not a grant',async()=>{
  const {model}=fixture();
  const result=await model.verifyMfaSession('fixture-access',SESSION);
  assert.equal(result.userId,USER);assert.equal(result.providerSessionId,SESSION);
  assert.equal(result.assurance,'aal2');assert.equal('roles' in result,false);
  assert.equal(result.totpAtMs,NOW-2000);
  assert.equal(await model.verifyMfaSession('fixture-access',OTHER),null);
  assert.equal(await model.verifyPendingSession('fixture-access',SESSION),null);
  assert.equal((await model.beginPasswordLogin({email:EMAIL,password:'fixture-password'})).status,'denied');
});
test('initial AAL1 password session can continue to MFA enrollment',async()=>{
  const {model}=fixture({
    auth:{getClaims:async()=>({data:{claims:{...claims,aal:'aal1',amr:[claims.amr[0]]}}})},
    config:{checkLiveSession:async()=>({...live,sessionAssurance:'aal1',verifiedTotp:false,sessionTotpVerified:false})},
  });
  assert.equal((await model.beginPasswordLogin({email:EMAIL,password:'fixture-password'})).status,'mfa_enrollment_required');
});
test('a different verified TOTP cannot authorize the current session',async()=>{
  const {model}=fixture({config:{checkLiveSession:async()=>({...live,sessionTotpVerified:false})}});
  assert.equal(await model.verifyMfaSession('fixture-access',SESSION),null);
});
test('an old AAL2 JWT is denied after the current provider session is downgraded',async()=>{
  const {model}=fixture({config:{checkLiveSession:async()=>({...live,sessionAssurance:'aal1',sessionTotpVerified:false})}});
  assert.equal(await model.verifyMfaSession('fixture-access',SESSION),null);
});
for(const [label,amr] of [
  ['missing AMR',undefined],
  ['non-TOTP factor',[claims.amr[0],{...claims.amr[1],method:'phone'}]],
  ['no password method',[claims.amr[1]]],
  ['unverifiable timestamp',[claims.amr[0],{method:'totp'}]],
  ['future factor timestamp',[claims.amr[0],{method:'totp',timestamp:NOW/1000+1}]],
])test('deny AAL2 with '+label,async()=>{
  const {model,calls}=fixture({auth:{getClaims:async()=>({data:{claims:{...claims,amr}}})}});
  assert.equal(await model.verifyMfaSession('fixture-access',SESSION),null);
  assert.ok(!calls.includes('live'));
});
for(const [label,override] of [
  ['wrong issuer',{iss:'https://wrong.example.invalid/auth/v1'}],['wrong audience',{aud:'other'}],
  ['wrong role',{role:'service_role'}],['wrong subject',{sub:OTHER}],['bad session',{session_id:'unknown'}],
  ['expired',{exp:NOW/1000}],['future issue',{iat:NOW/1000+1}],['aal1',{aal:'aal1'}],['unknown aal',{aal:undefined}],
])test('deny '+label,async()=>{
  const {model}=fixture({auth:{getClaims:async()=>({data:{claims:{...claims,...override}}})}});
  assert.equal(await model.verifyMfaSession('fixture-access',SESSION),null);
});
for(const [label,options] of [
  ['no config',{config:{origin:''}}],['no live port',{config:{checkLiveSession:undefined}}],
  ['deleted session',{config:{checkLiveSession:async()=>null}}],
  ['revoked session',{config:{checkLiveSession:async()=>({...live,active:false})}}],
  ['wrong live subject',{config:{checkLiveSession:async()=>({...live,userId:OTHER})}}],
  ['wrong live session',{config:{checkLiveSession:async()=>({...live,providerSessionId:OTHER})}}],
  ['provider unavailable',{auth:{getClaims:async()=>{throw Error('private fixture');}}}],
  ['unverified claims',{auth:{getClaims:async()=>({error:{message:'fixture'}})}}],
  ['wrong current user',{auth:{getUser:async()=>({data:{user:{...user,id:OTHER}}})}}],
  ['anonymous user',{auth:{getUser:async()=>({data:{user:{...user,is_anonymous:true}}})}}],
  ['unconfirmed email',{auth:{getUser:async()=>({data:{user:{...user,email_confirmed_at:null}}})}}],
  ['changed email',{auth:{getUser:async()=>({data:{user:{...user,email:'other@example.invalid'}}})}}],
])test('deny '+label,async()=>{
  const {model}=fixture(options);assert.equal(await model.verifyMfaSession('fixture-access',SESSION),null);
});
test('password provider failures are generic',async()=>{
  const {model}=fixture({auth:{signInWithPassword:async()=>({error:{message:'private fixture'}})}});
  assert.deepEqual(await model.beginPasswordLogin({email:EMAIL,password:'fixture-password'}),{status:'denied'});
});

for(const [label, overrides] of [
  ['missing observation time',{checkedAtMs:undefined}],
  ['stale observation',{checkedAtMs:NOW-1}],
  ['future observation',{checkedAtMs:NOW+1}],
  ['invalid observation',{checkedAtMs:NaN}],
  ['ambiguous factor state',{verifiedTotp:'true'}],
  ['missing session factor evidence',{sessionTotpVerified:undefined}],
]) test('reject '+label,async()=>{
  const {model}=fixture({config:{checkLiveSession:async()=>({...live,...overrides})}});
  assert.equal(await model.verifyMfaSession('fixture-access',SESSION),null);
});
test('token expiring during live lookup is denied',async()=>{
  let clock=NOW;
  const {model}=fixture({auth:{getClaims:async()=>({data:{claims:{...claims,exp:NOW/1000+1}}})},
    config:{now:()=>clock,checkLiveSession:async()=>{clock+=1000;return {...live,checkedAtMs:clock};}}});
  assert.equal(await model.verifyMfaSession('fixture-access',SESSION),null);
});
test('slow SDK verification does not invoke live port',async()=>{
  let clock=NOW,liveCalls=0;
  const {model}=fixture({auth:{getClaims:async()=>{clock+=PROVIDER_CHECK_BUDGET_MS+1;return {data:{claims}};}},
    config:{now:()=>clock,checkLiveSession:async()=>{liveCalls++;return {...live,checkedAtMs:clock};}}});
  assert.equal(await model.verifyMfaSession('fixture-access',SESSION),null);assert.equal(liveCalls,0);
});
test('slow live lookup is denied even with active evidence',async()=>{
  let clock=NOW;
  const {model}=fixture({config:{now:()=>clock,checkLiveSession:async()=>{clock+=PROVIDER_CHECK_BUDGET_MS+1;return {...live,checkedAtMs:clock};}}});
  assert.equal(await model.verifyMfaSession('fixture-access',SESSION),null);
});
test('clock regression during live lookup is denied',async()=>{
  let clock=NOW;
  const {model}=fixture({config:{now:()=>clock,checkLiveSession:async()=>{clock--;return {...live,checkedAtMs:clock};}}});
  assert.equal(await model.verifyMfaSession('fixture-access',SESSION),null);
});
test('fresh live observations can reach inclusive budget boundary',async()=>{
  let clock=NOW;
  const {model}=fixture({config:{now:()=>clock,checkLiveSession:async()=>{clock+=PROVIDER_CHECK_BUDGET_MS;return {...live,checkedAtMs:clock};}}});
  assert.ok(await model.verifyMfaSession('fixture-access',SESSION));
});
for(const [label,phase] of [['revoked during read','read'],['revoked during audit','audit']]) test('overview denies '+label,async()=>{
  let active=true,liveCalls=0,audits=0;
  const {model}=fixture({config:{checkLiveSession:async()=>{liveCalls++;return {...live,active};}}});
  const resolve=async()=>{
    const proof=await model.verifyMfaSession('fixture-access',SESSION);
    if(!proof)return null;
    return {identityKind:'platform_admin',audience:'stallight-admin',principalState:'active',sessionState:'active',
      assurance:proof.assurance,principalId:OTHER,sessionPrincipalId:OTHER,sessionBinding:'a'.repeat(64),
      issuedAtMs:NOW-60000,lastSeenAtMs:NOW-1000,checkedAtMs:NOW,expiresAtMs:proof.expiresAtMs,
      roles:['ops'],grants:[{capability:'overview.read',scope:{kind:'platform'}}]};
  };
  const handle=createReadBoundary({origin:ORIGIN,now:()=>NOW,resolveIdentity:resolve,consumeQuota:async()=>true,
    readOverview:async()=>{if(phase==='read')active=false;return {registeredAccounts:1,activeOwners:1,paidSubscriptions:0,monthlyRecurringTwd:0};},
    appendAudit:async()=>{audits++;if(phase==='audit')active=false;return true;}});
  const response=await handle(new Request(ORIGIN+'/api/admin/v1/overview'));
  assert.equal(response.status,403);assert.deepEqual(await response.json(),{error:'forbidden'});
  assert.equal(liveCalls,phase==='read'?2:3);assert.equal(audits,phase==='read'?0:1);
});
