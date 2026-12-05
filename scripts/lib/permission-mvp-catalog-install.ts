import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { migrationCatalogSql } from './account-deletion-migration';

const root = 'docs/admin-console/sql/';
const sources = [
  ['provider-observer-install-candidate.sql','ec316573b4c8e6b714bfa7099c571c2b867a6e5bcfb027ca3fef5344fbd5fca9'],
  ['permission-mvp-identity-install-candidate.sql','403deaae7a3bf787e6ccd378168ecab5dc1d1b62133d397b3f90cac46cff6fa5'],
  ['permission-mvp-member-read-candidate.sql','a2e2906e6dd6327ef3aaee698817f529376efe276d8e01e90c007ca2bab0361f'],
  ['permission-mvp-pro-write-candidate.sql','b9a5bb1812c2c9ce8ba111f23bc2a916c64617f43c6d250d2c5a745dbc0e064b'],
] as const;
const standaloneGuard = `  -- The deployed account-deletion engine pins the exact public access catalog.
  -- Do not install this package until its public ACL, RLS and trigger delta is reviewed.
  IF to_regclass('deletion_engine_private.approved_access') IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE='55000', MESSAGE='admin_install_requires_deletion_catalog_review';
  END IF;
`;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const receiptKey = 'permissionMvp10';
const contract = 'permission-mvp-1.0-096-097-v1';
const project = 'fgejncfsvvsayiequubm';
const registration = '4e267826eb84b971035142097da47e90073e376621138a4edec0a52b693d154a';
const deletion = 'c449baff62f39e53b6851e8c1af4e4866ca79baa923b78092eae5c50686cc40e';

const columnAclSql = `SELECT coalesce(jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attname,a.attacl)
    ORDER BY n.nspname,c.relname,a.attnum),'[]'::jsonb)
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
    AND (n.nspname='public' OR n.nspname LIKE 'deletion_%')`;

