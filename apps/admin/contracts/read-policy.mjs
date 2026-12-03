// A01-02/03 synthetic reference model. Not imported by runtime routes.
// Inputs must ultimately be supplied by a reviewed server-side identity adapter,
// never by headers, request bodies, cookies, user metadata or browser claims.
const scopes = Object.freeze({
  'overview.read': 'platform',
  'member.read_minimal': 'account',
  'billing.read_summary': 'owner',
  'price.read': 'platform',
  'analytics.read_aggregate': 'platform',
  'beta.read': 'platform',
  'release.read': 'platform',
  'support.assigned': 'ticket',
  'announcement.read': 'platform',
  'health.read_sanitized': 'platform',
  'governance.read_status': 'platform',
  'audit.read': 'platform',
  'admin.roles.read': 'platform',
  'cost.read_aggregate': 'platform',
});

const roleCapabilities = Object.freeze({
  super_admin: Object.freeze(['admin.roles.read','audit.read','governance.read_status']),
  ops: Object.freeze(['overview.read','member.read_minimal','beta.read','announcement.read']),
  finance: Object.freeze(['billing.read_summary','price.read','cost.read_aggregate']),
  product: Object.freeze(['overview.read','analytics.read_aggregate','beta.read','release.read']),
  support: Object.freeze(['support.assigned','member.read_minimal']),
  developer: Object.freeze(['health.read_sanitized','release.read']),
  analyst: Object.freeze(['overview.read','analytics.read_aggregate','cost.read_aggregate']),
});

export const POLICY_ROLES = Object.freeze(Object.keys(roleCapabilities));
export const READ_CAPABILITIES = Object.freeze(Object.keys(scopes));
export const SESSION_LIMITS = Object.freeze({
  idleMs: 30 * 60 * 1000,
  absoluteMs: 8 * 60 * 60 * 1000,
  snapshotMs: 30 * 1000,
});

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) && value !== 'all';
const time = value => Number.isSafeInteger(value) && value >= 0;
const owns = (record, key) => typeof key === 'string' && Object.hasOwn(record, key);
const deny = () => ({ allowed: false });
const validScope = (scope, kind) => object(scope) && scope.kind === kind &&
  (kind === 'platform' ? !Object.hasOwn(scope, 'id') : id(scope.id));
const sameScope = (a, b) => a.kind === b.kind && (a.kind === 'platform' || a.id === b.id);

export function evaluateReadPolicy(snapshot, request, nowMs) {
  if (!object(snapshot) || !object(request) || !time(nowMs)) return deny();
  // Explicit verified identity boundary; this is a contract, not a token verifier.
  if (snapshot.identityKind !== 'platform_admin' || snapshot.audience !== 'stallight-admin' ||
      snapshot.principalState !== 'active' || snapshot.sessionState !== 'active' ||
      snapshot.assurance !== 'aal2' || !id(snapshot.principalId) ||
      snapshot.sessionPrincipalId !== snapshot.principalId) return deny();
  const { issuedAtMs, lastSeenAtMs, checkedAtMs, expiresAtMs } = snapshot;
  if (![issuedAtMs,lastSeenAtMs,checkedAtMs,expiresAtMs].every(time) ||
      issuedAtMs > lastSeenAtMs || lastSeenAtMs > checkedAtMs || checkedAtMs > nowMs ||
      expiresAtMs <= nowMs || expiresAtMs - issuedAtMs > SESSION_LIMITS.absoluteMs ||
      nowMs - issuedAtMs >= SESSION_LIMITS.absoluteMs ||
      nowMs - lastSeenAtMs >= SESSION_LIMITS.idleMs ||
      nowMs - checkedAtMs > SESSION_LIMITS.snapshotMs) return deny();
  if (!Array.isArray(snapshot.roles) || snapshot.roles.length === 0 ||
      snapshot.roles.some(role => !owns(roleCapabilities, role)) ||
      new Set(snapshot.roles).size !== snapshot.roles.length ||
      !Array.isArray(snapshot.grants)) return deny();
  // Validate the entire authoritative grant set before evaluating any action.
  if (snapshot.grants.some(grant => !object(grant) || !owns(scopes, grant.capability) ||
      !validScope(grant.scope, scopes[grant.capability]))) return deny();
  const capability = request.capability;
  // The finite read-only allowlist excludes writes, exports and raw business data.
  if (!owns(scopes, capability) || !validScope(request.scope, scopes[capability])) return deny();
  if (!snapshot.roles.some(role => roleCapabilities[role].includes(capability))) return deny();
  if (!snapshot.grants.some(grant => grant.capability === capability &&
      sameScope(grant.scope, request.scope))) return deny();
  return { allowed: true };
}
