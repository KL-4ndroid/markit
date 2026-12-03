// Disposable PostgreSQL rehearsal adapter. Not a production runtime adapter.
// One enrolled administrator is the current design. All submitted account
// identifiers share the same password budget, and all pending handles share
// the same MFA budget. This bounds storage and prevents handle rotation resets.
const digest = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);

function bucketFor(scope) {
  switch (scope?.kind) {
    case 'ingress': return scope.key === undefined ? 'ingress' : null;
    case 'account': return digest(scope.key) ? 'password' : null;
    case 'pending': return scope.key === null || digest(scope.key) ? 'mfa' : null;
    case 'logout': return scope.key === undefined ? 'logout' : null;
    default: return null;
  }
}

// Only a trusted role-bound query port can execute this fixed statement. The
// database owns time and policy. An UPDATE rechecks the row after concurrent
// writers commit, so successful consumption cannot exceed the window budget.
// No request headers, identifiers, passwords, codes or handles enter SQL.
const CONSUME = `WITH consumed AS (
  UPDATE admin_fixture.auth_quota_buckets
  SET window_started_at = CASE
        WHEN window_started_at IS NULL OR
          statement_timestamp() >= window_started_at + window_seconds * interval '1 second'
        THEN statement_timestamp() ELSE window_started_at END,
      used = CASE
        WHEN window_started_at IS NULL OR
          statement_timestamp() >= window_started_at + window_seconds * interval '1 second'
        THEN 1 ELSE used + 1 END
  WHERE bucket = $1 AND (
    window_started_at IS NULL OR (
      statement_timestamp() >= window_started_at AND (
        statement_timestamp() >= window_started_at + window_seconds * interval '1 second'
        OR used < max_hits
      )
    )
  )
  RETURNING 1
)
SELECT CASE WHEN EXISTS (SELECT 1 FROM consumed) THEN true
  WHEN EXISTS (SELECT 1 FROM admin_fixture.auth_quota_buckets WHERE bucket = $1) THEN false
  ELSE NULL END AS allowed`;

// true=consumed, false=limited, null=unavailable. No permissive fallback.
// Caller must await committed query success before proceeding to Auth.
export function createFixtureAuthQuota(query) {
  if (typeof query !== 'function') throw new Error('Quota store unavailable');
  return async function takeQuota(scope) {
    try {
      const bucket = bucketFor(scope);
      if (bucket === null) return null;
      const result = await query(CONSUME, [bucket]);
      if (result?.rowCount !== 1 || !Array.isArray(result.rows) || result.rows.length !== 1) return null;
      const allowed = result.rows[0]?.allowed;
      return typeof allowed === 'boolean' ? allowed : null;
    } catch { return null; }
  };
}
