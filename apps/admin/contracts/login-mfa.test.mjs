import test from 'node:test';
import assert from 'node:assert/strict';
import { createProviderMfa } from './provider-mfa.mjs';
import { createPendingLoginVault,createPendingLoginFlow,PENDING_LOGIN_TTL_MS } from './pending-login.mjs';
const U='00000000-0000-4000-8000-000000000001', S='00000000-0000-4000-8000-000000000002',
 F='00000000-0000-4000-8000-000000000003', C='00000000-0000-4000-8000-000000000004';
const tokens={accessToken:'fixture-access',refreshToken:'fixture-refresh'};
const raw={access_token:tokens.accessToken,refresh_token:tokens.refreshToken};
const NOW=1800000000000, proof={userId:U,providerSessionId:S,assurance:'aal2',verifiedTotp:true,expiresAtMs:NOW+600000};
function provider(enrolled=true){
 const calls=[];
 const identity={
  beginPasswordLogin:async()=>({status:enrolled?'mfa_required':'mfa_enrollment_required',identity:proof,pendingProviderSession:tokens}),
  verifyPendingSession:async()=>({...proof,verifiedTotp:enrolled}),
  verifyMfaSession:async()=>proof
 };
 const auth={
  setSession:async()=>({data:{session:raw}}),
  mfa:{
   listFactors:async()=>({data:{all:enrolled?[{id:F,status:'verified',factor_type:'totp'}]:[],totp:enrolled?[{id:F,status:'verified'}]:[]}}),
   enroll:async()=>{calls.push('enroll');return {data:{id:F,type:'totp',totp:{secret:'ABCDEFGHIJKLMNOP'}}};},
   challenge:async input=>{calls.push('challenge');assert.deepEqual(input,{factorId:F});return {data:{id:C}};},
   verify:async input=>{calls.push('verify');assert.deepEqual(input,{factorId:F,challengeId:C,code:'012345'});return {data:raw};}
  }
 };
 return {identity,auth,calls,mfa:createProviderMfa({createAuth:()=>auth,identity})};
}
function vaultFixture(){
 let clock=NOW;
 const rows=new Map();
 const store={insert:async(id,row)=>{if(rows.has(id))return false;rows.set(id,row);return true;},
  take:async id=>{const row=rows.get(id);rows.delete(id);return row;}};
 const now=()=>clock;
 return {rows,store,now,advance:ms=>{clock+=ms;},vault:createPendingLoginVault({key:Buffer.alloc(32,7),store,now})};
}
const initial={step:'prepare',userId:U,providerSessionId:S,...tokens};
test('existing factor: challenge and verify, no enrollment or role',async()=>{
 const {mfa,calls}=provider();
 const prepared=await mfa.prepare(initial);
 assert.equal(prepared.status,'challenge_required');assert.equal(prepared.enrollmentSecret,undefined);
 const verified=await mfa.complete({...initial,...prepared.session,factorId:F,challengeId:C},'012345');
 assert.equal(verified.status,'verified');assert.equal('roles' in verified.identity,false);
 assert.deepEqual(calls,['challenge','challenge','verify']);
});
test('first enrollment requires explicit confirmation before provider enrollment',async()=>{
 const {mfa,calls}=provider(false);
 assert.equal((await mfa.prepare(initial)).status,'confirm_enrollment');assert.deepEqual(calls,[]);
 const prepared=await mfa.prepare(initial,true);
 assert.equal(prepared.enrollmentSecret,'ABCDEFGHIJKLMNOP');
 assert.deepEqual(calls,['enroll','challenge']);
});
test('invalid OTP or mismatched provider user does not verify',async()=>{
 const p=provider();
 assert.equal((await p.mfa.complete({...initial,factorId:F,challengeId:C},'123')).status,'denied');
 p.identity.verifyPendingSession=async()=>({...proof,userId:C});
 assert.equal((await p.mfa.prepare(initial)).status,'denied');assert.deepEqual(p.calls,[]);
});
test('provider factor list disagreement denies',async()=>{
 const p=provider();
 p.auth.mfa.listFactors=async()=>({data:{totp:[]}});
 assert.equal((await p.mfa.prepare(initial,true)).status,'denied');assert.deepEqual(p.calls,[]);
});
test('vault stores only hashed handle and encrypted payload; atomic one-time take',async()=>{
 const {vault,rows}=vaultFixture();
 const h=await vault.issue(initial,NOW+PENDING_LOGIN_TTL_MS);
 const [[id,row]]=rows.entries();
 assert.notEqual(id,h);assert.equal(id.length,64);
 assert.ok(!JSON.stringify(row).includes(tokens.accessToken));
 const results=await Promise.all([vault.take(h),vault.take(h)]);
 assert.equal(results.filter(Boolean).length,1);
 assert.deepEqual(results.find(Boolean).state,initial);
});
test('expired, tampered, and relocated encrypted records rejected',async()=>{
 const v=vaultFixture();
 const h=await v.vault.issue(initial,NOW+PENDING_LOGIN_TTL_MS);
 v.advance(PENDING_LOGIN_TTL_MS);assert.equal(await v.vault.take(h),null);
 const a=await v.vault.issue(initial,v.now()+1000);
 const [id,row]=[...v.rows.entries()][0];v.rows.set(id,{...row,tag:Buffer.alloc(16).toString('base64url')});
 assert.equal(await v.vault.take(a),null);
 const b=await v.vault.issue(initial,v.now()+1000), c=await v.vault.issue(initial,v.now()+1000);
 const entries=[...v.rows.entries()];v.rows.set(entries[1][0],entries[0][1]);
 assert.equal(await v.vault.take(c),null);assert.ok(await v.vault.take(b));
});
test('full existing-factor flow rotates handles, no password/token in intermediate result',async()=>{
 const p=provider(),v=vaultFixture();
 const flow=createPendingLoginFlow({...p,...v});
 const begin=await flow.begin({email:'fixture@example.invalid',password:'fixture-password'});
 assert.equal(begin.status,'mfa_required');assert.deepEqual(Object.keys(begin).sort(),['handle','status']);
 const next=await flow.prepare(begin.handle);assert.equal(next.status,'challenge_required');assert.notEqual(next.handle,begin.handle);
 assert.equal((await flow.prepare(begin.handle)).status,'denied');
 const result=await flow.complete(next.handle,'012345');
 assert.equal(result.status,'verified_internal');assert.equal('adminSession' in result,false);
 assert.equal((await flow.complete(next.handle,'012345')).status,'denied');
});
test('enrollment confirmation rotates handle and never extends original expiry',async()=>{
 const p=provider(false),v=vaultFixture();
 const flow=createPendingLoginFlow({...p,...v});
 const begin=await flow.begin({});
 const confirmation=await flow.prepare(begin.handle);
 assert.equal(confirmation.status,'confirm_enrollment');
 v.advance(PENDING_LOGIN_TTL_MS-1000);
 const next=await flow.prepare(confirmation.handle,true);
 assert.equal(next.status,'challenge_required');assert.equal(next.enrollmentSecret,'ABCDEFGHIJKLMNOP');
 assert.ok(!JSON.stringify([...v.rows.values()]).includes(next.enrollmentSecret));
 v.advance(1000);assert.equal((await flow.complete(next.handle,'012345')).status,'denied');
});
test('storage failure denies without returning tokens',async()=>{
 const p=provider(),v=vaultFixture();
 const vault=createPendingLoginVault({key:Buffer.alloc(32,1),store:{...v.store,insert:async()=>false},now:v.now});
 const flow=createPendingLoginFlow({...p,vault,now:v.now});
 assert.deepEqual(await flow.begin({}),{status:'denied'});
});

