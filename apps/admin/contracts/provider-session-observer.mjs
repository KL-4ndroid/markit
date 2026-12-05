import { PROVIDER_CHECK_BUDGET_MS } from './provider-identity.mjs';

const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const time = value => Number.isSafeInteger(value) && value >= 0;
const withinLimit = (limit, since, start, end) => limit === 'disabled' ||
  (time(limit) && limit > 0 && time(since) && since <= start && end - since < limit);

/** Evaluate scoped provider observations. Policy evidence must come from the
 * same provider instance, sampled during this lookup by a trusted adapter.
 * Unsupported policies and ambiguous observations fail closed.
 */
export function createProviderSessionObserver({ readSession, readPolicy, now }) {
  return async ({ userId, providerSessionId }) => {
    if (!uuid(userId) || !uuid(providerSessionId)) return null;
    try {
      const start = now();
      if (!time(start)) return null;
      const policy = await readPolicy();
      const policyReceivedAt = now();
      if (!time(policyReceivedAt) || !policy || !time(policy.observedAtMs) ||
          policy.observedAtMs < start || policy.observedAtMs > policyReceivedAt ||
          policyReceivedAt - start > PROVIDER_CHECK_BUDGET_MS || policy.singleSession !== 'disabled') return null;

      const record = await readSession({ userId, providerSessionId });
      const checkedAtMs = now();
      if (!time(checkedAtMs) || checkedAtMs < policyReceivedAt || checkedAtMs - start > PROVIDER_CHECK_BUDGET_MS ||
          !record || record.userId !== userId || record.providerSessionId !== providerSessionId ||
          !['aal1', 'aal2'].includes(record.sessionAssurance) ||
          typeof record.hasVerifiedFactor !== 'boolean' || typeof record.verifiedTotp !== 'boolean' ||
          typeof record.sessionTotpVerified !== 'boolean' ||
          (record.verifiedTotp && !record.hasVerifiedFactor) ||
          (record.sessionAssurance === 'aal2'
            ? !record.sessionTotpVerified || !record.verifiedTotp
            : record.sessionTotpVerified) ||
          !time(record.createdAtMs) || record.createdAtMs > start) return null;

      if (record.notAfterMs !== null && (!time(record.notAfterMs) || record.notAfterMs <= checkedAtMs)) return null;
      if (!withinLimit(policy.timeboxMs, record.createdAtMs, start, checkedAtMs)) return null;
      if (policy.inactivityMs !== 'disabled' &&
          (!time(record.refreshedAtMs) || record.refreshedAtMs < record.createdAtMs ||
           !withinLimit(policy.inactivityMs, record.refreshedAtMs, start, checkedAtMs))) return null;

      // GoTrue v2.199.0 considers any verified MFA factor when computing the
      // highest possible AAL. Only AAL1 below that ceiling needs this policy.
      if (record.sessionAssurance === 'aal1' && record.hasVerifiedFactor &&
          !withinLimit(policy.lowAal, record.createdAtMs, start, checkedAtMs)) return null;
      return { userId, providerSessionId, active: true, sessionAssurance: record.sessionAssurance,
        verifiedTotp: record.verifiedTotp, sessionTotpVerified: record.sessionTotpVerified, checkedAtMs };
    } catch {
      return null;
    }
  };
}
