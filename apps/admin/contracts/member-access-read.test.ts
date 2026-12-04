import assert from 'node:assert/strict';
import test from 'node:test';
import { readMemberAccess } from './member-access-read';

const accountId = '00000000-0000-4000-8000-000000000001';
const otherOwner = '00000000-0000-4000-8000-000000000002';
const now = Date.UTC(2026, 11, 4);
type Ports = Parameters<typeof readMemberAccess>[1];
type Target = NonNullable<Awaited<ReturnType<Ports['lookup']>>>;

function fixture(account: Awaited<ReturnType<Ports['readAccount']>> = null) {
  const calls: string[] = [];
  const evidence = {
    sessionRef: 'fixture-session',
    snapshot: {
      identityKind: 'platform_admin', audience: 'stallight-admin', principalState: 'active', sessionState: 'active',
      assurance: 'aal2', principalId: 'fixture-admin', sessionPrincipalId: 'fixture-admin',
      issuedAtMs: now - 2000, lastSeenAtMs: now - 1000, checkedAtMs: now, expiresAtMs: now + 60000,
      roles: ['ops'],
      grants: [{ capability: 'member.read_minimal', scope: { kind: 'account', id: accountId } }],
    },
  };
  const target: Target = { accountId, ownerId: accountId, relationship: 'owner' };
  const ports: Ports = {
    now: () => now,
    currentIdentity: async () => { calls.push('identity'); return evidence; },
    consumeQuota: async () => { calls.push('quota'); return 'allowed'; },
    lookup: async () => { calls.push('lookup'); return target; },
    readAccount: async () => { calls.push('account'); return account; },
    appendAudit: async event => {
      calls.push('audit');
      assert.deepEqual(Object.keys(event).sort(), ['accountId', 'outcome', 'principalId']);
    },
  };
  return { calls, evidence, ports, target };
}

const adminAccount = {
  ownerId: accountId, planCode: 'team', planSource: 'admin', billingStatus: 'none',
  entitlementStatus: 'active', entitlementEndsAt: new Date(now + 1000).toISOString(),
  updatedAt: new Date(now - 1000).toISOString(),
};

test('an audited exact lookup returns a masked diagnostic and default Free', async () => {
  const { calls, ports } = fixture();
  assert.deepEqual(await readMemberAccess({ accountId }, ports), {
    outcome: 'found',
    member: {
      label: '帳號 ••••0001', relationship: 'owner', assignedPlan: null, source: 'free',
      status: 'default_free', effectivePlan: 'free', expiresAt: null, observedAt: new Date(now).toISOString(),
    },
  });
  assert.deepEqual(calls, ['identity', 'quota', 'lookup', 'account', 'identity', 'audit', 'identity']);
});

test('the existing resolver supplies active Team, expired Free and disconnected billing status', async () => {
  const active = await readMemberAccess({ accountId }, fixture(adminAccount).ports);
  assert.equal(active.outcome === 'found' && active.member.effectivePlan, 'team');
  const expired = await readMemberAccess({ accountId }, fixture({
    ...adminAccount, entitlementEndsAt: new Date(now - 1).toISOString(),
  }).ports);
  assert.equal(expired.outcome === 'found' && expired.member.effectivePlan, 'free');
  const billing = await readMemberAccess({ accountId }, fixture({ ...adminAccount, planSource: 'billing' }).ports);
  assert.equal(billing.outcome === 'found' && billing.member.status, 'billing_not_connected');
});

test('only an explicitly scoped AAL2 admin can reach the repository', async () => {
  const { calls, evidence, ports } = fixture();
  assert.equal((await readMemberAccess({ accountId, ownerId: accountId }, ports)).outcome, 'invalid');
  assert.deepEqual(calls, []);
  assert.equal((await readMemberAccess({ accountId: otherOwner }, ports)).outcome, 'forbidden');
  evidence.snapshot.assurance = 'aal1';
  assert.equal((await readMemberAccess({ accountId }, ports)).outcome, 'forbidden');
  assert.deepEqual(calls, ['identity', 'identity']);
});

test('a staff match requires a separate exact scope for the resolved owner', async () => {
  const { calls, evidence, ports, target } = fixture();
  target.ownerId = otherOwner;
  target.relationship = 'viewer';
  assert.equal((await readMemberAccess({ accountId }, ports)).outcome, 'forbidden');
  assert.ok(!calls.includes('account') && !calls.includes('audit'));
  evidence.snapshot.grants.push({ capability: 'member.read_minimal', scope: { kind: 'account', id: otherOwner } });
  assert.equal((await readMemberAccess({ accountId }, ports)).outcome, 'found');
});

test('quota, missing target, failed audit, conflicting owner and revoked session fail independently', async () => {
  const { ports, evidence } = fixture(adminAccount);
  const run = (overrides: Partial<Ports>) => readMemberAccess({ accountId }, { ...ports, ...overrides });
  assert.equal((await run({ consumeQuota: async () => 'limited', lookup: async () => assert.fail() })).outcome, 'limited');
  assert.equal((await run({ lookup: async () => null })).outcome, 'not_found');
  assert.equal((await run({ lookup: async () => { throw Error('unavailable'); } })).outcome, 'unavailable');
  assert.equal((await run({ appendAudit: async () => { throw Error('audit offline'); } })).outcome, 'unavailable');
  assert.equal((await readMemberAccess({ accountId }, fixture({ ...adminAccount, ownerId: otherOwner }).ports)).outcome, 'unavailable');
  assert.equal((await readMemberAccess({ accountId }, fixture({ ...adminAccount, entitlementStatus: 'unknown' }).ports)).outcome, 'unavailable');
  assert.equal((await run({ appendAudit: async () => { evidence.snapshot.sessionState = 'revoked'; } })).outcome, 'forbidden');
});
