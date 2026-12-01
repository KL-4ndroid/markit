import test from 'node:test';
import assert from 'node:assert/strict';
import { createProviderIdentity } from './provider-identity.mjs';
const USER='00000000-0000-4000-8000-000000000001';
const SESSION='00000000-0000-4000-8000-000000000002';
const OTHER='00000000-0000-4000-8000-000000000003';
const ORIGIN='https://fixture.example.invalid';
const EMAIL='fixture@example.invalid';
const NOW=1800000000000;
const claims={iss:ORIGIN+'/auth/v1',aud:'authenticated',role:'authenticated',sub:USER,
  session_id:SESSION,exp:NOW/1000+300,iat:NOW/1000-1,aal:'aal2'};
const user={id:USER,email:EMAIL,email_confirmed_at:'2026-01-01T00:00:00Z'};
const live={userId:USER,providerSessionId:SESSION,active:true,verifiedTotp:true};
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
  const {model,calls}=fixture();
  const result=await model.beginPasswordLogin({email:EMAIL.toUpperCase(),password:'fixture-password'});
  assert.equal(result.status,'mfa_required');
  assert.deepEqual(result.pendingProviderSession,{accessToken:'fixture-access',refreshToken:'fixture-refresh'});
  assert.equal(result.identity.userId,USER);
  assert.equal('roles' in result.identity,false);
  assert.deepEqual(calls,['password','claims','user','live']);
});
test('no enrolled TOTP requires enrollment',async()=>{
  const {model}=fixture({config:{checkLiveSession:async()=>({...live,verifiedTotp:false})}});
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
  assert.equal(await model.verifyMfaSession('fixture-access',OTHER),null);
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
