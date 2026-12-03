import test from 'node:test';
import assert from 'node:assert/strict';
import {createFixtureCapacityGate} from './fixture-capacity-gate.mjs';
const req=(signal)=>new Request('https://admin.example.invalid/',{signal});
const deferred=()=>{let resolve;const promise=new Promise(r=>{resolve=r;});return {promise,resolve};};
test('fixed local capacity, no queue, releases only settled work',async()=>{
 const hold=deferred();let calls=0;
 const run=createFixtureCapacityGate({maxConcurrent:2,handler:async()=>{calls++;await hold.promise;return new Response('ok');}});
 const a=run(req()),b=run(req());assert.equal((await run(req())).status,429);assert.equal(calls,2);
 hold.resolve();assert.equal((await a).status,200);assert.equal((await b).status,200);
 assert.equal((await run(req())).status,200);assert.equal(calls,3);
});
test('abort does not release running capacity prematurely',async()=>{
 const hold=deferred(),controller=new AbortController();let calls=0;
 const run=createFixtureCapacityGate({maxConcurrent:1,handler:async()=>{calls++;await hold.promise;return new Response('ok');}});
 const active=run(req(controller.signal));controller.abort();assert.equal((await run(req())).status,429);assert.equal(calls,1);
 hold.resolve();assert.equal((await active).status,503);assert.equal((await run(req())).status,200);
});
test('exception releases capacity and hides private error',async()=>{
 let calls=0;const run=createFixtureCapacityGate({maxConcurrent:1,handler:async()=>{if(++calls===1)throw Error('private');return new Response('ok');}});
 const r=await run(req());assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:'unavailable'});assert.equal((await run(req())).status,200);
});
test('separately constructed gates have independent fixed capacities',async()=>{
 const hold=deferred(),a=createFixtureCapacityGate({maxConcurrent:1,handler:async()=>{await hold.promise;return new Response('ok');}});
 const b=createFixtureCapacityGate({maxConcurrent:1,handler:async()=>new Response('ok')});
 const running=a(req());assert.equal((await a(req())).status,429);assert.equal((await b(req())).status,200);hold.resolve();await running;
});
test('preaborted request does not invoke handler',async()=>{
 const controller=new AbortController();controller.abort();let calls=0;
 const run=createFixtureCapacityGate({maxConcurrent:1,handler:async()=>{calls++;return new Response('ok');}});
 assert.equal((await run(req(controller.signal))).status,503);assert.equal(calls,0);
});
test('reject invalid capacity at construction',()=>{
 for(const maxConcurrent of [0,33,1.5,NaN,'1'])assert.throws(()=>createFixtureCapacityGate({maxConcurrent,handler:()=>new Response()}),/unavailable/);
});
