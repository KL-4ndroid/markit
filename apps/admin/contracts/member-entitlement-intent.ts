import {
  resolveServerAccountCapabilities,
  type SubscriptionAccountRecord,
} from '../../../lib/subscription/account-capability-server';

export type EntitlementIntent =
  | { action: 'grant'; plan: 'pro' | 'team'; expiresAtMs: number }
  | { action: 'revoke' };

type TargetState = {
  ownerId: string;
  ownership: 'confirmed' | 'unknown';
  deletion: 'clear' | 'pending' | 'unknown';
  staff: 'none' | 'active' | 'unknown';
  account: SubscriptionAccountRecord | null;
};

/** Proposes a canonical row for preview. It has no authority to write one. */
export async function previewMemberEntitlement(
  target: TargetState,
  intent: EntitlementIntent,
  nowMs: number,
  maxGrantMs: number,
) {
  if (target.ownership !== 'confirmed' || target.deletion !== 'clear' || !target.ownerId ||
      !Number.isSafeInteger(nowMs) || !Number.isSafeInteger(maxGrantMs) || maxGrantMs <= 0) {
    return { outcome: 'protected' } as const;
  }

  const current = target.account;
  const resolution = await resolveServerAccountCapabilities({
    actorId: target.ownerId,
    ownerId: target.ownerId,
    nowMs,
    // An already-bound record is provided by the Admin operation's scoped read port.
    repository: { readForActor: async () => ({ access: 'allowed', account: current }) },
  });
  if (resolution.outcome !== 'available') return { outcome: 'protected' } as const;
  if (current && current.planSource !== 'free' && current.planSource !== 'admin') {
    return { outcome: 'protected' } as const;
  }
  if (current?.planSource === 'admin' &&
      (current.entitlementStatus !== 'active' && current.entitlementStatus !== 'inactive')) {
    return { outcome: 'protected' } as const;
  }
  if (current?.planCode === 'team' && target.staff !== 'none' &&
      (intent.action === 'revoke' || intent.plan !== 'team')) {
    return { outcome: 'staff_dependency' } as const;
  }

  if (intent.action === 'revoke') {
    if (current?.planSource !== 'admin' || current.entitlementStatus !== 'active') {
      return { outcome: 'no_change' } as const;
    }
    const planCode = current.planCode;
    const expires = current.entitlementEndsAt;
    if ((planCode !== 'pro' && planCode !== 'team') || (typeof expires !== 'string' && expires !== null)) {
      return { outcome: 'protected' } as const;
    }
    return {
      outcome: 'proposed',
      next: { planCode, planSource: 'admin', billingStatus: 'none', entitlementStatus: 'inactive', entitlementEndsAt: expires },
    } as const;
  }
  if (intent.action !== 'grant' || (intent.plan !== 'pro' && intent.plan !== 'team') ||
      !Number.isSafeInteger(intent.expiresAtMs) || intent.expiresAtMs <= nowMs ||
      intent.expiresAtMs - nowMs > maxGrantMs || !Number.isFinite(new Date(intent.expiresAtMs).getTime())) {
    return { outcome: 'invalid' } as const;
  }
  return {
    outcome: 'proposed',
    next: {
      planCode: intent.plan,
      planSource: 'admin',
      billingStatus: 'none',
      entitlementStatus: 'active',
      entitlementEndsAt: new Date(intent.expiresAtMs).toISOString(),
    },
  } as const;
}
