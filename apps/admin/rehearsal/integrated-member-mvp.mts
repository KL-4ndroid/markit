import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { ServerOptions } from 'node:https';
import pg from 'pg';
import { createAccessEnvelope } from '../contracts/access-envelope.mjs';
import { createAdminAuthRuntime } from '../contracts/admin-auth-runtime.mjs';
import { createFixtureAccessLifecycle } from '../contracts/postgres-access-lifecycle.mjs';
import { createFixtureAuthQuota } from '../contracts/postgres-auth-quota.mjs';
import { createFixtureRbacReader } from '../contracts/postgres-rbac-reader.mjs';
import { createFixturePendingStore } from '../contracts/postgres-session-store.mjs';
import { createFixtureSessionLifecycle } from '../contracts/postgres-session-lifecycle.mjs';
import { startMemberRehearsal } from './member-mvp.mts';

const roles = ['fixture_lifecycle_writer', 'fixture_access_reader', 'fixture_access_cleanup',
  'fixture_login_store', 'fixture_quota_store', 'fixture_rbac_reader'] as const;
type Role = typeof roles[number];
const accounts = ['00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000102'];
const fixtureSql = ['fixture-schema', 'session-storage-fixture', 'auth-quota-fixture',
  'admin-rbac-fixture', 'admin-lifecycle-fixture', 'admin-access-envelope-fixture'];

type Options = {
  port: number;
  tls: ServerOptions;
  fixtureDatabase: string;
  fixtureMarker: string;
  subject: string;
  identity: Parameters<typeof createAdminAuthRuntime>[0]['identity'];
  mfa: Parameters<typeof createAdminAuthRuntime>[0]['mfa'];
};

/** Local-only composition. The caller owns and removes both disposable databases. */
export async function startIntegratedMemberRehearsal(options: Options) {
  const address = new URL(options.fixtureDatabase);
  assert.equal(address.origin, 'null');
  assert.equal(address.host, '127.0.0.1:57322');
  assert.equal(address.pathname, '/postgres');
  assert.equal(address.search, '');
  assert.equal(address.username, 'postgres');
  assert.match(options.fixtureMarker, /^[a-f0-9]{64}$/);
  const owner = new pg.Client({connectionString:address.href, connectionTimeoutMillis:2500});
  const pools = new Map<Role, pg.Pool>();
  const shutdown = () => Promise.all([...pools.values()].map(pool => pool.end()));
  try {
    await owner.connect();
    const marker = await owner.query('SELECT nonce FROM public.admin_rehearsal_marker WHERE nonce=$1', [options.fixtureMarker]);
    assert.equal(marker.rowCount, 1);
    assert.equal(marker.rows[0].nonce, options.fixtureMarker);
    for (const filename of fixtureSql) {
      await owner.query(readFileSync(new URL(`../contracts/sql/${filename}.sql`, import.meta.url), 'utf8'));
    }
    const principal = randomUUID();
    const assignment = randomUUID();
    await owner.query("INSERT INTO admin_fixture.principals(id,state) VALUES($1,'active')", [principal]);
    await owner.query('INSERT INTO admin_fixture.admin_identity_links(principal_id,provider_user_id) VALUES($1,$2)', [principal, options.subject]);
    await owner.query("INSERT INTO admin_fixture.admin_role_assignments(id,principal_id,role_name) VALUES($1,$2,'ops')", [assignment, principal]);
    for (const account of accounts) {
      await owner.query("INSERT INTO admin_fixture.admin_scope_grants(id,assignment_id,role_name,capability,scope_kind,scope_id) VALUES($1,$2,'ops','member.read_minimal','account',$3)",
        [randomUUID(), assignment, account]);
    }
    for (const role of roles) {
      const user = `${role}_local`;
      const password = randomBytes(32).toString('hex');
      await owner.query(`CREATE ROLE ${user} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB PASSWORD '${password}';
        GRANT ${role} TO ${user} WITH INHERIT TRUE, SET FALSE, ADMIN FALSE;`);
      pools.set(role, new pg.Pool({host:address.hostname, port:Number(address.port), database:'postgres',
        user, password, max:2, connectionTimeoutMillis:2500, statement_timeout:2500, query_timeout:3000}));
    }

    const query = (role: Role) => (sql: string, params: unknown[] = []) => pools.get(role)!.query(sql, params);
    const writer = pools.get('fixture_lifecycle_writer')!;
    const transaction = async <T,>(work: (execute: ReturnType<typeof query>) => Promise<T>) => {
      const client = await writer.connect();
      try {
        await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        const result = await work((sql, params) => client.query(sql, params));
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally { client.release(); }
    };

    const now = Date.now;
    const verifyAccess = options.identity.verifyMfaSession;
    const access = createFixtureAccessLifecycle({transaction, readQuery:query('fixture_access_reader'),
      cleanupQuery:query('fixture_access_cleanup'),
      envelope:createAccessEnvelope({activeKeyId:'rehearsal', keys:new Map([['rehearsal',randomBytes(32)]]), now}),
      verifyAccess, now});
    const lifecycle = createFixtureSessionLifecycle({query:(sql: string, params: unknown[]) => transaction(execute => execute(sql,params)), verifyIdentity:verifyAccess, now});
    const loadGrants = createFixtureRbacReader({query:query('fixture_rbac_reader'),now});
    const quota = createFixtureAuthQuota(query('fixture_quota_store'));
    const origin = `https://127.0.0.1:${options.port}`;
    const auth = createAdminAuthRuntime({origin, identity:options.identity, mfa:options.mfa,
      pendingStore:createFixturePendingStore(query('fixture_login_store')), pendingKey:randomBytes(32),
      takeQuota:quota, issueSession:access.issueSession, endSession:lifecycle.endSession, now, reserveLogout:undefined});
    const app = await startMemberRehearsal(options.port, {tls:options.tls, auth, authenticate:async handle => {
      const identity = await access.verifyCurrent(handle);
      const snapshot = identity && await loadGrants({sessionHandle:handle,identity});
      return snapshot ? {identity,snapshot} : null;
    }});
    return {...app, close:async () => {try {await app.close();} finally {await shutdown();}}};
  } catch (error) {
    await shutdown();
    throw error;
  } finally { await owner.end(); }
}
