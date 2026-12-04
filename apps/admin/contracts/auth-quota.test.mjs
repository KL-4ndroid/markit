import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { createFixtureAuthQuota } from './postgres-auth-quota.mjs';
import { createAuthTransport } from './auth-transport.mjs';

const hash = n => n.toString(16).padStart(64, '0');
const result = allowed => ({ rowCount: 1, rows: [{ allowed }] });
const ORIGIN = 'https://admin.example.invalid';
const handle = 'a'.repeat(43);

function request(input, headers = {}) {
  return new Request(ORIGIN + '/api/admin/v1/auth', {
    method: 'POST',
    headers: { origin: ORIGIN, 'x-stallight-admin-request': '1', 'content-type': 'application/json', ...headers },
    body: JSON.stringify(input),
  });
}
const begin = { action: 'begin', email: 'fixture@example.invalid', password: 'fixture-only' };
const complete = { action: 'complete', code: '012345' };
function transport(takeQuota) {
  const calls = [];
  const handler = createAuthTransport({
    origin: ORIGIN, takeQuota,
    flow: {
      begin: async () => { calls.push('begin'); return { status: 'mfa_required', handle }; },
      prepare: async () => { calls.push('prepare'); return null; },
      complete: async () => { calls.push('complete'); return null; },
    },
    issueSession: async () => { calls.push('issue'); return null; },
    endSession: async () => { calls.push('end'); return true; },
    now: () => 1800000000000,
  });
  return { handler, calls };
}

test('requires an explicit role-bound query port', () => {
  assert.throws(() => createFixtureAuthQuota(undefined), /unavailable/);
});
test('fixed buckets; all account and pending identifiers are discarded before SQL', async () => {
  const calls = [];
  const take = createFixtureAuthQuota(async (sql, args) => { calls.push({ sql, args }); return result(true); });
  const unreadableRequest = new Proxy({}, { get() { throw new Error('request data must not be accessed'); } });
  for (const [scope, expected] of [
    [{ kind: 'ingress' }, 'ingress'],
    [{ kind: 'account', key: hash(1) }, 'password'],
    [{ kind: 'account', key: hash(2) }, 'password'],
    [{ kind: 'pending', key: hash(1) }, 'mfa'],
    [{ kind: 'pending', key: hash(3) }, 'mfa'],
    [{ kind: 'pending', key: null }, 'mfa'],
    [{ kind: 'logout' }, 'logout'],
    [{ kind: 'logout_reserve' }, 'logout_reserve'],
  ]) {
    assert.equal(await take({ ...scope, request: unreadableRequest }), true);
    assert.deepEqual(calls.at(-1).args, [expected]);
  }
  assert.equal(new Set(calls.map(x => x.sql)).size, 1);
  assert.equal(new Set(calls.map(x => x.args[0])).size, 5);
  assert.doesNotMatch(JSON.stringify(calls), new RegExp(hash(1)));
});
for (const [label, scope] of [
  ['missing scope', null], ['unknown scope', { kind: 'other' }],
  ['prototype key', { kind: 'constructor' }], ['invalid account key', { kind: 'account', key: 'fixture@example.invalid' }],
  ['missing account key', { kind: 'account' }], ['invalid pending key', { kind: 'pending', key: 'invalid' }],
  ['missing pending key', { kind: 'pending' }], ['ingress with caller key', { kind: 'ingress', key: hash(1) }],
  ['logout with caller key', { kind: 'logout', key: hash(1) }],
]) test('unavailable for ' + label + ' without query', async () => {
  let called = false;
  const take = createFixtureAuthQuota(async () => { called = true; return result(true); });
  assert.equal(await take(scope), null); assert.equal(called, false);
});
for (const [label, value, expected] of [
  ['consumed', result(true), true], ['exhausted', result(false), false],
  ['missing bucket', result(null), null], ['driver missing row', { rowCount: 0, rows: [] }, null],
  ['driver inconsistent rows', { rowCount: 1, rows: [] }, null], ['ambiguous rows', { rowCount: 1, rows: [{ allowed: true }, { allowed: false }] }, null],
  ['string boolean', result('true'), null], ['no result', undefined, null],
]) test('strict result projection: ' + label, async () => {
  const take = createFixtureAuthQuota(async () => value);
  assert.equal(await take({ kind: 'ingress' }), expected);
});
test('database exception is unavailable, no permissive fallback', async () => {
  const take = createFixtureAuthQuota(async () => { throw Error('fixture db unavailable'); });
  assert.equal(await take({ kind: 'ingress' }), null);
});
test('transport invokes both buckets before provider; no body data reaches query', async () => {
  const args = [];
  const take = createFixtureAuthQuota(async (_sql, values) => { args.push(values); return result(true); });
  const h = transport(take);
  assert.equal((await h.handler(request(begin))).status, 200);
  assert.deepEqual(args, [['ingress'], ['password']]);
  assert.deepEqual(h.calls, ['begin']);
});
test('transport denies exhausted password or shared MFA budget before provider', async () => {
  const take = createFixtureAuthQuota(async (_sql, [bucket]) => result(bucket === 'ingress'));
  const h = transport(take);
  assert.equal((await h.handler(request(begin))).status, 429);
  assert.equal((await h.handler(request(complete, { cookie: '__Host-stallight-admin-pending=' + handle }))).status, 429);
  assert.deepEqual(h.calls, []);
});
test('transport refuses unavailable or malformed store result before provider', async () => {
  for (const query of [async () => result(null), async () => result('yes'), async () => { throw Error('db'); }]) {
    const h = transport(createFixtureAuthQuota(query));
    const r = await h.handler(request(begin));
    assert.equal(r.status, 503); assert.deepEqual(await r.json(), { error: 'unavailable' });
    assert.equal(r.headers.get('set-cookie'), null); assert.deepEqual(h.calls, []);
  }
});
test('logout scope is distinct; ingress exhaustion still rejects logout', async () => {
  const args = [];
  const h = transport(createFixtureAuthQuota(async (_sql, values) => { args.push(values); return result(true); }));
  assert.equal((await h.handler(request({ action: 'logout' }))).status, 200);
  assert.deepEqual(args, [['ingress'], ['logout']]); assert.deepEqual(h.calls, ['end']);
  const denied = transport(createFixtureAuthQuota(async () => result(false)));
  assert.equal((await denied.handler(request({ action: 'logout' }))).status, 429); assert.deepEqual(denied.calls, []);
});

test('quota adapter calls only the fixed operation, whose SQL locks before observing time', async () => {
  let statement;
  const take = createFixtureAuthQuota(async sql => { statement = sql; return result(true); });
  assert.equal(await take({ kind: 'ingress' }), true);
  assert.equal(statement,'SELECT admin_fixture.consume_auth_quota($1::text) AS allowed');
  statement=readFileSync(new URL('./sql/auth-quota-fixture.sql',import.meta.url),'utf8');
  assert.match(statement, /WITH locked AS MATERIALIZED \([\s\S]*?FOR UPDATE\s*\), timed AS MATERIALIZED \([\s\S]*?clock_timestamp\(\) AS observed_at FROM locked/);
  assert.equal((statement.match(/clock_timestamp\(\)/g) ?? []).length, 1);
  assert.doesNotMatch(statement, /statement_timestamp\(\)/);
  assert.match(statement, /timed\.observed_at >= timed\.window_started_at/);
  assert.match(statement, /timed\.used < timed\.max_hits/);
});
