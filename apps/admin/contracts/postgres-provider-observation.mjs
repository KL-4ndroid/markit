import { createProviderSessionObserver } from './provider-session-observer.mjs';

const querySession = 'SELECT * FROM stallight_admin_private.observe_provider_session($1::uuid, $2::uuid)';
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const timestamp = value => value instanceof Date ? value.getTime() : NaN;
const optionalTimestamp = value => value === null ? null : timestamp(value);

/** The supplied connection may execute only the reviewed private projection.
 * A missing policy source is never interpreted as a disabled policy.
 */
export function createPostgresProviderObservation({ query, readPolicy, now }) {
  if (![query, readPolicy, now].every(port => typeof port === 'function')) return async () => null;
  return createProviderSessionObserver({
    now,
    readPolicy,
    readSession: async ({ userId, providerSessionId }) => {
      const result = await query(querySession, [userId, providerSessionId]);
      if (result?.rows?.length !== 1) return null;
      const row = result.rows[0];
      return {
        userId: row.user_id,
        providerSessionId: row.session_id,
        sessionAssurance: row.assurance,
        hasVerifiedFactor: row.has_verified_factor,
        verifiedTotp: row.has_totp,
        sessionTotpVerified: row.bound_totp,
        createdAtMs: timestamp(row.created_at),
        refreshedAtMs: optionalTimestamp(row.refreshed_at),
        notAfterMs: optionalTimestamp(row.not_after),
      };
    },
  });
}

/** Factor projection for a caller that has already obtained a successful,
 * authoritative refresh in this request. It does not decide provider policy. */
export function createPostgresRefreshedFactorObservation({query,now}) {
  if (typeof query !== 'function' || typeof now !== 'function') throw Error('Provider observation unavailable');
  return async ({userId,providerSessionId}) => {
    if (!uuid(userId) || !uuid(providerSessionId)) return null;
    const result = await query(querySession,[userId,providerSessionId]);
    if (result?.rows?.length !== 1) return null;
    const row = result.rows[0];
    const checkedAtMs = now();
    const notAfter = optionalTimestamp(row.not_after);
    if (row.user_id !== userId || row.session_id !== providerSessionId ||
        (notAfter !== null && (!Number.isSafeInteger(notAfter) || notAfter <= checkedAtMs)) ||
        (row.assurance === 'aal2' && row.bound_totp !== true)) return null;
    return {userId,providerSessionId,active:true,sessionAssurance:row.assurance,
      verifiedTotp:row.has_totp,sessionTotpVerified:row.bound_totp,checkedAtMs};
  };
}
