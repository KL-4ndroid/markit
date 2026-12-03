// Disposable fixture reader. Never mounted in Next or used as a login endpoint.
// A provider identity must come from an independent current server verification,
// not an unverified JWT, caller-supplied identity or browser claims.
import { createHash } from 'node:crypto';
import { evaluateReadPolicy, POLICY_ROLES, READ_CAPABILITIES } from './read-policy.mjs';
const uuid = x => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const handle = x => typeof x === 'string' && /^[A-Za-z0-9_-]{43}$/.test(x);
const time = x => Number.isSafeInteger(x) && x >= 0;
const ms = x => x instanceof Date ? x.getTime() : NaN;
const object = x => x !== null && typeof x === 'object' && !Array.isArray(x);
const exact = (x, keys) => object(x) && Object.keys(x).length === keys.length && keys.every(k => Object.hasOwn(x,k));

// One SQL statement: identity binding, session state, roles and grants all read
// under a single snapshot. Current committed revocations are visible on the
// next query. This does not lock a subsequent business read or audit transaction.
const LOAD = `WITH eligible AS (
  SELECT p.id AS principal_id, l.provider_user_id, s.provider_session_id,
    s.issued_at, s.last_seen_at, statement_timestamp() AS checked_at,
    LEAST(s.expires_at,to_timestamp($4::double precision/1000)) AS expires_at
  FROM admin_fixture.admin_session_handles s
  JOIN admin_fixture.principals p ON p.id=s.principal_id
  JOIN admin_fixture.admin_identity_links l ON l.principal_id=p.id
  WHERE s.handle_digest=$1 AND l.provider_user_id=$2 AND s.provider_session_id=$3
    AND p.state='active' AND l.revoked_at IS NULL AND l.linked_at<=statement_timestamp()
    AND s.revoked_at IS NULL AND s.expires_at>statement_timestamp()
    AND s.last_seen_at>statement_timestamp()-interval '30 minutes'
    AND s.last_seen_at<=statement_timestamp()
    AND to_timestamp($4::double precision/1000)>statement_timestamp()
), current_roles AS (
  SELECT a.id,a.role_name FROM admin_fixture.admin_role_assignments a
  JOIN eligible e ON e.principal_id=a.principal_id
  WHERE a.revoked_at IS NULL AND a.granted_at<=statement_timestamp()
), current_grants AS (
  SELECT DISTINCT g.capability, g.scope_kind, g.scope_id
  FROM admin_fixture.admin_scope_grants g
  JOIN current_roles a ON a.id=g.assignment_id AND a.role_name=g.role_name
  JOIN admin_fixture.admin_role_capabilities c ON c.role_name=g.role_name
    AND c.capability=g.capability AND c.scope_kind=g.scope_kind
  WHERE g.revoked_at IS NULL AND g.granted_at<=statement_timestamp()
)
SELECT e.*,
  COALESCE((SELECT jsonb_agg(role_name ORDER BY role_name) FROM current_roles),'[]'::jsonb) AS roles,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('capability',capability,'scope',
    CASE WHEN scope_kind='platform' THEN jsonb_build_object('kind',scope_kind)
    ELSE jsonb_build_object('kind',scope_kind,'id',scope_id) END)
    ORDER BY capability,scope_kind,scope_id) FROM current_grants),'[]'::jsonb) AS grants
FROM eligible e`;

export function createFixtureRbacReader({query,now}) {
  if(typeof query!=='function'||typeof now!=='function') throw Error('RBAC reader unavailable');
  return async function loadCurrentGrants(input) {
    try {
      if(!object(input)) return null;
      const {sessionHandle,identity}=input;
      const start=now();
      if(!time(start)||!handle(sessionHandle)||!uuid(identity?.userId)||!uuid(identity?.providerSessionId)||
        identity.assurance!=='aal2'||identity.verifiedTotp!==true||!time(identity.expiresAtMs)||identity.expiresAtMs<=start) return null;
      const result=await query(LOAD,[createHash('sha256').update(sessionHandle).digest('hex'),
        identity.userId,identity.providerSessionId,identity.expiresAtMs]);
      const finish=now();
      if(!time(finish)||finish<start||finish>=identity.expiresAtMs||result?.rowCount!==1||!Array.isArray(result.rows)||result.rows.length!==1) return null;
      const r=result.rows[0];
      if(!uuid(r?.principal_id)||r.provider_user_id!==identity.userId||r.provider_session_id!==identity.providerSessionId||
        !Array.isArray(r.roles)||!r.roles.length||r.roles.some(x=>!POLICY_ROLES.includes(x))||new Set(r.roles).size!==r.roles.length||
        !Array.isArray(r.grants)||!r.grants.length) return null;
      const roles=[...r.roles], grants=[];
      for(const g of r.grants){
        if(!exact(g,['capability','scope'])||!READ_CAPABILITIES.includes(g.capability)||!object(g.scope)||
          !exact(g.scope,g.scope.kind==='platform'?['kind']:['kind','id'])) return null;
        grants.push({capability:g.capability,scope:{...g.scope}});
      }
      if(new Set(grants.map(g=>JSON.stringify([g.capability,g.scope.kind,g.scope.id??null]))).size!==grants.length) return null;
      const snapshot={identityKind:'platform_admin',audience:'stallight-admin',principalState:'active',sessionState:'active',
        assurance:'aal2',principalId:r.principal_id,sessionPrincipalId:r.principal_id,
        // Domain-separated internal comparison reference; never an auth credential.
        sessionBinding:createHash('sha256').update('stallight-admin-read-binding:v1:').update(sessionHandle).digest('hex'),
        issuedAtMs:ms(r.issued_at),lastSeenAtMs:ms(r.last_seen_at),checkedAtMs:ms(r.checked_at),expiresAtMs:ms(r.expires_at),roles,grants};
      if(snapshot.expiresAtMs>identity.expiresAtMs||grants.some(g=>!evaluateReadPolicy(snapshot,g,finish).allowed)) return null;
      return Object.freeze({...snapshot,roles:Object.freeze(roles),grants:Object.freeze(grants.map(g=>Object.freeze({...g,scope:Object.freeze(g.scope)})))});
    } catch { return null; }
  };
}
