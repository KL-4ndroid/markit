import test from 'node:test';
import assert from 'node:assert/strict';
import { adminExpiry, adminSessionCurrent, hasRecentAdminWriteMfa, ADMIN_ABSOLUTE_SESSION_MS,
  ADMIN_IDLE_SESSION_MS, ADMIN_WRITE_MFA_MS } from './admin-session-policy.mjs';

const start = 1800000000000;
test('session cap never outlives the original or reverified access JWT', () => {
  assert.equal(adminExpiry(start, start + 500, start + 200), start + 200);
  assert.equal(adminExpiry(start, start + ADMIN_ABSOLUTE_SESSION_MS * 2), start + ADMIN_ABSOLUTE_SESSION_MS);
  assert.equal(adminExpiry(start, start), null);
  assert.equal(adminExpiry(start), null);
});

test('idle and absolute boundaries are exclusive', () => {
  const record = { issuedAtMs: start, lastSeenAtMs: start, expiresAtMs: start + ADMIN_ABSOLUTE_SESSION_MS };
  assert.ok(adminSessionCurrent(record, start + ADMIN_IDLE_SESSION_MS - 1));
  assert.equal(adminSessionCurrent(record, start + ADMIN_IDLE_SESSION_MS), false);
  assert.equal(adminSessionCurrent({ ...record, lastSeenAtMs: record.expiresAtMs - 1 }, record.expiresAtMs), false);
  assert.equal(adminSessionCurrent({ ...record, expiresAtMs: record.expiresAtMs + 1 }, start), false);
});

test('writes require fresh evidence from the currently bound TOTP and a live JWT', () => {
  const identity = { assurance: 'aal2', sessionTotpVerified: true, totpAtMs: start, expiresAtMs: start + ADMIN_ABSOLUTE_SESSION_MS };
  assert.ok(hasRecentAdminWriteMfa(identity, start + ADMIN_WRITE_MFA_MS - 1));
  assert.equal(hasRecentAdminWriteMfa(identity, start + ADMIN_WRITE_MFA_MS), false);
  assert.equal(hasRecentAdminWriteMfa({ ...identity, sessionTotpVerified: false }, start), false);
  assert.equal(hasRecentAdminWriteMfa({ ...identity, totpAtMs: undefined }, start), false);
  assert.equal(hasRecentAdminWriteMfa({ ...identity, expiresAtMs: start }, start), false);
});
