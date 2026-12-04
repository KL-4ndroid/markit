import assert from 'node:assert/strict';
import {randomBytes, randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import pg from 'pg';
import { installProRehearsalCandidate, exerciseProRehearsal } from './permission-mvp-pro-sql-acceptance.mjs';

const candidate = file => readFileSync(new URL(`../../../docs/admin-console/sql/${file}.sql`, import.meta.url), 'utf8');
const ns = 'stallight_admin_private';

export async function installPermissionMvpCandidateSql(owner, address) {
  assert.equal(address.host, '127.0.0.1:57322');
  assert.equal(address.pathname, '/postgres');
  const check = await owner.query("SELECT to_regnamespace('admin_fixture') AS fixture, to_regnamespace('stallight_admin_private') AS observer");
  assert.ok(check.rows[0]?.fixture && check.rows[0]?.observer);
  await owner.query(`CREATE TABLE public.profiles(id uuid PRIMARY KEY);
    ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
    CREATE TABLE public.staff_relationships(owner_id uuid,staff_id uuid,status text);`);
  await owner.query(readFileSync(new URL('../../../supabase/migrations/063_add_subscription_accounts.sql', import.meta.url), 'utf8'));
  await owner.query(candidate('permission-mvp-identity-install-candidate'));
  await owner.query(candidate('permission-mvp-member-read-candidate'));
  await installProRehearsalCandidate(owner);
}

export async function exerciseCandidateIdentitySql(owner, address) {
  await installPermissionMvpCandidateSql(owner,address);
  const connections = [];
  const connect = async (role, suffix = '') => {
    assert.ok(['session','lookup','quota','pro'].includes(role));
    const user = `mvp_candidate_${role}${suffix}`;
    const password = randomBytes(32).toString('hex');
    await owner.query(`CREATE ROLE ${user} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB PASSWORD '${password}';
      GRANT stallight_admin_${role}_api TO ${user} WITH INHERIT TRUE, SET FALSE, ADMIN FALSE;`);
    const client = new pg.Client({host:address.hostname, port:Number(address.port), database:'postgres',
      user,password,connectionTimeoutMillis:2500,statement_timeout:2500});
    connections.push(client);
    await client.connect();
    return client;
  };
  try {
    const sessionDb = await connect('session');
    const lookupDb = await connect('lookup');
    const quotaDb = await connect('quota');
    const writeDb = await connect('pro');
    const concurrentDb = await connect('pro','_parallel');
    const call = (db,name,args) => db.query(`SELECT * FROM ${ns}.${name}(${args.map((_,i) => '$'+(i+1)).join(',')})`,args);
    const value = async (db,name,args) => (await call(db,name,args)).rows[0]?.[name];
    const handle = randomBytes(32).toString('hex');
    const verifiedSubject = randomUUID();
    const providerSession = randomUUID();
    const ownerId = randomUUID();
    const pending = [randomBytes(32).toString('hex'),Date.now()+60_000,'A'.repeat(16),'A','A'.repeat(22)];
    assert.equal(await value(sessionDb,'store_admin_pending',pending),false);
    assert.equal(await value(quotaDb,'capture_admin_quota',['password']),null);
    for(const sql of [`SELECT * FROM ${ns}.admin_sessions`, 'SELECT id FROM auth.users', 'SET ROLE stallight_admin_identity_executor',
      'SELECT plan_code FROM public.subscription_accounts']) {
      await assert.rejects(sessionDb.query(sql),{code:'42501'});
    }
    await assert.rejects(call(lookupDb,'load_admin_session',[handle]),{code:'42501'});
    await assert.rejects(call(quotaDb,'read_exact_admin_member',[handle, verifiedSubject, providerSession, ownerId]),{code:'42501'});
    const principal = randomUUID();
    await owner.query(`INSERT INTO ${ns}.admin_principals VALUES($1,$2,true)`,[principal,verifiedSubject]);
    await owner.query(`INSERT INTO ${ns}.permission_grants VALUES($1,$2,'member.read_minimal')`,[principal,ownerId]);
    await owner.query('INSERT INTO public.profiles VALUES($1)',[ownerId]);
    await owner.query(`UPDATE ${ns}.runtime_gate SET enabled=true WHERE singleton`);

    assert.equal(await value(quotaDb,'capture_admin_quota',['password']),true);
    assert.equal(await value(sessionDb,'store_admin_pending',pending),true);
    assert.equal((await call(sessionDb,'consume_admin_pending',[pending[0]])).rowCount,1);
    assert.equal((await call(sessionDb,'consume_admin_pending',[pending[0]])).rowCount,0);
    const issueTime = Date.now();
    const issue = [randomUUID(),handle,verifiedSubject,providerSession,new Date(issueTime),
      new Date(issueTime+300_000),'candidate','A'.repeat(16),'A','A'.repeat(22)];
    assert.equal(await value(sessionDb,'issue_admin_session',issue),true);
    assert.equal((await call(sessionDb,'load_admin_session',[handle])).rowCount,1);

    assert.equal((await call(lookupDb,'read_exact_admin_member',[handle,verifiedSubject,providerSession,randomUUID()])).rowCount,0);
    assert.equal((await call(lookupDb,'read_exact_admin_member',[handle,verifiedSubject,randomUUID(),ownerId])).rowCount,0);
    const found = await call(lookupDb,'read_exact_admin_member',[handle,verifiedSubject,providerSession,ownerId]);
    assert.equal(found.rows[0]?.found,true);
    assert.equal(found.rows[0]?.plan_code,null);
    await owner.query("INSERT INTO public.subscription_accounts(owner_id,plan_code,plan_source) VALUES($1,'pro','admin')",[ownerId]);
    const paid = await call(lookupDb,'read_exact_admin_member',[handle,verifiedSubject,providerSession,ownerId]);
    assert.equal(paid.rows[0]?.plan_code,'pro');
    assert.equal((await owner.query(`SELECT count(*)::int AS n FROM ${ns}.member_lookup_audit`)).rows[0].n,2);
    const result = await exerciseProRehearsal({owner,writeDb,concurrentDb,call,value,handle,verifiedSubject,providerSession,principal});
    const readback = await owner.query(candidate('permission-mvp-readback-candidate'));
    assert.equal(readback[0].rows[0].enabled,true);
    assert.ok(readback[1].rows.every(row => !row.anon_execute && !row.authenticated_execute && !row.service_execute && (!row.pro_execute || row.security_definer)));
    assert.ok(readback[2].rows.every(row => !row.rolcanlogin && !row.rolsuper && !row.rolbypassrls && !row.auth_usage &&
      !row.session_table_access && !row.grant_table_access && !row.product_plan_access));
    assert.equal(readback[3].rows.length,3);
    assert.ok(readback[3].rows.every(row => ['O','A'].includes(row.tgenabled)));
    assert.equal(readback[4].rows.length,3);
    const {rows:[authority]} = await owner.query("SELECT rolsuper FROM pg_roles WHERE rolname=current_user");
    assert.ok(readback[4].rows.every(row => !row.executor_schema_create && (authority.rolsuper || !row.installer_can_set_executor)));

    await owner.query(candidate('permission-mvp-disable-candidate'));
    assert.equal(await value(writeDb,'confirm_admin_pro',[handle,verifiedSubject,providerSession,result.preview,Date.now()]),null);
    console.log('PASS Pro SQL: scopes, recent MFA, Team/override denial, deletion serialization, expiry, concurrency, receipts, rollback and stop');
    assert.equal((await call(sessionDb,'load_admin_session',[handle])).rowCount,0);
    assert.equal((await call(lookupDb,'read_exact_admin_member',[handle,verifiedSubject,providerSession,ownerId])).rowCount,0);
    assert.deepEqual((await owner.query(`SELECT event FROM ${ns}.admin_session_audit ORDER BY event`)).rows.map(row=>row.event),
      ['issued','revoked']);
    console.log('PASS SQL candidate identity, quota, pending replay, exact member lookup, scoped ACL, audit and emergency stop');
  } finally { await Promise.all(connections.map(connection => connection.end())); }
}
