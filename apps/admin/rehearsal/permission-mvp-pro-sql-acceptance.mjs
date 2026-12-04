import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

const ns = 'stallight_admin_private';
const loadSql = relative => readFileSync(new URL(relative, import.meta.url), 'utf8');

export async function installProRehearsalCandidate(owner) {
  await owner.query('CREATE TABLE public.markets(owner_id uuid); CREATE SCHEMA IF NOT EXISTS extensions; ALTER EXTENSION pgcrypto SET SCHEMA extensions; CREATE FUNCTION public.delete_current_user_app_data() RETURNS void LANGUAGE plpgsql AS $noop$ BEGIN RETURN; END $noop$;');
  await owner.query(loadSql('../../../supabase/migrations/071_add_account_deletion_request_foundation.sql'));
  await owner.query(`CREATE TABLE public.subscription_write_guard_owners(
    owner_id uuid PRIMARY KEY, enabled boolean NOT NULL DEFAULT true, allow_test_switch boolean NOT NULL DEFAULT false,
    test_plan_code text, test_expires_at timestamptz);
    ALTER TABLE public.subscription_write_guard_owners ENABLE ROW LEVEL SECURITY;
    CREATE FUNCTION public.suspend_owner_staff_for_plan(uuid) RETURNS integer LANGUAGE sql AS 'SELECT 0';
    CREATE FUNCTION public.restore_staff_relationship(uuid) RETURNS boolean LANGUAGE plpgsql AS $stub$
    DECLARE v_owner_id uuid := $1;
    BEGIN
      IF NOT public.has_authoritative_team_entitlement(v_owner_id) THEN RETURN false; END IF;
      RETURN true;
    END
    $stub$;`);
  const writeGuards = loadSql('../../../supabase/migrations/082_add_subscription_write_guards.sql');
  const start = writeGuards.indexOf('CREATE OR REPLACE FUNCTION public.subscription_effective_plan');
  const end = writeGuards.indexOf('CREATE OR REPLACE FUNCTION public.subscription_require_tier');
  assert.ok(start >= 0 && end > start);
  await owner.query(writeGuards.slice(start,end));
  await owner.query(loadSql('../../../supabase/migrations/088_guard_staff_plan_reactivation.sql'));
  await owner.query(loadSql('../../../docs/admin-console/sql/permission-mvp-pro-write-candidate.sql'));
}

