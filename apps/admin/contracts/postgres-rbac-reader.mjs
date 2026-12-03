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
const LOAD = 'SELECT * FROM admin_fixture.load_fixture_rbac($1::text,$2::uuid,$3::uuid,$4::bigint)';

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
