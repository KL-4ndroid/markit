// Only invoked by the existing disposable network-none PostgreSQL fixture runner.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { buildDbr098Fixture, DBR098_SOURCE } from './dbr-098-fixture-compat';
import { operationalRowsFingerprint } from './account-deletion-registration-compat-checks';
import { migrationCatalogSql } from './account-deletion-migration';

type Fixture = {
  sql(source: string): string; reject(source: string, code: string): void; pass(message: string): void;
  owner: string; other: string; market: string;
  holdTransaction(source: string): Promise<() => Promise<void>>;
};
export async function verifyDbr098Fixture(f: Fixture) {
  const { sql, reject, pass, owner, other, market } = f;
  const c = buildDbr098Fixture();
  const readState = () => sql("SET search_path=public,pg_catalog; SELECT jsonb_build_object('catalog',deletion_engine_private.access_catalog(),'approved',(SELECT contract FROM deletion_engine_private.approved_access),'schema',("+migrationCatalogSql()+"),'installation',(SELECT to_jsonb(i) FROM deletion_release_private.installation i),'controls',(SELECT jsonb_agg(to_jsonb(c)) FROM deletion_release_private.controls c))::text;");
  const hashData = () => operationalRowsFingerprint(sql);
  const journal = randomUUID(), mutation = randomUUID();
  const fixtureRows = "INSERT INTO public.market_journals(id,owner_id,market_id,author_id,body,revision,mutation_id,created_at,updated_at) VALUES ('"+journal+"','"+owner+"','"+market+"','"+owner+"','Synthetic DBR journal',1,'"+mutation+"',clock_timestamp(),clock_timestamp());";
  // Persist a synthetic journal in the disposable database so conservation
  // checks cover an actual pre-existing journal across install and inverse.
  sql(fixtureRows);
  const baseline = readState(), data = hashData();
  sql('SELECT deletion_engine_private.assert_catalog();');
  sql(readFileSync(DBR098_SOURCE, 'utf8'));
  const drifted = readState();
  assert.notEqual(drifted, baseline);
  reject('SELECT deletion_engine_private.assert_catalog();','engine_unreviewed_access_catalog');
  reject(c.installSql,'dbr098_fixture_only');
  const unlock = await f.holdTransaction('SELECT pg_advisory_xact_lock(hashtextextended(\'feria:account-deletion:migration:096\',0));');
  try { reject(c.ack+c.installSql,'lock timeout'); } finally { await unlock(); }
  assert.equal(readState(),drifted);
  assert.equal(hashData(),data);
  pass('DBR098 held governance lock times out without modifying schema, approval or data');
  const body = (s: string) => s.replace(/^BEGIN;\n/,'').replace(/COMMIT;\s*$/,'');
  const rejectChange = (change: string, error: string) => {
    reject(c.ack+'BEGIN;'+change+body(c.installSql)+'ROLLBACK;',error);
    assert.equal(readState(),drifted);
    assert.equal(hashData(),data);
  };
  rejectChange('CREATE TABLE public.dbr098_unreviewed(id uuid);','dbr098_unreviewed_drift');
  rejectChange('ALTER POLICY market_journals_owner_read ON public.market_journals TO anon;','dbr098_schema_policy_mismatch');
  rejectChange('ALTER TABLE public.products DISABLE ROW LEVEL SECURITY;','dbr098_unreviewed_drift');
  rejectChange("UPDATE deletion_release_private.installation SET project_ref='wrong';",'dbr098_installation_mismatch');
  rejectChange("UPDATE deletion_release_private.installation SET schema_hash=repeat('0',32);",'dbr098_unreviewed_drift');
  rejectChange("INSERT INTO deletion_engine_private.frozen(actor_hash,request_id) VALUES (repeat('a',64),'00000000-0000-4000-8000-000000000001');",'dbr098_inactive_required');
  reject(c.ack+c.installSql.replace('-- DBR098_LATE_FAILURE_TEST_ANCHOR',"RAISE EXCEPTION 'dbr098_late_failure';"),'dbr098_late_failure');
  assert.equal(readState(),drifted);
  assert.equal(hashData(),data);
  pass('DBR098 rejects unacknowledged fixture, wrong target, policy role/RLS/additional schema drift and freeze; late failure rolls back receipt and contract');

  const free = "INSERT INTO public.subscription_read_guard_settings(singleton,enforce_all)VALUES(true,true) ON CONFLICT(singleton)DO UPDATE SET enforce_all=true; UPDATE public.subscription_accounts SET plan_code='free',plan_source='free' WHERE owner_id='"+owner+"';";
  const countAs = (actor: string, changes = '') => sql("BEGIN;"+changes+"SET LOCAL request.jwt.claim.sub='"+actor+"';SET LOCAL request.jwt.claim.role='authenticated';SET LOCAL ROLE authenticated;SELECT count(*) FROM public.market_journals WHERE id='"+journal+"';ROLLBACK;");
  const frozen = "INSERT INTO deletion_engine_private.frozen(actor_hash,request_id) VALUES(encode(extensions.digest('"+owner+"','sha256'),'hex'),'"+randomUUID()+"');";
  const probe = () => [countAs(owner),countAs(owner,free),countAs(other),countAs(owner,frozen)];
  assert.deepEqual(probe(),['1','1','0','0']);
  sql(c.ack+c.installSql);
  const repaired = readState();
  assert.notEqual(repaired,drifted);
  assert.equal(hashData(),data);
  assert.equal(sql(c.ack+c.readbackSql),'DBR098_FIXTURE_READBACK_PASS');
  assert.deepEqual(probe(),['1','1','0','0']);
  reject("BEGIN;SET LOCAL ROLE anon;SELECT count(*) FROM public.market_journals;ROLLBACK;",'permission denied');
  reject(c.ack+c.installSql,'dbr098_already_installed');
  reject(c.ack+'BEGIN;CREATE TABLE public.dbr098_unreviewed(id uuid);'+body(c.rollbackSql)+'ROLLBACK;','dbr098_receipt_or_drift');
  assert.equal(readState(),repaired);
  assert.equal(hashData(),data);
  pass('DBR098 precise approval commits, readback passes, paid/free owner visibility and unrelated/frozen/anon denial preserved; duplicate/unknown inverse drift rejected');
  sql(c.ack+c.rollbackSql);
  assert.equal(readState(),baseline);
  assert.equal(hashData(),data);
  sql('SELECT deletion_engine_private.assert_catalog();');
  reject(c.ack+c.readbackSql,'dbr098_schema_policy_mismatch');
  pass('DBR098 isolated inverse restores exact pre-098 governed policy, receipt, schema and operational rows; no runtime enablement');
}
