// Isolated candidate. No provider connection or request-header trust.
// admit must implement bounded, server-owned ingress admission BEFORE any DB
// lookup. A synthetic true in tests is not evidence of a production edge gate.
import {createHash} from 'node:crypto';
const handle=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
const digest=x=>x===null?null:createHash('sha256').update(x).digest('hex');
const LOOKUP=`SELECT (
  EXISTS(SELECT 1 FROM admin_fixture.admin_session_handles
    WHERE handle_digest=$1 AND lifecycle_id IS NOT NULL AND revoked_at IS NULL)
  OR EXISTS(SELECT 1 FROM admin_fixture.pending_logins
    WHERE handle_digest=$2 AND expires_at_ms>floor(extract(epoch FROM statement_timestamp())*1000))
) AS actionable`;
// No provider MFA check is required to revoke one's own opaque local handle.
// Lookup only projects a boolean; expired but not revoked managed sessions may
// still be revoked. Already revoked/absent handles cannot use the reserve.
export function createFixtureLogoutReserve({admit,query,takeQuota}) {
  if([admit,query,takeQuota].some(f=>typeof f!=='function'))throw Error('Logout reserve unavailable');
  return async function reserveLogout({request,sessionHandle,pendingHandle}={}) {
    try {
      if((sessionHandle!==null&&!handle(sessionHandle))||(pendingHandle!==null&&!handle(pendingHandle))||
        (sessionHandle===null&&pendingHandle===null))return false;
      const admission=await admit(request);
      if(admission!==true)return admission===false?false:null;
      const result=await query(LOOKUP,[digest(sessionHandle),digest(pendingHandle)]);
      if(result?.rowCount!==1||!Array.isArray(result.rows)||result.rows.length!==1||
        typeof result.rows[0]?.actionable!=='boolean')return null;
      if(!result.rows[0].actionable)return false;
      const consumed=await takeQuota({kind:'logout_reserve'});
      return typeof consumed==='boolean'?consumed:null;
    }catch{return null;}
  };
}
