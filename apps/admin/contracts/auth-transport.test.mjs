import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthTransport } from './auth-transport.mjs';

const ORIGIN = 'https://admin.example.invalid';
const URL = ORIGIN + '/api/admin/v1/auth';
const NOW = 1800000000000;
const P = 'a'.repeat(43), NEXT = 'b'.repeat(43), S = 'c'.repeat(43);
const pending = '__Host-stallight-admin-pending=' + P;
const session = '__Host-stallight-admin-session=' + S;
const proof = { status: 'verified_internal', identity: { assurance: 'aal2', verifiedTotp: true }, providerSession: { accessToken: 'fixture-internal-proof' } };
const begin = { action: 'begin', email: 'fixture@example.invalid', password: 'fixture-only' };
const prepare = { action: 'prepare', confirmEnrollment: false };
const complete = { action: 'complete', code: '012345' };
const logout = { action: 'logout' };
function request(input = begin, { headers = {}, url = URL, method = 'POST', raw } = {}) {
  return new Request(url, { method, headers: { origin: ORIGIN, 'x-stallight-admin-request': '1', 'content-type': 'application/json', ...headers }, ...(method === 'GET' ? {} : { body: raw ?? JSON.stringify(input) }) });
}
function fixture(overrides = {}) {
  const calls = [];
  const flow = {
    begin: async input => { calls.push(['begin', input]); return { status: 'mfa_required', handle: P, ignored: 'fixture-private' }; },
    prepare: async (handle, confirm) => { calls.push(['prepare', handle, confirm]); return confirm ? { status: 'challenge_required', handle: NEXT, enrollmentSecret: 'ABCDEFGHIJKLMNOP' } : { status: 'challenge_required', handle: NEXT }; },
    complete: async (handle, code) => { calls.push(['complete', handle, code]); return proof; },
  };
  const ports = { origin: ORIGIN, flow, takeQuota: async ({ kind, key }) => { calls.push(['quota', kind, key]); return true; }, issueSession: async p => { calls.push(['issue', p]); return { handle: S, expiresAtMs: NOW + 600000 }; }, endSession: async input => { calls.push(['end', input]); return true; }, now: () => NOW };
  return { calls, ports, handle: createAuthTransport({ ...ports, ...overrides }) };
}
const names = calls => calls.map(x => x[0]);
const assertSecure = value => { assert.match(value, /; Path=\/; Secure; HttpOnly; SameSite=Strict; Max-Age=\d+$/); assert.doesNotMatch(value, /Domain=/i); };
test('disabled deployed configuration rejects before parsing any body', async () => {
  const handler = createAuthTransport({ origin: '', flow: undefined, takeQuota: undefined, issueSession: undefined, endSession: undefined, now: undefined });
  const r = await handler(request(begin, { raw: 'not json' }));
  assert.equal(r.status, 503); assert.deepEqual(await r.json(), { error: 'unavailable' });
  assert.equal(r.headers.get('set-cookie'), null); assert.equal(r.headers.get('cache-control'), 'no-store');
});
test('password verification exposes status only; pending cookie host-only', async () => {
  const h = fixture(); const r = await h.handle(request());
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { status: 'mfa_required' });
  assertSecure(r.headers.get('set-cookie')); assert.ok(r.headers.get('set-cookie').startsWith(pending + ';'));
  assert.equal(r.headers.get('cache-control'), 'no-store'); assert.equal(r.headers.get('access-control-allow-origin'), null);
  assert.deepEqual(names(h.calls), ['quota', 'quota', 'begin']);
  assert.equal(h.calls[1][1], 'account'); assert.match(h.calls[1][2], /^[0-9a-f]{64}$/); assert.notEqual(h.calls[1][2], begin.email);
});
test('MFA prepare rotates handle without exposing it in JSON', async () => {
  const h = fixture(); const r = await h.handle(request(prepare, { headers: { cookie: pending } }));
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { status: 'challenge_required' });
  assertSecure(r.headers.get('set-cookie')); assert.match(r.headers.get('set-cookie'), new RegExp(NEXT));
  assert.equal(h.calls[1][1], 'pending'); assert.match(h.calls[1][2], /^[0-9a-f]{64}$/);
});
test('first-use setup secret is disclosed only following explicit confirmation', async () => {
  const h = fixture(); const r = await h.handle(request({ ...prepare, confirmEnrollment: true }, { headers: { cookie: pending } }));
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { status: 'challenge_required', enrollmentSecret: 'ABCDEFGHIJKLMNOP' });
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const unsafe = createAuthTransport({ ...h.ports, flow: { ...h.ports.flow, prepare: async () => ({ status: 'challenge_required', handle: NEXT, enrollmentSecret: 'ABCDEFGHIJKLMNOP' }) } });
  const denied = await unsafe(request(prepare, { headers: { cookie: pending } }));
  assert.equal(denied.status, 503); assert.deepEqual(await denied.json(), { error: 'unavailable' });
});
test('verified internal proof requires session issue; no proof in browser response', async () => {
  const h = fixture(); const r = await h.handle(request(complete, { headers: { cookie: pending } }));
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { status: 'signed_in' });
  const cookies = r.headers.getSetCookie(); assert.equal(cookies.length, 2);
  assert.match(cookies[0], /Max-Age=0$/); assert.ok(cookies[1].startsWith(session + ';')); assertSecure(cookies[1]);
  assert.match(cookies[1], /Max-Age=600$/); assert.deepEqual(names(h.calls), ['quota', 'quota', 'complete', 'issue']);
  assert.equal(h.calls.at(-1)[1], proof);
});
test('logout only clears cookies after durable revocation succeeds', async () => {
  const h = fixture(); const r = await h.handle(request(logout, { headers: { cookie: session + '; ' + pending } }));
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { status: 'signed_out' });
  assert.equal(r.headers.getSetCookie().length, 2); for (const c of r.headers.getSetCookie()) assert.match(c, /Max-Age=0$/);
  assert.deepEqual(h.calls.at(-1), ['end', { sessionHandle: S, pendingHandle: P }]);
  const denied = await fixture({ endSession: async () => false }).handle(request(logout, { headers: { cookie: session } }));
  assert.equal(denied.status, 503); assert.equal(denied.headers.get('set-cookie'), null);
});
for (const [label, options, status] of [
  ['cross origin', { headers: { origin: 'https://other.example.invalid' } }, 403],
  ['null origin', { headers: { origin: 'null' } }, 403],
  ['missing origin', { headers: { origin: '' } }, 403],
  ['missing custom header', { headers: { 'x-stallight-admin-request': '' } }, 403],
  ['cross site', { headers: { 'sec-fetch-site': 'cross-site' } }, 403],
  ['same site', { headers: { 'sec-fetch-site': 'same-site' } }, 403],
  ['form', { headers: { 'content-type': 'application/x-www-form-urlencoded' } }, 415],
  ['other host', { url: 'https://other.example.invalid/api/admin/v1/auth' }, 404],
  ['query', { url: URL + '?fixture=1' }, 404],
  ['GET', { method: 'GET' }, 405],
  ['duplicate pending cookie', { headers: { cookie: pending + '; ' + pending } }, 403],
  ['invalid session cookie', { headers: { cookie: '__Host-stallight-admin-session=invalid' } }, 403],
]) test('transport rejects ' + label, async () => { const h = fixture(); assert.equal((await h.handle(request(begin, options))).status, status); assert.deepEqual(h.calls, []); });
for (const [label, input, options] of [
  ['extra role', { ...begin, role: 'fixture' }, {}],
  ['extra token', { ...complete, token: 'fixture' }, {}],
  ['invalid code', { ...complete, code: '123' }, {}],
  ['invalid email', { ...begin, email: 'invalid' }, {}],
  ['oversized password', { ...begin, password: 'x'.repeat(1025) }, {}],
  ['invalid confirmation', { ...prepare, confirmEnrollment: 'true' }, {}],
  ['malformed JSON', begin, { raw: '{' }],
  ['array body', [], {}],
  ['oversized stream', begin, { raw: 'x'.repeat(4097) }],
  ['oversized content length', begin, { headers: { 'content-length': '4097' } }],
]) test('body rejects ' + label, async () => { const h = fixture(); assert.equal((await h.handle(request(input, options))).status, 400); assert.deepEqual(names(h.calls), ['quota']); });
test('rate limiting at ingress and account scope prevents provider access', async () => {
  const h = fixture({ takeQuota: async ({ kind }) => kind !== 'ingress' });
  assert.equal((await h.handle(request())).status, 429); assert.deepEqual(h.calls, []);
  const p = fixture({ takeQuota: async ({ kind }) => kind === 'ingress' });
  assert.equal((await p.handle(request())).status, 429); assert.deepEqual(p.calls, []);
});
test('missing or failed quota is unavailable, not permissive', async () => {
  for (const takeQuota of [undefined, async () => null, async () => { throw Error('fixture'); }]) {
    const h = fixture({ takeQuota }); assert.equal((await h.handle(request())).status, 503); assert.deepEqual(h.calls, []);
  }
});
test('session must be signed out before restarting; old pending state discarded', async () => {
  const h = fixture(); assert.equal((await h.handle(request(begin, { headers: { cookie: session } }))).status, 409);
  assert.equal((await h.handle(request(begin, { headers: { cookie: pending } }))).status, 200);
  assert.deepEqual(names(h.calls), ['quota', 'quota', 'quota', 'quota', 'end', 'begin']);
});
test('absent pending cookie cannot complete MFA', async () => {
  const h = fixture(); assert.equal((await h.handle(request(complete))).status, 403); assert.deepEqual(names(h.calls), ['quota', 'quota']);
});
test('invalid or reused pending handles are rejected', async () => {
  const h = fixture(); const handler = createAuthTransport({ ...h.ports, flow: { ...h.ports.flow, prepare: async () => ({ status: 'challenge_required', handle: P }) } });
  assert.equal((await handler(request(prepare, { headers: { cookie: pending } }))).status, 403);
});
test('unverified proof cannot invoke session issue', async () => {
  const h = fixture(); const handler = createAuthTransport({ ...h.ports, flow: { ...h.ports.flow, complete: async () => ({ ...proof, identity: { assurance: 'aal1', verifiedTotp: false } }) } });
  const r = await handler(request(complete, { headers: { cookie: pending } })); assert.equal(r.status, 403); assert.doesNotMatch(r.headers.get('set-cookie'), /admin-session/); assert.ok(!names(h.calls).includes('issue'));
});
for (const [label, issued] of [['denied', null], ['expired', { handle: S, expiresAtMs: NOW }], ['too long', { handle: S, expiresAtMs: NOW + 28801000 }], ['reused handle', { handle: P, expiresAtMs: NOW + 600000 }], ['invalid handle', { handle: 'invalid', expiresAtMs: NOW + 600000 }]]) test('session issue rejects ' + label, async () => {
  const h = fixture({ issueSession: async () => issued }); const r = await h.handle(request(complete, { headers: { cookie: pending } }));
  assert.equal(r.status, 403); assert.doesNotMatch(r.headers.get('set-cookie'), /admin-session/);
});
test('internal errors never disclose provider details', async () => {
  const h = fixture(); const handler = createAuthTransport({ ...h.ports, flow: { ...h.ports.flow, begin: async () => { throw Error('fixture private provider detail'); } } });
  const r = await handler(request()); assert.equal(r.status, 503); assert.deepEqual(await r.json(), { error: 'unavailable' }); assert.equal(r.headers.get('cache-control'), 'no-store');
});

