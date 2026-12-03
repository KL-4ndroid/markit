import test from 'node:test';
import assert from 'node:assert/strict';
import {createAccessEnvelope} from './access-envelope.mjs';
const NOW=1800000000000;
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const b={lifecycleId:id(1),handleDigest:'a'.repeat(64),userId:id(2),providerSessionId:id(3),issuedAtMs:NOW-1000,expiresAtMs:NOW+60000};
const accessToken='fixture-access-only';
const input={binding:b,accessToken,providerExpiresAtMs:NOW+60000};
const key=Buffer.alloc(32,7),newKey=Buffer.alloc(32,8);
const make=(now=()=>NOW,keys=new Map([['old',key]]),activeKeyId='old')=>createAccessEnvelope({now,keys,activeKeyId});
test('roundtrip, randomized nonce, exact encrypted projection',()=>{
  const v=make(),a=v.seal(input),c=v.seal(input);
  assert.ok(a&&c);assert.equal(v.open(b,a),accessToken);assert.notEqual(a.nonce,c.nonce);
  assert.deepEqual(Object.keys(a).sort(),['ciphertext','keyId','nonce','tag','version']);
  assert.ok(!JSON.stringify(a).includes(accessToken));assert.ok(!JSON.stringify(a).includes(b.userId));
});
for(const [name,change] of [
 ['local lifecycle',{lifecycleId:id(4)}],['handle digest',{handleDigest:'b'.repeat(64)}],
 ['provider user',{userId:id(4)}],['provider session',{providerSessionId:id(4)}],
 ['issued time',{issuedAtMs:b.issuedAtMs-1}],['expiry',{expiresAtMs:b.expiresAtMs+1}]
])test('reject relocation or altered '+name,()=>{const v=make();assert.equal(v.open({...b,...change},v.seal(input)),null);});
for(const [name,change] of [
 ['version',{version:2}],['key id',{keyId:'unknown'}],['nonce',{nonce:'A'.repeat(16)}],
 ['tag',{tag:'A'.repeat(22)}],['ciphertext',{ciphertext:'YQ'}],['extra field',{refreshToken:'fixture'}]
])test('reject altered envelope '+name,()=>{const v=make();assert.equal(v.open(b,{...v.seal(input),...change}),null);});
test('no refresh token, password, OTP or extra field at seal',()=>{
  const v=make();for(const name of ['refreshToken','password','code','enrollmentSecret'])assert.equal(v.seal({...input,[name]:'fixture'}),null);
});
test('provider expiry is a hard ceiling',()=>assert.equal(make().seal({...input,providerExpiresAtMs:b.expiresAtMs-1}),null));
test('absolute session limit',()=>assert.equal(make().seal({...input,binding:{...b,expiresAtMs:NOW+28800000},providerExpiresAtMs:NOW+28800000}),null));
test('expiry boundary rejects decrypt and new seal',()=>{let clock=NOW;const v=make(()=>clock),r=v.seal(input);clock=b.expiresAtMs;assert.equal(v.open(b,r),null);assert.equal(v.seal(input),null);});
test('future issuance and invalid clock deny',()=>{assert.equal(make(()=>NOW-2000).seal(input),null);assert.equal(make(()=>NaN).seal(input),null);});
test('bounded ASCII access token only',()=>{const v=make();for(const value of ['',null,'x'.repeat(16385),'a b'])assert.equal(v.seal({...input,accessToken:value}),null);});
test('key rotation reads old records; retired key denies',()=>{
 const old=make().seal(input),rotated=make(()=>NOW,new Map([['old',key],['new',newKey]]),'new');
 assert.equal(rotated.open(b,old),accessToken);const next=rotated.seal(input);assert.equal(next.keyId,'new');
 const retired=make(()=>NOW,new Map([['new',newKey]]),'new');assert.equal(retired.open(b,old),null);assert.equal(retired.open(b,next),accessToken);
});
test('unknown or wrong key, missing keyring and invalid key length deny',()=>{
 const r=make().seal(input);assert.equal(make(()=>NOW,new Map([['old',newKey]])).open(b,r),null);
 assert.throws(()=>make(()=>NOW,new Map()),/unavailable/);
 assert.throws(()=>make(()=>NOW,new Map([['old',Buffer.alloc(31)]])),/unavailable/);
});
