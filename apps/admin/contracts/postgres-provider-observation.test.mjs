import assert from 'node:assert/strict';
import test from 'node:test';
import { createPostgresProviderObservation } from './postgres-provider-observation.mjs';

const input = { userId: '00000000-0000-4000-8000-000000000001', providerSessionId: '00000000-0000-4000-8000-000000000002' };
const now = 1800000000000;
const row = { user_id: input.userId, session_id: input.providerSessionId, assurance: 'aal2',
  has_verified_factor: true, has_totp: true, bound_totp: true, created_at: new Date(now - 100), refreshed_at: null, not_after: null };
const policy = { observedAtMs: now, singleSession: 'disabled', lowAal: 'disabled',
  timeboxMs: 'disabled', inactivityMs: 'disabled' };
const make = (query, readPolicy = async () => policy) =>
  createPostgresProviderObservation({ now: () => now, query, readPolicy });

test('uses only the private fixed operation with exact bound UUID parameters', async () => {
  const inspect = make(async (sql, values) => {
    assert.equal(sql, 'SELECT * FROM stallight_admin_private.observe_provider_session($1::uuid, $2::uuid)');
    assert.deepEqual(values, [input.userId, input.providerSessionId]);
    return { rows: [row] };
  });
  assert.deepEqual(await inspect(input), { ...input, active: true, sessionAssurance: 'aal2',
    verifiedTotp: true, sessionTotpVerified: true, checkedAtMs: now });
});

test('denies invalid input, missing or duplicate rows, malformed expiry and missing policy', async () => {
  assert.equal(await make(async () => assert.fail())({ ...input, userId: 'invalid' }), null);
  for (const rows of [[], [row, row], [{ ...row, not_after: undefined }], [{ ...row, session_id: input.userId }]]) {
    assert.equal(await make(async () => ({ rows }))(input), null);
  }
  assert.equal(await make(async () => ({ rows: [row] }), async () => null)(input), null);
  assert.equal(await make(async () => { throw Error('private'); })(input), null);
});