export async function exerciseProRehearsal({owner,writeDb,concurrentDb,call,value,handle,verifiedSubject,providerSession,principal}) {
  const account = randomUUID();
  const auth = [handle,verifiedSubject,providerSession];
  const confirm = (id, db=writeDb, mfa=Date.now()) => value(db,'confirm_admin_pro',[...auth,id,mfa]);
  const preview = (action, {target=account,mfa=Date.now(),days=4}={}) =>
    call(writeDb,'preview_admin_pro',[...auth,target,action,mfa,action==='grant' ? new Date(Date.now()+days*86400000) : null,'support_resolution']);
  const addGrant = capability => owner.query(`INSERT INTO ${ns}.permission_grants VALUES($1,$2,$3)`,[principal,account,capability]);
  await owner.query('INSERT INTO public.profiles VALUES($1)',[account]);
  await assert.rejects(writeDb.query('SELECT * FROM public.subscription_accounts'),{code:'42501'});
  await assert.rejects(writeDb.query(`SELECT * FROM ${ns}.pro_previews`),{code:'42501'});
  await assert.rejects(call(writeDb,'authorize_pro_write',[...auth,account,'grant',Date.now()]),{code:'42501'});
  assert.equal((await preview('grant')).rowCount,0);
  for (const capability of ['member.read_minimal','member.entitlement.grant','member.entitlement.revoke']) await addGrant(capability);
  assert.equal((await preview('grant',{mfa:Date.now()-300_001})).rowCount,0);
  assert.equal((await preview('grant',{mfa:Date.now()+60_000})).rowCount,0);
  assert.equal((await preview('grant',{days:31})).rowCount,0);
  assert.equal((await preview('grant',{target:randomUUID()})).rowCount,0);
  const prepare = async action => {
    const result = await preview(action);
    assert.equal(result.rowCount,1);
    return result.rows[0].preview_id;
  };

  await owner.query("INSERT INTO public.subscription_accounts(owner_id,plan_code,plan_source) VALUES($1,'team','admin')",[account]);
  assert.equal((await preview('grant')).rowCount,0);
  assert.equal((await preview('revoke')).rowCount,0);
  await owner.query('DELETE FROM public.subscription_accounts WHERE owner_id=$1',[account]);
  await owner.query("INSERT INTO public.subscription_write_guard_owners VALUES($1,true,true,'team',clock_timestamp()+interval '1 hour')",[account]);
  assert.equal((await preview('grant')).rowCount,0);
  await owner.query("UPDATE public.subscription_write_guard_owners SET test_plan_code='free' WHERE owner_id=$1",[account]);
  assert.equal((await preview('grant')).rowCount,0);
  await owner.query('DELETE FROM public.subscription_write_guard_owners WHERE owner_id=$1',[account]);

  const deletionPreview = await prepare('grant');
  await owner.query('BEGIN');
  try {
    const result = await owner.query("SELECT * FROM public.bff_create_account_deletion_request($1,$2,$3,'2026-08-17','clean')",
      [account,randomBytes(32).toString('hex'),randomBytes(32).toString('hex')]);
    assert.equal(result.rowCount,1);
    assert.equal(await confirm(deletionPreview),null);
    await owner.query('COMMIT');
  } catch (error) { await owner.query('ROLLBACK'); throw error; }
  assert.equal(await confirm(deletionPreview),null);
  await owner.query("UPDATE public.account_deletion_requests SET status='cancelled',cancelled_at=clock_timestamp() WHERE active_actor_id=$1",[account]);

  const expired = await prepare('grant');
  await owner.query(`UPDATE ${ns}.pro_previews SET valid_until=clock_timestamp()-interval '1 second' WHERE id=$1`,[expired]);
  assert.equal(await confirm(expired),null);
  const rollback = await prepare('grant');
  await owner.query(`ALTER TABLE ${ns}.pro_receipts ADD CONSTRAINT force_test_rollback CHECK (false) NOT VALID`);
  await assert.rejects(confirm(rollback),{code:'23514'});
  assert.equal((await owner.query('SELECT 1 FROM public.subscription_accounts WHERE owner_id=$1',[account])).rowCount,0);
  await owner.query(`ALTER TABLE ${ns}.pro_receipts DROP CONSTRAINT force_test_rollback`);

  const a = await prepare('grant');
  const b = await prepare('grant');
  const results = await Promise.all([confirm(a),confirm(b,concurrentDb)]);
  assert.equal(results.filter(Boolean).length,1);
  const winningIndex = results[0] ? 0 : 1;
  assert.equal(await confirm([a,b][winningIndex]),results[winningIndex]);
  assert.equal(await confirm([a,b][1-winningIndex]),null);
  assert.equal(await confirm([a,b][winningIndex],writeDb,Date.now()-301_000),null);
  const grantRow = await owner.query('SELECT plan_code,plan_source,entitlement_ends_at FROM public.subscription_accounts WHERE owner_id=$1',[account]);
  assert.equal(grantRow.rows[0]?.plan_code,'pro');
  assert.equal(grantRow.rows[0]?.plan_source,'admin');
  assert.ok(grantRow.rows[0].entitlement_ends_at > new Date());

  assert.equal((await preview('grant')).rowCount,0);
  const revoke = await prepare('revoke');
  await owner.query(`DELETE FROM ${ns}.permission_grants WHERE principal_id=$1 AND owner_id=$2 AND capability='member.entitlement.revoke'`,[principal,account]);
  assert.equal(await confirm(revoke),null);
  await addGrant('member.entitlement.revoke');
  assert.ok(await confirm(revoke));
  const ledger = await owner.query(`SELECT r.before_plan,r.after_plan FROM ${ns}.pro_receipts r
    JOIN ${ns}.pro_previews p ON p.id=r.preview_id WHERE p.owner_id=$1 ORDER BY r.committed_at`,[account]);
  assert.deepEqual(ledger.rows,[{before_plan:'free',after_plan:'pro'},{before_plan:'pro',after_plan:'free'}]);
  return {preview:revoke, account};
}
