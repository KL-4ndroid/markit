// Builds a second, clean disposable baseline using the unchanged production
// candidate sources and the existing fixture's hosted-role approximation.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildPermissionMvpCatalogInstall } from './permission-mvp-catalog-install';
import { operationalRowsFingerprint } from './account-deletion-registration-compat-checks';

type Fixture = { sql(source: string, role?: string): string; pass(message: string): void; realAuth?:boolean };
export function installDbrFullBaseline(f: Fixture) {
  const {sql,pass}=f;
  assert.equal(sql("SELECT current_database()||':'||session_user;"),'deletion_engine_test:postgres');
  assert.equal(sql("SELECT count(*) FROM public.account_deletion_requests;"),'0');
  assert.equal(sql("SELECT count(*) FROM deletion_engine_private.frozen;"),'0');
  const install=buildPermissionMvpCatalogInstall();
  if(!f.realAuth) sql("ALTER TABLE auth.sessions ADD COLUMN aal text,ADD COLUMN factor_id uuid,ADD COLUMN created_at timestamptz,ADD COLUMN refreshed_at timestamptz,ADD COLUMN not_after timestamptz; CREATE TABLE auth.mfa_factors(id uuid PRIMARY KEY,user_id uuid,status text,factor_type text);");
  const before=operationalRowsFingerprint(sql);
  const root='docs/admin-console/sql/';
  const bootstrap='permission_mvp_catalog_fixture_bootstrap';
  const apply=(source:string)=>{
    sql('ALTER ROLE postgres NOSUPERUSER CREATEROLE BYPASSRLS;',bootstrap);
    try { sql(source); } finally { sql('ALTER ROLE postgres SUPERUSER;',bootstrap); }
    assert.equal(operationalRowsFingerprint(sql),before);
    assert.equal(sql("SELECT runtime_enabled FROM deletion_release_private.controls;"),'f');
    assert.equal(sql("SELECT enabled FROM stallight_admin_private.runtime_gate;"),'f');
    assert.equal(sql('SELECT deletion_engine_private.assert_catalog();'),'');
    assert.equal(sql(install.readback),'t|t|t|t|t|t|t|t|t|t');
  };
  apply("SET stallight.admin_install_project='fgejncfsvvsayiequubm';SET stallight.admin_install_target='isolated';SET stallight.admin_install_payload='"+install.sourceHash+"';"+install.sql);
  apply("SET stallight.plan_v11_project='fgejncfsvvsayiequubm';SET stallight.plan_v11_target='isolated';"+readFileSync(root+'permission-mvp-team-install-candidate.sql','utf8'));
  apply("SET stallight.directory_project='fgejncfsvvsayiequubm';SET stallight.directory_target='isolated';"+readFileSync(root+'permission-mvp-member-directory-install-candidate.sql','utf8'));
  assert.equal(sql("SELECT target_ack->'permissionMvp12'->>'version' FROM deletion_release_private.installation;"),'permission-mvp-1.2-member-directory-v1');
  assert.equal(sql("SELECT count(*) FROM public.account_deletion_requests;"),'0');
  pass('DBR098 FULL clean baseline: exact existing 096/097/Permission MVP 10/11/12 candidate chain installed; both runtime gates off; no deletion requests and unchanged synthetic operational rows');
}
