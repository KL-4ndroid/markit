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
    // Server-only admission result, never a browser action.
    case 'logout_reserve': return scope.key === undefined ? 'logout_reserve' : null;
    default: return null;
  }
}

// Only the fixed database operation is executable by the fixture caller.
// The SQL body in the fixture owns policy, time and locking.
const CONSUME = 'SELECT admin_fixture.consume_auth_quota($1::text) AS allowed';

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
