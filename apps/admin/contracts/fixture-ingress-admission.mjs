// Unmounted admission contract. verifyIngress MUST be supplied by an
// independently reviewed trusted server adapter; client headers are not proof.
const response=(status,error)=>new Response(JSON.stringify({error}),{status,headers:{
 'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff'}});
export function createFixtureIngressAdmission({verifyIngress,takeQuota}){
 if(typeof verifyIngress!=='function'||typeof takeQuota!=='function')throw Error('Ingress unavailable');
 return async function admit(request){
  try{
   if(!(request instanceof Request)||request.signal.aborted)return null;
   const trusted=await verifyIngress(request);
   if(request.signal.aborted)return null;
   if(trusted!==true)return trusted===false?false:null;
   const allowed=await takeQuota();
   return request.signal.aborted?null:typeof allowed==='boolean'?allowed:null;
  }catch{return null;}
 };
}
// Admission is independent of application authorization. Preserve all existing
// boundary checks and reject before provider, grant and aggregate queries.
export function createFixtureAdmittedOverview({origin,admit,overview}){
 let u;
 try{u=new URL(origin);}catch{throw Error('Overview unavailable');}
 if(u.protocol!=='https:'||u.origin!==origin||typeof admit!=='function'||typeof overview!=='function')throw Error('Overview unavailable');
 return async request=>{
  try{
   const url=new URL(request.url);
   if(url.origin!==origin||url.pathname!=='/api/admin/v1/overview'||url.search||url.hash)return response(404,'not_found');
   if(request.method!=='GET')return response(405,'method_not_allowed');
   const o=request.headers.get('origin'),site=request.headers.get('sec-fetch-site');
   if((o!==null&&o!==origin)||(site!==null&&!['same-origin','none'].includes(site)))return response(403,'forbidden');
   if(request.signal.aborted)return response(503,'unavailable');
   const allowed=await admit(request);
   if(request.signal.aborted||allowed!==true)return allowed===false&&!request.signal.aborted?response(429,'rate_limited'):response(503,'unavailable');
   const r=await overview(request);
   return request.signal.aborted?response(503,'unavailable'):r;
  }catch{return response(503,'unavailable');}
 };
}
