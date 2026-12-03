// Disposable process-local capacity rehearsal; not distributed rate limiting.
// No request-selected lane, queue, timer release, identity or provider access.
const reply=(status,error)=>new Response(JSON.stringify({error}),{status,headers:{
 'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
export function createFixtureCapacityGate({handler,maxConcurrent}){
 if(typeof handler!=='function'||!Number.isSafeInteger(maxConcurrent)||maxConcurrent<1||maxConcurrent>32)throw Error('Capacity unavailable');
 let active=0;
 return async function guarded(request){
  if(request.signal.aborted)return reply(503,'unavailable');
  if(active>=maxConcurrent)return reply(429,'rate_limited');
  active++;
  try{
    const result=await handler(request);
    // No late successful response after client cancellation. Keep slot until
    // actual work settles; abort alone must not admit additional work.
    return request.signal.aborted||!(result instanceof Response)?reply(503,'unavailable'):result;
  }catch{return reply(503,'unavailable');}
  finally{active--;}
 };
}
