import { createProviderSessionObserver } from './provider-session-observer.mjs';

const querySession = 'SELECT * FROM stallight_admin_private.observe_provider_session($1::uuid, $2::uuid)';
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