test('resume exact unverified Admin factor without enrollment, deletion, or secret',async()=>{
 const p=provider(false);
 p.auth.mfa.listFactors=async()=>({data:{totp:[],all:[{id:F,status:'unverified',factor_type:'totp',friendly_name:'STALLIGHT DAYS Admin'}]}});
 const result=await p.mfa.prepare(initial,true);
 assert.equal(result.status,'challenge_required');assert.equal(result.factorId,F);
 assert.equal(result.enrollmentSecret,undefined);assert.deepEqual(p.calls,['challenge']);
});
test('ambiguous unverified Admin factors fail closed',async()=>{
 const p=provider(false);
 p.auth.mfa.listFactors=async()=>({data:{totp:[],all:[F,C].map(id=>({id,status:'unverified',factor_type:'totp',friendly_name:'STALLIGHT DAYS Admin'}))}});
 assert.equal((await p.mfa.prepare(initial,true)).status,'denied');assert.deepEqual(p.calls,[]);
});
test('wrong OTP rotates pending handle, uses a fresh challenge, then succeeds',async()=>{
 const p=provider(),v=vaultFixture(),flow=createPendingLoginFlow({...p,...v});
 const NEW='00000000-0000-4000-8000-000000000005';
 let challenges=0,attempts=0;
 p.auth.mfa.challenge=async()=>({data:{id:++challenges===1?C:NEW}});
 p.auth.mfa.verify=async input=>{
   assert.equal(input.challengeId,NEW);
   if(++attempts===1)return {error:{code:'mfa_verification_failed'}};
   return {data:raw};
 };
 const start=await flow.begin({});
 const first=await flow.prepare(start.handle);
 const retry=await flow.complete(first.handle,'999999');
 assert.equal(retry.status,'challenge_required');assert.notEqual(retry.handle,first.handle);
 assert.equal((await flow.complete(first.handle,'012345')).status,'denied');
 assert.equal((await flow.complete(retry.handle,'012345')).status,'verified_internal');
 assert.equal(challenges,3);
});
test('OTP retry never extends original pending expiry',async()=>{
 const p=provider(),v=vaultFixture(),flow=createPendingLoginFlow({...p,...v});
 p.auth.mfa.verify=async()=>({error:{code:'mfa_verification_failed'}});
 const start=await flow.begin({}), first=await flow.prepare(start.handle);
 v.advance(PENDING_LOGIN_TTL_MS-1);
 const retry=await flow.complete(first.handle,'999999');
 assert.equal(retry.status,'challenge_required');
 v.advance(1);
 assert.equal((await flow.complete(retry.handle,'012345')).status,'denied');
});
test('unknown verify failure cannot keep pending credentials or issue proof',async()=>{
 const p=provider();
 p.auth.mfa.verify=async()=>({error:{code:'unexpected_failure'}});
 assert.deepEqual(await p.mfa.complete({...initial,factorId:F,challengeId:C},'012345'),{status:'denied'});
});
