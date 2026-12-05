// Unmounted provider transport candidate. Native fetch must honor AbortSignal.
// No credentials, retries, endpoint discovery or browser storage.
export function createBoundedProviderFetch({origin,fetchImpl=fetch,timeoutMs=5000,maxBytes=262144,enrollmentMaxBytes=maxBytes}){
 let base;
 try{base=new URL(origin);}catch{throw Error('Provider transport unavailable');}
 if(base.protocol!=='https:'||base.origin!==origin||typeof fetchImpl!=='function'||
  !Number.isSafeInteger(timeoutMs)||timeoutMs<1||timeoutMs>10000||
  !Number.isSafeInteger(maxBytes)||maxBytes<1||maxBytes>1048576||
  !Number.isSafeInteger(enrollmentMaxBytes)||enrollmentMaxBytes<maxBytes||enrollmentMaxBytes>1048576)throw Error('Provider transport unavailable');
 return async function bounded(input,init){
  let timer,reader,controller;
  try{
   const request=new Request(input,init),url=new URL(request.url);
   if(url.origin!==origin||!url.pathname.startsWith('/auth/v1/')||url.username||url.password||url.hash||request.signal.aborted)
     throw Error('Denied');
   const limit=request.method==='POST' && url.pathname==='/auth/v1/factors' ? enrollmentMaxBytes : maxBytes;
   controller=new AbortController();
   const signal=AbortSignal.any([request.signal,controller.signal]);
   timer=setTimeout(()=>controller.abort(),timeoutMs);
   // Refuse redirects rather than forwarding credentials to another endpoint.
   const response=await fetchImpl(request,{signal,redirect:'error',cache:'no-store'});
   if(signal.aborted||!(response instanceof Response)||response.redirected)throw Error('Denied');
   const declared=response.headers.get('content-length');
   if(declared!==null&&(!/^\d+$/.test(declared)||Number(declared)>limit))throw Error('Denied');
   const chunks=[];let size=0;
   if(response.body){
    reader=response.body.getReader();
    for(;;){
     const part=await reader.read();
     if(signal.aborted)throw Error('Denied');
     if(part.done)break;
     size+=part.value.byteLength;
     if(size>limit)throw Error('Denied');
     chunks.push(part.value);
    }
   }
   if(signal.aborted)throw Error('Denied');
   const body=new Uint8Array(size);let offset=0;
   for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.byteLength;}
   const headers=new Headers(response.headers);
   // Native fetch may already have decompressed the bytes. Do not forward
   // transport framing metadata or cookies into the reconstructed response.
   for(const key of ['content-length','content-encoding','transfer-encoding','set-cookie'])headers.delete(key);
   return new Response(response.body===null?null:body,{status:response.status,statusText:response.statusText,headers});
  }catch{
   controller?.abort();
   if(reader)try{await reader.cancel();}catch{/* native abort already closed */}
   throw Error('Provider transport unavailable');
  }finally{
   if(timer!==undefined)clearTimeout(timer);
   reader?.releaseLock();
  }
 };
}


// The SDK may retry a network failure or a retryable upstream response. A
// rotating refresh credential gets one actual transmission per client.
export function oneShotProviderRefresh(fetchProvider) {
  let sent = false;
  return async (input,init) => {
    const request = new Request(input,init);
    const url = new URL(request.url);
    if (url.pathname === '/auth/v1/token' && url.searchParams.get('grant_type') === 'refresh_token') {
      if (sent) return Response.json({code:'refresh_not_retried',msg:'Refresh denied'}, {status:400});
      sent = true;
    }
    return fetchProvider(request);
  };
}
