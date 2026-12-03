// Disposable composition only. Never imported by a mounted route.
// Every request has independent temporary state; no provider proof cache.
import {createReadBoundary} from './read-boundary.mjs';
const name='__Host-stallight-admin-session=';
const handle=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
function localHandle(request){
  if(request.headers.has('authorization'))return null;
  const raw=request.headers.get('cookie')??'';
  if(raw.length>8192)return null;
  const values=raw.split(';').map(x=>x.trim()).filter(x=>x.startsWith(name));
  if(values.length!==1)return null;
  const value=values[0].slice(name.length);
  return handle(value)?value:null;
}
export function createFixtureOverviewEndpoint({origin,verifyCurrent,loadGrants,recordActivity,consumeQuota,readOverview,now}){
 if([verifyCurrent,loadGrants,recordActivity,consumeQuota,readOverview,now].some(f=>typeof f!=='function'))
   throw Error('Fixture overview unavailable');
 return async function overview(request){
   // Local variables belong only to this invocation. A fresh identity and RBAC
   // query is required on every boundary recheck, including after audit.
   let current=null;
   const resolveIdentity=async incoming=>{
     current=null;
     if(incoming!==request)return null;
     const sessionHandle=localHandle(incoming);
     if(!sessionHandle)return null;
     const identity=await verifyCurrent(sessionHandle);
     if(!identity)return null;
     const snapshot=await loadGrants({sessionHandle,identity});
     if(!snapshot)return null;
     current={sessionHandle,identity,snapshot};
     return snapshot;
   };
   const appendAudit=async(event,snapshot)=>{
     const binding=current;current=null;
     if(!binding||binding.snapshot!==snapshot||event.principalId!==snapshot.principalId||
       event.capability!=='overview.read'||event.scopeKind!=='platform'||event.outcome!=='authorized_read')return false;
     return recordActivity(binding);
   };
   try{return await createReadBoundary({origin,resolveIdentity,consumeQuota,readOverview,appendAudit,now})(request);}
   finally{current=null;}
 };
}
