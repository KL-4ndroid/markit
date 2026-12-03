// Disposable fixture only; no provider configuration, browser input or runtime wiring.
import { createHash, randomUUID } from 'node:crypto';
import { evaluateReadPolicy } from './read-policy.mjs';
const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const time=x=>Number.isSafeInteger(x)&&x>=0;
const digest=x=>createHash('sha256').update(x).digest('hex');
const statement='SELECT admin_fixture.record_overview_activity($1,$2,$3,$4,$5,$6,$7) AS recorded';
const capability={capability:'overview.read',scope:{kind:'platform'}};
// The trusted caller owns the request-scoped identity verification. query must
// resolve only after SERIALIZABLE commit. Never retry a failed transaction
// against a cached provider proof or permission snapshot.
export function createFixtureOverviewActivity({query,now}) {
  if(typeof query!=='function'||typeof now!=='function')throw Error('Activity store unavailable');
  return async function record(input) {
    try {
      if(!input||typeof input!=='object')return false;
      const {sessionHandle,identity,snapshot}=input;
      const checked=now();
      if(!time(checked)||typeof sessionHandle!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(sessionHandle)||
        !uuid(identity?.userId)||!uuid(identity?.providerSessionId)||identity.assurance!=='aal2'||
        identity.verifiedTotp!==true||!time(identity.expiresAtMs)||identity.expiresAtMs<=checked||
        !uuid(snapshot?.principalId)||snapshot.sessionBinding!==digest('stallight-admin-read-binding:v1:'+sessionHandle)||
        snapshot.expiresAtMs>identity.expiresAtMs||!evaluateReadPolicy(snapshot,capability,checked).allowed) return false;
      const result=await query(statement,[digest(sessionHandle),snapshot.principalId,identity.userId,
        identity.providerSessionId,snapshot.issuedAtMs,identity.expiresAtMs,randomUUID()]);
      return result?.rowCount===1&&Array.isArray(result.rows)&&result.rows.length===1&&result.rows[0]?.recorded===true;
    }catch{return false;}
  };
}
