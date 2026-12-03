// Read boundary shared by tests and disabled server wiring. No provider or DB.
import { evaluateReadPolicy } from './read-policy.mjs';

const PATH = '/api/admin/v1/overview';
const CAPABILITY = 'overview.read';
const SCOPE = Object.freeze({kind:'platform'});
// Internal non-credential reference supplied by the trusted resolver only.
const validBinding = value => typeof value === 'string' && /^[0-9a-f]{64}$/.test(value);
const FIELDS = ['registeredAccounts','activeOwners','paidSubscriptions','monthlyRecurringTwd'];
const json = (status, value) => new Response(JSON.stringify(value), {
  status, headers: {'Content-Type':'application/json; charset=utf-8',
    'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'},
});
const err = (status, code) => json(status,{error:code});
function validOrigin(origin) {
  try {
    const url = new URL(origin);
    return url.protocol === 'https:' && url.origin === origin;
  } catch { return false; }
}
function projectOverview(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('invalid DTO');
  const data = {};
  for(const key of FIELDS) {
    if (!Object.hasOwn(raw,key)) throw Error('missing DTO field');
    const value = raw[key];
    if (value !== null && (!Number.isSafeInteger(value) || value < 0)) throw Error('invalid DTO field');
    data[key] = value;
  }
  return data;
}
// Trusted configuration and dependency injection are server-owned. Resolver must
// validate provider identity/current principal/session independently; never trust
// headers as roles. This fixture does not implement that resolver or a limiter.
export function createReadBoundary({ origin, resolveIdentity, consumeQuota, readOverview, appendAudit, now }) {
  const configured = validOrigin(origin) &&
    [resolveIdentity,consumeQuota,readOverview,appendAudit,now].every(fn=>typeof fn === 'function');
  return async function handle(request) {
    if (!configured) return err(503,'unavailable');
    try {
      const url = new URL(request.url);
      if(url.origin !== origin || url.pathname !== PATH || url.search || url.hash) return err(404,'not_found');
      if(request.method !== 'GET') return err(405,'method_not_allowed');
      const headerOrigin = request.headers.get('origin');
      const fetchSite = request.headers.get('sec-fetch-site');
      if((headerOrigin !== null && headerOrigin !== origin) ||
          (fetchSite !== null && !['same-origin','none'].includes(fetchSite))) return err(403,'forbidden');
      const snapshot = await resolveIdentity(request);
      if(!snapshot || !validBinding(snapshot.sessionBinding) || !evaluateReadPolicy(snapshot,{capability:CAPABILITY,scope:SCOPE},now()).allowed)
        return err(403,'forbidden');
      const actor = snapshot.principalId;
      const binding = snapshot.sessionBinding;
      const issued = snapshot.issuedAtMs;
      const stillAuthorized = candidate => candidate && candidate.principalId === actor &&
        candidate.sessionBinding === binding && candidate.issuedAtMs === issued &&
        evaluateReadPolicy(candidate,{capability:CAPABILITY,scope:SCOPE},now()).allowed;
      const quota = await consumeQuota({principalId:actor,capability:CAPABILITY});
      if(quota === false) return err(429,'rate_limited');
      if(quota !== true) return err(503,'unavailable');
      const data = projectOverview(await readOverview());
      // Re-resolve current identity before disclosure, no cross-request cache.
      const current = await resolveIdentity(request);
      if(!stillAuthorized(current))
        return err(403,'forbidden');
      const written = await appendAudit({principalId:actor,capability:CAPABILITY,
        scopeKind:'platform',outcome:'authorized_read',occurredAtMs:now()},current);
      if(written !== true) return err(503,'unavailable');
      // The audit records authorization at its write point, not delivery.
      // Revocation or session substitution during audit must prevent disclosure.
      // A residual race after this check still requires a production review.
      if(!stillAuthorized(await resolveIdentity(request))) return err(403,'forbidden');
      return json(200,{data});
    } catch {
      // Never disclose provider errors or request payloads.
      return err(503,'unavailable');
    }
  };
}