export function buildPermissionMvpCatalogInstall() {
  const steps = sources.map(([file, digest], index) => {
    const source = readFileSync(root + file, 'utf8').replaceAll('\r\n','\n');
    assert.equal(hash(source), digest, 'SQL requires renewed review: ' + file);
    assert.equal(source.includes(standaloneGuard), index !== 1);
    assert.match(source, /\nBEGIN;\n[\s\S]+\nCOMMIT;\s*$/);
    return source.replace(standaloneGuard, '').replace('\nBEGIN;\n','\n').replace(/\nCOMMIT;\s*$/, '\n');
  });
  const deletionGuardAccess = `GRANT USAGE ON SCHEMA deletion_engine_private TO stallight_admin_pro_executor;
GRANT EXECUTE ON FUNCTION deletion_engine_private.assert_rpc(jsonb) TO stallight_admin_pro_executor;`;
  const sourceHash = hash([...steps,deletionGuardAccess].join('\n'));
  const sql = `-- Generated from four SHA-256-pinned Permission MVP installation files.
BEGIN;
SET LOCAL search_path=public,pg_catalog;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
SELECT pg_advisory_xact_lock(hashtextextended('feria:account-deletion:migration:096',0));
LOCK TABLE public.profiles,public.subscription_accounts,public.subscription_write_guard_owners,
  public.account_deletion_requests IN ACCESS EXCLUSIVE MODE;
DO $preflight$
DECLARE installed deletion_release_private.installation%ROWTYPE;
BEGIN
  IF session_user<>'postgres' OR current_user<>'postgres'
    OR current_setting('stallight.admin_install_project',true) IS DISTINCT FROM '${project}'
    OR current_setting('stallight.admin_install_payload',true) IS DISTINCT FROM '${sourceHash}'
    OR NOT ((current_database()='postgres'
      AND current_setting('stallight.admin_install_target',true) IS NOT DISTINCT FROM
        'https://api.supabase.com/v1/projects/${project}/database/query'
      AND coalesce(current_setting('stallight.admin_install_nonce',true),'')~'^[0-9a-f]{64}$')
      OR (current_database()='deletion_engine_test'
        AND current_setting('stallight.admin_install_target',true) IS NOT DISTINCT FROM 'isolated'))
  THEN RAISE EXCEPTION 'admin_catalog_install_target_unverified'; END IF;
  SELECT * INTO STRICT installed FROM deletion_release_private.installation FOR UPDATE;
  IF installed.project_ref IS DISTINCT FROM '${project}'
    OR installed.version IS DISTINCT FROM '096-account-deletion-candidate-v2'
    OR installed.payload_sha IS DISTINCT FROM '${deletion}'
    OR installed.target_ack->'registration097'->>'version' IS DISTINCT FROM '097-account-deletion-registration-v1'
    OR installed.target_ack->'registration097'->>'payloadSha' IS DISTINCT FROM '${registration}'
    OR installed.target_ack ? '${receiptKey}'
    OR to_regnamespace('stallight_admin_private') IS NOT NULL
    OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname LIKE 'stallight\\_admin\\_%')
    OR NOT EXISTS(SELECT 1 FROM deletion_release_private.controls WHERE slot AND NOT runtime_enabled)
    OR EXISTS(SELECT 1 FROM deletion_engine_private.frozen)
    OR EXISTS(SELECT 1 FROM public.account_deletion_requests WHERE status='processing')
    OR to_regclass('deletion_release_private.preview_grant') IS NOT NULL
  THEN RAISE EXCEPTION 'admin_catalog_install_prerequisites_failed'; END IF;
  IF installed.schema_hash IS DISTINCT FROM (${migrationCatalogSql()})
  THEN RAISE EXCEPTION 'admin_catalog_baseline_drift'; END IF;
  PERFORM deletion_engine_private.assert_catalog();
END
$preflight$;

-- 096 includes relation/operation ACLs. Compare column grants independently.
CREATE FUNCTION pg_temp.admin_column_acl() RETURNS jsonb LANGUAGE sql STABLE AS $acl$
  ${columnAclSql};
$acl$;
CREATE TEMP TABLE permission_mvp_baseline ON COMMIT DROP AS
  SELECT (${migrationCatalogSql()}) AS catalog_hash,
    deletion_engine_private.access_catalog() AS access_contract, pg_temp.admin_column_acl() AS column_acl;

${steps.join('\n')}
${deletionGuardAccess}
DO $reviewed_delta$
DECLARE baseline pg_temp.permission_mvp_baseline%ROWTYPE;
BEGIN
  SELECT * INTO STRICT baseline FROM pg_temp.permission_mvp_baseline;
  IF (SELECT array_agg(p.oid::regprocedure::text ORDER BY p.oid) FROM pg_proc p
      WHERE p.pronamespace='deletion_engine_private'::regnamespace
        AND has_function_privilege('stallight_admin_pro_executor',p.oid,'EXECUTE'))
      IS DISTINCT FROM ARRAY['deletion_engine_private.assert_rpc(jsonb)']
    OR EXISTS(SELECT FROM pg_class c WHERE c.relnamespace='deletion_engine_private'::regnamespace
      AND c.relkind IN ('r','p','v','m','f')
      AND (has_table_privilege('stallight_admin_pro_executor',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege('stallight_admin_pro_executor',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
  THEN RAISE EXCEPTION 'admin_catalog_deletion_guard_privilege_exceeds_review'; END IF;
  BEGIN
    -- Prove the exact change by removing only the reviewed public delta in a
    -- subtransaction. The deliberate exception restores all verified DDL.
    REVOKE EXECUTE ON FUNCTION deletion_engine_private.assert_rpc(jsonb) FROM stallight_admin_pro_executor;
    REVOKE USAGE ON SCHEMA deletion_engine_private FROM stallight_admin_pro_executor;
    DROP TRIGGER stallight_admin_pro_deletion_fence ON public.account_deletion_requests;
    DROP POLICY stallight_admin_exact_read_profile ON public.profiles;
    DROP POLICY stallight_admin_pro_read_profile ON public.profiles;
    DROP POLICY stallight_admin_pro_lock_profile ON public.profiles;
    DROP POLICY stallight_admin_pro_read_plan ON public.subscription_accounts;
    DROP POLICY stallight_admin_pro_insert_plan ON public.subscription_accounts;
    DROP POLICY stallight_admin_pro_update_plan ON public.subscription_accounts;
    DROP POLICY stallight_admin_pro_read_deletion ON public.account_deletion_requests;
    DROP POLICY stallight_admin_pro_read_override ON public.subscription_write_guard_owners;
    REVOKE EXECUTE ON FUNCTION public.read_subscription_account_for_actor(uuid,uuid) FROM stallight_admin_lookup_executor;
    REVOKE SELECT(id) ON public.profiles FROM stallight_admin_lookup_executor;
    REVOKE SELECT(id), UPDATE(id) ON public.profiles FROM stallight_admin_pro_executor;
    REVOKE SELECT(owner_id,plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at,updated_at),
      INSERT(owner_id,plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at),
      UPDATE(plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at)
      ON public.subscription_accounts FROM stallight_admin_pro_executor;
    REVOKE SELECT(active_actor_id,status) ON public.account_deletion_requests FROM stallight_admin_pro_executor;
    REVOKE SELECT(owner_id,enabled,allow_test_switch,test_plan_code,test_expires_at)
      ON public.subscription_write_guard_owners FROM stallight_admin_pro_executor;
    IF baseline.catalog_hash IS DISTINCT FROM (${migrationCatalogSql()})
      OR baseline.access_contract IS DISTINCT FROM deletion_engine_private.access_catalog()
      OR baseline.column_acl IS DISTINCT FROM pg_temp.admin_column_acl()
    THEN RAISE EXCEPTION 'admin_catalog_unreviewed_delta'; END IF;
    RAISE SQLSTATE 'P1097' USING MESSAGE='admin_catalog_verified_restore';
  EXCEPTION WHEN SQLSTATE 'P1097' THEN
    IF SQLERRM <> 'admin_catalog_verified_restore' THEN RAISE; END IF;
  END;
  UPDATE deletion_engine_private.approved_access
  SET contract=deletion_engine_private.access_catalog() WHERE contract=baseline.access_contract;
  IF NOT FOUND THEN RAISE EXCEPTION 'admin_catalog_approval_changed'; END IF;
  UPDATE deletion_release_private.installation
  SET schema_hash=(${migrationCatalogSql()}),
    target_ack=target_ack||jsonb_build_object('${receiptKey}',jsonb_build_object(
      'version','${contract}','sourceSha256','${sourceHash}','previousSchemaHash',baseline.catalog_hash,
      'columnAclMd5',md5(pg_temp.admin_column_acl()::text)))
  WHERE schema_hash=baseline.catalog_hash;
  IF NOT FOUND THEN RAISE EXCEPTION 'admin_catalog_receipt_changed'; END IF;
  PERFORM deletion_engine_private.assert_catalog();
  IF NOT EXISTS(SELECT FROM stallight_admin_private.runtime_gate WHERE singleton AND NOT enabled)
    OR EXISTS(SELECT FROM stallight_admin_private.admin_principals)
    OR NOT EXISTS(SELECT FROM deletion_release_private.controls WHERE slot AND NOT runtime_enabled)
  THEN RAISE EXCEPTION 'admin_catalog_install_must_remain_disabled'; END IF;
END
$reviewed_delta$;
DROP FUNCTION pg_temp.admin_column_acl();
COMMIT;
`;
  const readback = `-- Read-only on the existing 096 production project, before or after the Admin package.
BEGIN READ ONLY;
SET LOCAL search_path=public,pg_catalog;
SELECT i.project_ref='${project}' AND i.version='096-account-deletion-candidate-v2'
       AND i.payload_sha='${deletion}' AS deletion_receipt_matches,
  NOT c.runtime_enabled AS deletion_runtime_disabled,
  NOT EXISTS(SELECT FROM deletion_engine_private.frozen)
    AND NOT EXISTS(SELECT FROM public.account_deletion_requests WHERE status='processing')
    AND to_regclass('deletion_release_private.preview_grant') IS NULL AS deletion_idle,
  coalesce(i.target_ack->'registration097'->>'version'='097-account-deletion-registration-v1'
    AND i.target_ack->'registration097'->>'payloadSha'='${registration}',false) AS registration_receipt_matches,
  i.schema_hash=(${migrationCatalogSql()}) AS catalog_matches,
  (SELECT contract=deletion_engine_private.access_catalog() FROM deletion_engine_private.approved_access)
    AS access_contract_matches,
  to_regnamespace('stallight_admin_private') IS NOT NULL AS admin_schema_exists,
  coalesce(i.target_ack->'${receiptKey}'->>'version'='${contract}'
    AND i.target_ack->'${receiptKey}'->>'sourceSha256'='${sourceHash}',false) AS admin_receipt_matches,
  coalesce(coalesce(i.target_ack->'permissionMvp12'->>'columnAclMd5',i.target_ack->'${receiptKey}'->>'columnAclMd5')=md5((${columnAclSql})::text),false) AS admin_column_acls_match,
  has_schema_privilege('postgres','auth','USAGE') AND NOT row_security_active('auth.sessions'::regclass)
    AND NOT row_security_active('auth.mfa_factors'::regclass)
    AND has_column_privilege('postgres','auth.sessions','id','SELECT')
    AND has_column_privilege('postgres','auth.sessions','user_id','SELECT')
    AND has_column_privilege('postgres','auth.sessions','aal','SELECT')
    AND has_column_privilege('postgres','auth.sessions','factor_id','SELECT')
    AND has_column_privilege('postgres','auth.sessions','created_at','SELECT')
    AND has_column_privilege('postgres','auth.sessions','refreshed_at','SELECT')
    AND has_column_privilege('postgres','auth.sessions','not_after','SELECT')
    AND has_column_privilege('postgres','auth.mfa_factors','id','SELECT')
    AND has_column_privilege('postgres','auth.mfa_factors','user_id','SELECT')
    AND has_column_privilege('postgres','auth.mfa_factors','status','SELECT')
    AND has_column_privilege('postgres','auth.mfa_factors','factor_type','SELECT') AS observer_reads_available
FROM deletion_release_private.installation i CROSS JOIN deletion_release_private.controls c WHERE c.slot;
ROLLBACK;
`;
  return { sql, sourceHash, sqlHash:hash(sql), readback, readbackHash:hash(readback), contract };
}
