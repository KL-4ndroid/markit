import assert from 'node:assert/strict';
import test from 'node:test';
import {
  resolveServerAccountCapabilities,
  type SubscriptionAccountRecord,
} from '../../../lib/subscription/account-capability-server';
import { previewMemberEntitlement } from './member-entitlement-intent';

const now = Date.UTC(2026, 11, 4);
const ownerId = 'fixture-owner';
const target = { ownerId, ownership: 'confirmed', deletion: 'clear', staff: 'none', account: null } as const;
const grant = { action: 'grant', plan: 'team', expiresAtMs: now + 60000 } as const;
const revoke = { action: 'revoke' } as const;
const preview = (state: Parameters<typeof previewMemberEntitlement>[0], intent: Parameters<typeof previewMemberEntitlement>[1]) =>
  previewMemberEntitlement(state, intent, now, 60000);

test('finite admin Team and inactive revoke use the canonical product resolver', async () => {
  const granted = await preview(target, grant);
  assert.equal(granted.outcome, 'proposed');
  const account = { ...granted.next, ownerId, updatedAt: new Date(now).toISOString() };
  const resolve = (row: SubscriptionAccountRecord) => resolveServerAccountCapabilities({
    ownerId, actorId: ownerId, nowMs: now + 1, repository: { readForActor: async () => ({ access: 'allowed', account: row }) },
  });
  const active = await resolve(account);
  assert.equal(active.outcome === 'available' && active.response.status, 'admin_enabled');
  const revoked = await preview({ ...target, account }, revoke);
  assert.equal(revoked.outcome, 'proposed');
  const inactive = await resolve({ ...account, ...revoked.next });
  assert.equal(inactive.outcome === 'available' && inactive.response.status, 'admin_inactive');
});

test('blocked sources, deleted targets and dependent Team accounts cannot propose a mutation', async () => {
  const team = {
    ownerId, updatedAt: new Date(now).toISOString(), planCode: 'team', planSource: 'admin',
    billingStatus: 'none', entitlementStatus: 'active', entitlementEndsAt: new Date(now + 60000).toISOString(),
  };
  assert.equal((await preview({ ...target, deletion: 'pending' }, grant)).outcome, 'protected');
  for (const planSource of ['billing', 'promotion', 'unknown']) {
    assert.equal((await preview({ ...target, account: { ...team, planSource } }, grant)).outcome, 'protected');
  }
  assert.equal((await preview({ ...target, account: team, staff: 'active' }, revoke)).outcome, 'staff_dependency');
  assert.equal((await preview({ ...target, account: team, staff: 'unknown' }, { ...grant, plan: 'pro' })).outcome, 'staff_dependency');
  assert.equal((await preview(target, revoke)).outcome, 'no_change');
  assert.equal((await preview(target, { ...grant, expiresAtMs: now + 60001 })).outcome, 'invalid');
});
