import assert from 'node:assert/strict';
import test from 'node:test';
import { createProviderSessionObserver } from './provider-session-observer.mjs';

const request = { userId: '00000000-0000-4000-8000-000000000001', providerSessionId: '00000000-0000-4000-8000-000000000002' };
const now = 100_000;
const record = { ...request, sessionAssurance: 'aal2', verifiedTotp: true, sessionTotpVerified: true,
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
  assert.equal(await observe({ ...record, notAfterMs: now }), null);
});

test('rejects elapsed limits, unknown configuration and unsupported policies', async () => {
  assert.equal(await observe(record, { ...policy, timeboxMs: 20_000 }), null);
  assert.equal(await observe(record, { ...policy, inactivityMs: 10_000 }), null);
  assert.equal(await observe({ ...record, refreshedAtMs: null }, { ...policy, inactivityMs: 10_001 }), null);
  assert.equal(await observe(record, { ...policy, singleSession: 'enabled' }), null);
  assert.equal(await observe(record, { ...policy, lowAal: undefined }), null);
  assert.equal(await observe(record, { ...policy, observedAtMs: now - 1 }), null);
  assert.equal(await observe(record, null), null);
  assert.ok(await observe(record, { ...policy, timeboxMs: 20_001, inactivityMs: 10_001 }));
});