function streamRequest(stream,{signal,cookie}={}){
  return new Request(URL,{method:'POST',duplex:'half',
    headers:{origin:ORIGIN,'x-stallight-admin-request':'1','content-type':'application/json',...(cookie?{cookie}:{})},
    body:stream,signal});
}
test('body deadline cancels stalled stream without waiting for cancellation', {timeout:1000}, async()=>{
  let cancelled=0;
  const stream=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode('{'));},cancel(){cancelled++;return new Promise(()=>{});}});
  const h=fixture({bodyTimeoutMs:25});const r=await h.handle(streamRequest(stream));
  assert.equal(r.status,400);assert.equal(cancelled,1);assert.deepEqual(names(h.calls),['quota']);assert.equal(r.headers.get('set-cookie'),null);
});
test('complete valid JSON arriving before deadline works',async()=>{
  const stream=new ReadableStream({start(c){c.enqueue(new TextEncoder().encode(JSON.stringify(begin)));c.close();}});
  const h=fixture({bodyTimeoutMs:1000});assert.equal((await h.handle(streamRequest(stream))).status,200);
  assert.deepEqual(names(h.calls),['quota','quota','begin']);
});
test('stalled reserved logout never reaches admission or revoke',{timeout:1000},async()=>{
  let cancelled=0,admitted=0;
  const stream=new ReadableStream({cancel(){cancelled++;}});
  const h=fixture({bodyTimeoutMs:25,takeQuota:async()=>false,reserveLogout:async()=>{admitted++;return true;}});
  const r=await h.handle(streamRequest(stream,{cookie:session}));assert.equal(r.status,429);
  assert.equal(cancelled,1);assert.equal(admitted,0);assert.deepEqual(h.calls,[]);
});
test('request abort during body read cancels and never reaches provider',{timeout:1000},async()=>{
  const controller=new AbortController();let cancelled=0;
  const stream=new ReadableStream({pull(){controller.abort();},cancel(){cancelled++;}});
  const h=fixture({bodyTimeoutMs:500});const r=await h.handle(streamRequest(stream,{signal:controller.signal}));
  assert.equal(r.status,503);assert.ok(!names(h.calls).includes('begin'));assert.equal(r.headers.get('set-cookie'),null);
  // The stream may abort before the handler acquires its reader.
  assert.ok(cancelled<=1);
});
test('oversized cookie is rejected before quota',async()=>{
 const h=fixture();assert.equal((await h.handle(request(begin,{headers:{cookie:'x='+ 'x'.repeat(8192)}}))).status,403);
 assert.deepEqual(h.calls,[]);
});
test('invalid timeout configuration remains unavailable',async()=>{
 for(const value of [0,5001,NaN,'25']){const h=fixture({bodyTimeoutMs:value});assert.equal((await h.handle(request())).status,503);assert.deepEqual(h.calls,[]);}
});
test('abort after successful MFA never starts session issue',async()=>{
 const controller=new AbortController(),h=fixture();
 const handler=createAuthTransport({...h.ports,flow:{...h.ports.flow,complete:async()=>{controller.abort();return proof;}}});
 const req=new Request(URL,{method:'POST',signal:controller.signal,
 headers:{origin:ORIGIN,'x-stallight-admin-request':'1','content-type':'application/json',cookie:pending},body:JSON.stringify(complete)});
 const r=await handler(req);assert.equal(r.status,503);assert.ok(!names(h.calls).includes('issue'));assert.equal(r.headers.get('set-cookie'),null);
});

test('retryable MFA failure returns rotated pending cookie and no admin session',async()=>{
 const h=fixture();
 const handler=createAuthTransport({...h.ports,flow:{...h.ports.flow,complete:async()=>({status:'challenge_required',handle:NEXT})}});
 const r=await handler(request(complete,{headers:{cookie:pending}}));
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{status:'challenge_required'});
 assert.match(r.headers.get('set-cookie'),new RegExp(NEXT));assert.doesNotMatch(r.headers.get('set-cookie'),/admin-session/);
 assert.ok(!names(h.calls).includes('issue'));
});
test('MFA retry cannot reuse the consumed pending handle',async()=>{
 const h=fixture();
 const handler=createAuthTransport({...h.ports,flow:{...h.ports.flow,complete:async()=>({status:'challenge_required',handle:P})}});
 const r=await handler(request(complete,{headers:{cookie:pending}}));
 assert.equal(r.status,403);assert.ok(!names(h.calls).includes('issue'));
});
