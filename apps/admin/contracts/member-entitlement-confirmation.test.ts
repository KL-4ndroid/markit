import assert from 'node:assert/strict';
import test from 'node:test';
import { confirmMemberEntitlement } from './member-entitlement-confirmation';

type Ports = Parameters<typeof confirmMemberEntitlement>[1];
type Tx = Parameters<Parameters<Ports['serializable']>[0]>[0];
const now = Date.UTC(2026, 11, 4);
const actor = { principalRef: 'fixture-actor', sessionRef: 'fixture-session' };
const request = { previewRef: 'synthetic-preview-1', idempotencyKey: 'synthetic-request-1' };

function fixture(overrides: Partial<Tx> = {}) {
  const writes: string[] = [];
  const tx: Tx = {
    loadPreview: async ref => ({
      ref, actor, ownerId: 'fixture-owner', intent: { action: 'grant', plan: 'pro', expiresAtMs: now + 60000 },
      reason: 'support_resolution', expectedVersion: 'v1', issuedAtMs: now - 1000, validUntilMs: now + 5000,
    }),
    authorize: async (actualActor, ownerId, action) =>
      actualActor === actor && ownerId === 'fixture-owner' && action === 'grant',
    findReceipt: async () => null,
    lockTarget: async ownerId => ({
      ownerId, ownership: 'confirmed', deletion: 'clear', staff: 'none', account: null, version: 'v1',
    }),
    record: async ({ preview, key, next }) => {
      assert.equal(key, request.idempotencyKey);
      assert.equal(next.planCode, 'pro');
      assert.equal(next.billingStatus, 'none');
      writes.push('record');
      return { ref: 'fixture-receipt', previewRef: preview.ref };
    },
    ...overrides,
  };
  const ports: Ports = {
    currentActor: async () => actor,
    now: () => now,
    maxGrantMs: 60000,
    serializable: operation => operation(tx),
  };
  return { ports, writes };
}

test('confirmation hands a single canonical plan to the fixed transactional operation', async () => {
  const { ports, writes } = fixture();
  assert.deepEqual(await confirmMemberEntitlement(request, ports), { outcome: 'committed', receiptRef: 'fixture-receipt' });
  assert.deepEqual(writes, ['record']);
});

test('idempotency replay binds to the original preview and skips the effect', async () => {
  const { ports, writes } = fixture({
    findReceipt: async () => ({ ref: 'existing-receipt', previewRef: request.previewRef }),
    lockTarget: async () => assert.fail('Replay must not lock a target'),
  });
  assert.deepEqual(await confirmMemberEntitlement(request, ports), { outcome: 'committed', receiptRef: 'existing-receipt' });
  assert.deepEqual(await confirmMemberEntitlement({ ...request, previewRef: 'different-preview' }, ports), { outcome: 'conflict' });
  assert.deepEqual(writes, []);
});

test('actor substitution, client target override, stale state and late authorization all refuse the write', async () => {
  const { ports } = fixture({ record: async () => assert.fail('Must not record') });
  assert.deepEqual(await confirmMemberEntitlement({ ...request, ownerId: 'fixture-owner' }, ports), { outcome: 'invalid' });
  assert.deepEqual(await confirmMemberEntitlement(request, {
    ...ports, currentActor: async () => ({ ...actor, sessionRef: 'another-session' }),
  }), { outcome: 'forbidden' });
  const stale = fixture({
    lockTarget: async ownerId => ({
      ownerId, ownership: 'confirmed', deletion: 'clear', staff: 'none', account: null, version: 'v2',
    }),
  });
  assert.deepEqual(await confirmMemberEntitlement(request, stale.ports), { outcome: 'conflict' });
  let authorizeCalls = 0;
  const revoked = fixture({ authorize: async () => ++authorizeCalls === 1 });
  assert.deepEqual(await confirmMemberEntitlement(request, revoked.ports), { outcome: 'forbidden' });
  assert.deepEqual([...stale.writes, ...revoked.writes], []);
});

test('audit or transaction failure never reports a committed receipt', async () => {
  const auditFailure = fixture({ record: async () => { throw Error('audit unavailable'); } });
  assert.deepEqual(await confirmMemberEntitlement(request, auditFailure.ports), { outcome: 'unavailable' });
  const { ports } = fixture();
  const commitFailure = { ...ports, serializable: async (operation: Parameters<Ports['serializable']>[0]) => {
    await ports.serializable(operation);
    throw Error('commit failed');
  } };
  assert.deepEqual(await confirmMemberEntitlement(request, commitFailure), { outcome: 'unavailable' });
});

test('an expired preview fails at its exact deadline', async () => {
  const { ports, writes } = fixture();
  assert.deepEqual(await confirmMemberEntitlement(request, { ...ports, now: () => now + 5000 }), { outcome: 'conflict' });
  assert.deepEqual(writes, []);
});
