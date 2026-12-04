import {
  resolveServerAccountCapabilities,
  type SubscriptionAccountRecord,
} from '../../../lib/subscription/account-capability-server';
import { evaluateReadPolicy } from './read-policy.mjs';

const accountIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const relationshipRoles = new Set(['owner', 'manager', 'operator', 'viewer']);

type Identity = {
  sessionRef: string;
  snapshot: Parameters<typeof evaluateReadPolicy>[0];
};

type Target = {
  accountId: string;
  ownerId: string;
  relationship: 'owner' | 'manager' | 'operator' | 'viewer';
};

type Ports = {
  now(): number;
  currentIdentity(): Promise<Identity | null>;
  consumeQuota(identity: Identity): Promise<'allowed' | 'limited'>;
  lookup(accountId: string): Promise<Target | null>;
  readAccount(ownerId: string): Promise<SubscriptionAccountRecord | null>;
  appendAudit(event: { principalId: string; accountId: string; outcome: 'found' | 'not_found' }): Promise<void>;
};

function parseAccountId(input: unknown): string | null {
  if (!input || typeof input !== 'object' || Array.isArray(input) || Object.keys(input).length !== 1 ||
      !Object.hasOwn(input, 'accountId')) return null;
  const { accountId } = input as { accountId: unknown };
  return typeof accountId === 'string' && accountIdPattern.test(accountId) ? accountId : null;
}

function mayRead(identity: Identity | null, accountId: string, nowMs: number): identity is Identity {
  return Boolean(identity?.sessionRef && evaluateReadPolicy(identity.snapshot, {
    capability: 'member.read_minimal',
    scope: { kind: 'account', id: accountId },
  }, nowMs).allowed);
}

/** Server-side contract. The caller supplies trusted identity, quota, lookup and audit ports. */
export async function readMemberAccess(input: unknown, ports: Ports) {
  const accountId = parseAccountId(input);
  if (!accountId) return { outcome: 'invalid' } as const;
  try {
    const identity = await ports.currentIdentity();
    if (!mayRead(identity, accountId, ports.now())) return { outcome: 'forbidden' } as const;
    const quota = await ports.consumeQuota(identity);
    if (quota === 'limited') return { outcome: 'limited' } as const;
    if (quota !== 'allowed') return { outcome: 'unavailable' } as const;

    // Null is an authoritative empty result. Service failures must throw.
    const target = await ports.lookup(accountId);
    const ownerId = target?.ownerId ?? accountId;
    if (target && (target.accountId !== accountId || !accountIdPattern.test(ownerId) ||
      !relationshipRoles.has(target.relationship) || (target.relationship === 'owner') !== (accountId === ownerId))) {
      return { outcome: 'unavailable' } as const;
    }
    if (!mayRead(identity, ownerId, ports.now())) return { outcome: 'forbidden' } as const;

    const observedAtMs = ports.now();
    const account = target ? await ports.readAccount(ownerId) : null;
    if (account?.planSource === 'admin' && account.entitlementStatus === 'unknown') {
      return { outcome: 'unavailable' } as const;
    }
    const resolution = target && await resolveServerAccountCapabilities({
      actorId: identity.snapshot.principalId,
      ownerId,
      nowMs: observedAtMs,
      // Product actor lookup is separate. The scoped Admin port already bound
      // this exact owner. Only reuse the product model's resolution here.
      repository: { readForActor: async () => ({ access: 'allowed', account }) },
    });
    if (resolution && resolution.outcome !== 'available') return { outcome: 'unavailable' } as const;

    const stillAuthorized = async () => {
      const current = await ports.currentIdentity();
      const nowMs = ports.now();
      return nowMs >= observedAtMs && mayRead(current, accountId, nowMs) &&
        current.sessionRef === identity.sessionRef && current.snapshot.principalId === identity.snapshot.principalId &&
        mayRead(current, ownerId, nowMs);
    };
    if (!await stillAuthorized()) return { outcome: 'forbidden' } as const;
    await ports.appendAudit({ principalId: identity.snapshot.principalId, accountId, outcome: target ? 'found' : 'not_found' });
    if (!await stillAuthorized()) return { outcome: 'forbidden' } as const;
    if (!target || !resolution) return { outcome: 'not_found' } as const;

    const { status, capabilities } = resolution.response;
    // An entitlement that expired while auditing needs a fresh read.
    if (status === 'admin_enabled' && capabilities.entitlementEndsAt !== null &&
        Date.parse(capabilities.entitlementEndsAt) < ports.now()) return { outcome: 'unavailable' } as const;
    return {
      outcome: 'found',
      member: {
        label: `帳號 ••••${accountId.slice(-4)}`,
        relationship: target.relationship,
        assignedPlan: account?.planCode ?? null,
        source: account?.planSource ?? 'free',
        status,
        effectivePlan: status === 'admin_inactive' ? 'free' : capabilities.planCode,
        expiresAt: typeof account?.entitlementEndsAt === 'string'
          ? new Date(account.entitlementEndsAt).toISOString()
          : null,
        observedAt: new Date(observedAtMs).toISOString(),
      },
    } as const;
  } catch {
    return { outcome: 'unavailable' } as const;
  }
}
