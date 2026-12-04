
import assert from 'node:assert/strict';
import test from 'node:test';
import { createRefreshCredentialCodec, createRefreshSessionLifecycle } from './refresh-session-lifecycle.mjs';
import { oneShotProviderRefresh } from './bounded-provider-fetch.mjs';

const id = n => '00000000-0000-4000-8000-' + String(n).padStart(12,'0');
const now = 1800000000000;
const binding = {lifecycleId:id(1),handleDigest:'a'.repeat(64),userId:id(2),providerSessionId:id(3),
  issuedAtMs:now-3000,expiresAtMs:now+60_000};
const identity = {userId:id(2),providerSessionId:id(3),assurance:'aal2',sessionTotpVerified:true,
  expiresAtMs:now+120_000,totpAtMs:now-4000};
const codec = createRefreshCredentialCodec({keys:new Map([['test',Buffer.alloc(32,1)]]),activeKeyId:'test',now:()=>now});

test('refresh envelopes are bound to the session, absolute deadline and committed generation', () => {
  const sealed = codec.seal(binding,0,'refresh-test-A');
  assert.equal(codec.open(binding,0,sealed),'refresh-test-A');
  assert.equal(codec.open(binding,1,sealed),null);
  assert.equal(codec.open({...binding,providerSessionId:id(5)},0,sealed),null);
  assert.equal(codec.open({...binding,expiresAtMs:now+30_000},0,sealed),null);
});

function store(refresh,finish=true) {
  const sealed=codec.seal(binding,0,'refresh-test-A');
  const row={id:id(1),provider_user_id:id(2),provider_session_id:id(3),issued_at:new Date(binding.issuedAtMs),
    expires_at:new Date(binding.expiresAtMs),refresh_generation:0,key_id:sealed.keyId,...sealed};
  let held;
  let revoked=0;
  const run=createRefreshSessionLifecycle({codec,now:()=>now,refresh,
    claim:async (_key,lease)=>{if (held) return null; held=lease; return row;},
    complete:async (_key,lease,generation,token)=>{
      assert.equal(lease,held);
      assert.equal(generation,0);
      assert.equal(codec.open(binding,1,token),'refresh-test-B');
      return finish;
    },
    revoke:async ()=>{revoked++;},
  });
  return {run,revoked:()=>revoked};
}

test('a concurrent request never sees or retries the claimed provider credential', async () => {
  let release;
  const waiting=new Promise(resolve=>{release=resolve;});
  let sent=0;
  const {run,revoked}=store(async (token,session)=>{
    sent++;
    assert.equal(token,'refresh-test-A');
    assert.equal(session,id(3));
    await waiting;
    return {identity,refreshToken:'refresh-test-B'};
  });
  const first=run(binding.handleDigest);
  assert.equal(await run(binding.handleDigest),null);
  release();
  assert.deepEqual(await first,{key:binding.handleDigest,verified:identity});
  assert.equal(sent,1);
  assert.equal(revoked(),0);
});

test('failure, replacement, expired evidence, replay and lost completion revoke the admin session', async () => {
  const failures = [
    {error:true},
    {identity:{...identity,providerSessionId:id(4)},refreshToken:'refresh-test-B'},
    {identity:{...identity,sessionTotpVerified:false},refreshToken:'refresh-test-B'},
    {identity:{...identity,expiresAtMs:now+5},refreshToken:'refresh-test-B'},
    {identity,refreshToken:'refresh-test-A'},
  ];
  for (const failure of failures) {
    const {run,revoked}=store(async ()=>failure);
    assert.equal(await run(binding.handleDigest),null);
    assert.equal(revoked(),1);
  }
  const {run,revoked}=store(async ()=>({identity,refreshToken:'refresh-test-B'}),false);
  assert.equal(await run(binding.handleDigest),null);
  assert.equal(revoked(),1);
});

test('SDK retry never transmits a rotating credential a second time', async () => {
  let calls=0;
  const fetch=oneShotProviderRefresh(async ()=>{calls++; throw Error('ambiguous upstream response');});
  const url='https://auth.example.invalid/auth/v1/token?grant_type=refresh_token';
  await assert.rejects(fetch(url,{method:'POST'}),/ambiguous/);
  assert.equal((await fetch(url,{method:'POST'})).status,400);
  assert.equal(calls,1);
});
