import assert from 'node:assert/strict';
import test from 'node:test';
import { createProviderSessionObserver } from './provider-session-observer.mjs';

const request = { userId: '00000000-0000-4000-8000-000000000001', providerSessionId: '00000000-0000-4000-8000-000000000002' };
const now = 100_000;
const record = { ...request, sessionAssurance: 'aal2', hasVerifiedFactor: true, verifiedTotp: true, sessionTotpVerified: true,
  createdAtMs: 80_000, refreshedAtMs: 90_000, notAfterMs: null };
const policy = { observedAtMs: now, timeboxMs: 'disabled', inactivityMs: 'disabled', singleSession: 'disabled', lowAal: 'disabled' };
const observe = (session = record, settings = policy) => createProviderSessionObserver({
  now: () => now, readSession: async () => session, readPolicy: async () => settings,
})(request);

test('reports exact current session and distinguishes the current TOTP binding from account enrollment', async () => {
  assert.deepEqual(await observe(), { ...request, active: true, sessionAssurance: 'aal2',
    verifiedTotp: true, sessionTotpVerified: true, checkedAtMs: now });
  const demoted = await observe({ ...record, sessionAssurance: 'aal1', sessionTotpVerified: false });
  assert.equal(demoted.verifiedTotp, true);
  assert.equal(demoted.sessionTotpVerified, false);
});

test('rejects missing, mismatched and inconsistent live session evidence', async () => {
  assert.equal(await observe(null), null);
  assert.equal(await observe({ ...record, providerSessionId: request.userId }), null);
  assert.equal(await observe({ ...record, verifiedTotp: false }), null);
  assert.equal(await observe({ ...record, hasVerifiedFactor: undefined }), null);
  assert.equal(await observe({ ...record, sessionTotpVerified: false }), null);
  assert.equal(await observe({ ...record, notAfterMs: now }), null);
});

test('rejects elapsed limits, unknown configuration and unsupported policies', async () => {
  assert.equal(await observe(record, { ...policy, timeboxMs: 20_000 }), null);
  assert.equal(await observe(record, { ...policy, inactivityMs: 10_000 }), null);
  assert.equal(await observe({ ...record, refreshedAtMs: null }, { ...policy, inactivityMs: 10_001 }), null);
  assert.equal(await observe(record, { ...policy, singleSession: 'enabled' }), null);
  assert.ok(await observe(record, { ...policy, lowAal: undefined }));
  assert.equal(await observe(record, { ...policy, observedAtMs: now - 1 }), null);
  assert.equal(await observe(record, null), null);
  assert.ok(await observe(record, { ...policy, timeboxMs: 20_001, inactivityMs: 10_001 }));
});

test('applies low AAL age only below the live account assurance ceiling', async () => {
  const pending = { ...record, sessionAssurance: 'aal1', sessionTotpVerified: false };
  const phoneOnly = { ...pending, verifiedTotp: false };
  const firstLogin = { ...phoneOnly, hasVerifiedFactor: false };
  assert.ok(await observe(pending));
  assert.ok(await observe(pending, { ...policy, lowAal: 20_001 }));
  assert.equal(await observe(pending, { ...policy, lowAal: 20_000 }), null);
  assert.equal(await observe(phoneOnly, { ...policy, lowAal: undefined }), null);
  assert.ok(await observe(firstLogin, { ...policy, lowAal: undefined }));
  assert.ok(await observe(record, { ...policy, lowAal: 1 }));
});

test('a fresh policy observation expires if the subsequent session read stalls', async () => {
  let clock = now;
  const inspect = createProviderSessionObserver({
    now: () => clock,
    readPolicy: async () => policy,
    readSession: async () => {
      clock += 10_001;
      return record;
    },
  });
  assert.equal(await inspect(request), null);
});
