// Actual PostgreSQL integration test, only in the disposable CI Unix socket.
import assert from 'node:assert/strict';
import pg from 'pg';
import { createFixtureAuthQuota } from '../postgres-auth-quota.mjs';
import { createAuthTransport } from '../auth-transport.mjs';

const socket = process.argv[2];
assert.ok(socket && /^\/tmp\/stallight-admin-socket-[A-Za-z0-9]+$/.test(socket), 'Expected isolated fixture socket');
const config = { host: socket, port: 5432, user: 'postgres', database: 'admin_fixture_db', max: 6, connectionTimeoutMillis: 5000, statement_timeout: 10000 };
const poolA = new pg.Pool(config), poolB = new pg.Pool(config);
const queryFor = (pool, role) => async (sql, values) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    if (role === 'fixture_quota_store') await client.query('SET LOCAL ROLE fixture_quota_store');
    else if (role === 'fixture_product_user') await client.query('SET LOCAL ROLE fixture_product_user');
    else if (role === 'fixture_login_store') await client.query('SET LOCAL ROLE fixture_login_store');
    else if (role === 'fixture_session_store') await client.query('SET LOCAL ROLE fixture_session_store');
    else throw Error('Unexpected fixture role');
    const result = await client.query(sql, values);
    await client.query('COMMIT');
    return result;
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
};
const qa = createFixtureAuthQuota(queryFor(poolA, 'fixture_quota_store'));
const qb = createFixtureAuthQuota(queryFor(poolB, 'fixture_quota_store'));
const hash = n => n.toString(16).padStart(64, '0');
const owner = (sql, values = []) => poolA.query(sql, values);
const row = async bucket => (await owner('SELECT * FROM admin_fixture.auth_quota_buckets WHERE bucket=$1', [bucket])).rows[0];
const reset = bucket => owner('UPDATE admin_fixture.auth_quota_buckets SET window_started_at=NULL, used=0 WHERE bucket=$1', [bucket]);
const run = async (kind, count, expected) => {
  const decisions = await Promise.all(Array.from({ length: count }, (_, i) => (i % 2 ? qa : qb)({ kind, key: hash(i + 1) })));
  assert.equal(decisions.filter(x => x === true).length, expected);
  assert.equal(decisions.filter(x => x === false).length, count - expected);
};
try {
  assert.equal((await owner('SELECT count(*)::int AS n FROM admin_fixture.auth_quota_buckets')).rows[0].n, 5);
  assert.equal((await owner("SELECT relrowsecurity FROM pg_class WHERE oid='admin_fixture.auth_quota_buckets'::regclass")).rows[0].relrowsecurity, true);
  assert.deepEqual((await owner("SELECT rolcanlogin, rolbypassrls, rolsuper FROM pg_roles WHERE rolname='fixture_quota_store'")).rows[0], { rolcanlogin: false, rolbypassrls: false, rolsuper: false });
  await run('account', 24, 5);
  assert.equal((await row('password')).used, 5);
  assert.equal(await qb({ kind: 'account', key: hash(999) }), false);
  await run('pending', 32, 15);
  assert.equal((await row('mfa')).used, 15);
  assert.equal(await qa({ kind: 'pending', key: null }), false);
  assert.equal(await qb({ kind: 'pending', key: hash(1000) }), false);
  console.log('PASS two independent pools, 24 password and 32 MFA contenders, shared budgets across rotating identifiers');

  // Boundary/reset is tested by arranging old windows as the fixture owner;
  // the quota consumer cannot supply a clock or modify the configured policy.
  await owner("UPDATE admin_fixture.auth_quota_buckets SET window_started_at=statement_timestamp()-interval '601 seconds' WHERE bucket='password'");
  assert.equal(await qa({ kind: 'account', key: hash(1001) }), true);
  assert.equal((await row('password')).used, 1);
  await owner("UPDATE admin_fixture.auth_quota_buckets SET window_started_at=statement_timestamp()+interval '1 minute' WHERE bucket='password'");
  assert.equal(await qb({ kind: 'account', key: hash(1002) }), false);
  assert.equal((await row('password')).used, 1);
  await reset('password');
  assert.equal(await qa({ kind: 'account', key: hash(1003) }), true);
  assert.equal(await qa({ kind: 'ingress' }), true);
  assert.equal(await qb({ kind: 'logout' }), true);
  assert.equal((await row('ingress')).used, 1);
  assert.equal((await row('logout')).used, 1);
  assert.equal((await row('mfa')).used, 15);
  console.log('PASS database-clock expiry, lazy reset, clock-regression denial and separate buckets');

  for (const role of ['fixture_product_user', 'fixture_login_store', 'fixture_session_store']) {
    await assert.rejects(queryFor(poolA, role)('SELECT * FROM admin_fixture.auth_quota_buckets', []), { code: '42501' });
    await assert.rejects(queryFor(poolA, role)("SELECT admin_fixture.consume_auth_quota('password')", []), { code: '42501' });
  }
  const quotaQuery = queryFor(poolA, 'fixture_quota_store');
  for (const sql of [
    'SELECT * FROM admin_fixture.auth_quota_buckets',
    'UPDATE admin_fixture.auth_quota_buckets SET used=0,window_started_at=NULL',
    "UPDATE admin_fixture.auth_quota_buckets SET max_hits=100 WHERE bucket='password'",
    "UPDATE admin_fixture.auth_quota_buckets SET window_seconds=1 WHERE bucket='password'",
    "DELETE FROM admin_fixture.auth_quota_buckets WHERE bucket='password'",
    "INSERT INTO admin_fixture.auth_quota_buckets VALUES ('extra',60,60,NULL,0)",
    'TRUNCATE admin_fixture.auth_quota_buckets',
    'SELECT * FROM admin_fixture.pending_logins',
    'SELECT * FROM admin_fixture.admin_session_handles',
  ]) await assert.rejects(quotaQuery(sql, []), { code: '42501' });
  await assert.rejects(owner("INSERT INTO admin_fixture.auth_quota_buckets VALUES ('extra',60,60,NULL,0)"), { code: '23514' });
  assert.equal((await owner('SELECT count(*)::int AS n FROM admin_fixture.auth_quota_buckets')).rows[0].n, 5);
  assert.equal((await quotaQuery("SELECT admin_fixture.consume_auth_quota('extra') AS allowed",[])).rows[0].allowed,null);
  assert.equal((await quotaQuery('SELECT admin_fixture.consume_auth_quota(NULL) AS allowed',[])).rows[0].allowed,null);
  console.log('PASS fixed cardinality, RLS and execute-only auth quota caller');

  // Deterministic first-window race: the waiter starts its SQL while the
  // bucket is locked and empty. The holder initializes it only AFTER the
  // waiter is observed blocked. The waiter must use time after the lock,
  // rather than its earlier statement start, and consume the second hit.
  await reset('ingress');
  const holder = await poolA.connect(), waiter = await poolB.connect();
  let pending;
  try {
    await holder.query('BEGIN');
    await holder.query("SELECT bucket FROM admin_fixture.auth_quota_buckets WHERE bucket='ingress' FOR UPDATE");
    await waiter.query('BEGIN');
    await waiter.query('SET LOCAL ROLE fixture_quota_store');
    const pid = (await waiter.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
    const waitingQuota = createFixtureAuthQuota((sql, values) => waiter.query(sql, values));
    pending = waitingQuota({ kind: 'ingress' });
    let observed = false;
    for (let i = 0; i < 100; i++) {
      const result = await owner('SELECT cardinality(pg_blocking_pids($1)) > 0 AS blocked', [pid]);
      if (result.rows[0].blocked) { observed = true; break; }
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    assert.equal(observed, true, 'Expected actual blocked quota statement');
    await holder.query("UPDATE admin_fixture.auth_quota_buckets SET window_started_at=clock_timestamp(), used=1 WHERE bucket='ingress'");
    await holder.query('COMMIT');
    assert.equal(await pending, true, 'An earlier statement must consume after the first window commits');
    await waiter.query('COMMIT');
    assert.equal((await row('ingress')).used, 2);
    console.log('PASS observed lock wait, post-lock clock and first-window initialization');
  } finally {
    await holder.query('ROLLBACK');
    if (pending) await pending;
    await waiter.query('ROLLBACK');
    holder.release(); waiter.release();
  }

  // HTTP transport invokes the actual committed database quota before an
  // injected synthetic provider. No provider network or real credential.
  await reset('ingress'); await reset('password');
  const origin = 'https://admin.example.invalid'; let providerCalls = 0;
  const transport = createAuthTransport({
    origin, takeQuota: qa, now: Date.now,
    flow: {
      begin: async () => { providerCalls++; return { status: 'denied' }; },
      prepare: async () => null, complete: async () => null,
    },
    issueSession: async () => null, endSession: async () => true,
  });
  const req = i => new Request(origin + '/api/admin/v1/auth', {
    method: 'POST',
    headers: { origin, 'x-stallight-admin-request': '1', 'content-type': 'application/json' },
    body: JSON.stringify({ action: 'begin', email: 'fixture'+i+'@example.invalid', password: 'fixture-only' }),
  });
  const responses = await Promise.all(Array.from({ length: 12 }, (_, i) => transport(req(i))));
  assert.equal(providerCalls, 5);
  assert.equal(responses.filter(r => r.status === 403).length, 5);
  assert.equal(responses.filter(r => r.status === 429).length, 7);
  assert.equal((await row('ingress')).used, 12);
  assert.equal((await row('password')).used, 5);
  await owner("DELETE FROM admin_fixture.auth_quota_buckets WHERE bucket='logout'");
  assert.equal(await qa({ kind: 'logout' }), null);
  await owner("INSERT INTO admin_fixture.auth_quota_buckets(bucket,window_seconds,max_hits) VALUES ('logout',60,15)");
  console.log('PASS actual DB transport integration; 5 provider calls, 7 rate-limited; missing row unavailable');
} finally { await Promise.all([poolA.end(), poolB.end()]); }
