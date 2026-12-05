import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {createBoundedProviderFetch} from './bounded-provider-fetch.mjs';
const origin='https://provider.example.invalid',url=origin+'/auth/v1/token';
const make=opts=>createBoundedProviderFetch({origin,...opts});
test('bounded response preserves SDK status/body and selected response metadata',async()=>{
 const run=make({fetchImpl:async(req,opts)=>{
   assert.equal(req.url,url);assert.equal(opts.redirect,'error');assert.equal(opts.signal.aborted,false);
   return new Response('{"ok":true}',{status:201,headers:{'content-type':'application/json','x-supabase-api-version':'fixture','set-cookie':'private=fixture'}});
 }});
 const r=await run(url);assert.equal(r.status,201);assert.deepEqual(await r.json(),{ok:true});
 assert.equal(r.headers.get('x-supabase-api-version'),'fixture');assert.equal(r.headers.get('set-cookie'),null);
});
test('reject wrong origin, non-auth path and pre-aborted request before dispatch',async()=>{
 let calls=0;const run=make({fetchImpl:async()=>{calls++;return new Response();}});
 for(const u of ['https://other.example.invalid/auth/v1/token',origin+'/rest/v1/table',url+'#fragment'])
  await assert.rejects(run(u),/unavailable/);
 const c=new AbortController();c.abort();await assert.rejects(run(url,{signal:c.signal}),/unavailable/);assert.equal(calls,0);
});
test('reject declared oversized response',async()=>{
 const run=make({maxBytes:8,fetchImpl:async()=>new Response('small',{headers:{'content-length':'9'}})});
 await assert.rejects(run(url),/unavailable/);
});
test('reject chunked oversized response and cancel reader',async()=>{
 let cancelled=0;
 const run=make({maxBytes:8,fetchImpl:async()=>new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array(9));},cancel(){cancelled++;}}))});
 await assert.rejects(run(url),/unavailable/);assert.equal(cancelled,1);
});
test('late noncooperative fetch result is denied without pretending it settled early',async()=>{
 let release,started;
 const dispatched=new Promise(r=>{started=r;});
 const run=make({timeoutMs:20,fetchImpl:async(_request,opts)=>{started(opts.signal);return new Promise(r=>{release=r;});}});
 let settled=false;const pending=run(url).then(()=>{settled=true;return true;},()=>{settled=true;return false;});
 const signal=await dispatched;
 await new Promise(r=>signal.addEventListener('abort',r,{once:true}));
 assert.equal(settled,false);release(new Response('late'));assert.equal(await pending,false);
});
test('invalid configuration fails closed',()=>{
 for(const opt of [{origin:'http://provider.example.invalid'},{timeoutMs:0},{maxBytes:1048577}])
  assert.throws(()=>make(opt),/unavailable/);
});
async function loopback(path,work){
 let observedClose,observedStart;
 const closed=new Promise(r=>{observedClose=r;}),started=new Promise(r=>{observedStart=r;});
 const server=createServer((_req,res)=>{
  res.once('close',observedClose);observedStart();
  if(path==='body'){res.writeHead(200,{'content-type':'application/json'});res.write('{"partial":');}
  // Header and body scenarios deliberately never finish.
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 const local='http://127.0.0.1:'+server.address().port;
 try{
  const run=make({timeoutMs:500,fetchImpl:(_request,opts)=>fetch(local,{signal:opts.signal,redirect:opts.redirect})});
  await work(run,started,closed);
 }finally{server.closeAllConnections();await new Promise(r=>server.close(r));}
}
for(const phase of ['headers','body'])test('native HTTP abort closes stalled '+phase,{timeout:5000},async()=>{
 await loopback(phase,async(run,started,closed)=>{
  const pending=assert.rejects(run(url),/unavailable/);
  await started;await pending;await closed;
 });
});
test('caller abort closes native body stream',{timeout:5000},async()=>{
 await loopback('body',async(run,started,closed)=>{
  const c=new AbortController(),pending=assert.rejects(run(url,{signal:c.signal}),/unavailable/);
  await started;c.abort();await pending;await closed;
 });
});
test('only the fixed enrollment response can use the higher byte limit',async()=>{
 const run=make({maxBytes:8,enrollmentMaxBytes:16,fetchImpl:async()=>new Response('setup data')});
 assert.equal(await (await run(origin+'/auth/v1/factors',{method:'POST'})).text(),'setup data');
 await assert.rejects(run(origin+'/auth/v1/factors'),/unavailable/);
 await assert.rejects(run(origin+'/auth/v1/factors/id/challenge',{method:'POST'}),/unavailable/);
});
