const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const time = value => Number.isSafeInteger(value) && value >= 0;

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
      const record = await readSession({ userId, providerSessionId });
      if (!record || record.userId !== userId || record.providerSessionId !== providerSessionId) return null;
      const policy = await readPolicy();
      const checkedAtMs = now();
      if (!time(checkedAtMs) || checkedAtMs < start || !policy || !time(policy.observedAtMs) ||
          policy.observedAtMs < start || policy.observedAtMs > checkedAtMs ||
          policy.singleSession !== 'disabled' || policy.lowAal !== 'disabled' ||
          !['aal1', 'aal2'].includes(record.sessionAssurance) ||
          typeof record.verifiedTotp !== 'boolean' || typeof record.sessionTotpVerified !== 'boolean' ||
          (record.sessionTotpVerified && (!record.verifiedTotp || record.sessionAssurance !== 'aal2')) ||
          !time(record.createdAtMs) || record.createdAtMs > start) return null;

      if (record.notAfterMs !== null && (!time(record.notAfterMs) || record.notAfterMs <= checkedAtMs)) return null;
      for (const [limit, since] of [
        [policy.timeboxMs, record.createdAtMs],
        [policy.inactivityMs, record.refreshedAtMs],
      ]) {
        if (limit === 'disabled') continue;
        if (!time(limit) || limit === 0 || !time(since) || since < record.createdAtMs ||
            since > start || checkedAtMs - since >= limit) return null;
      }
      return { userId, providerSessionId, active: true, sessionAssurance: record.sessionAssurance,
        verifiedTotp: record.verifiedTotp, sessionTotpVerified: record.sessionTotpVerified, checkedAtMs };
    } catch {
      return null;
    }
  };
}
