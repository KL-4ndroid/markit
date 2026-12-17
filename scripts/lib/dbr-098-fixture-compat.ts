// DBR SAFE-02: synthetic-only 098 compatibility rehearsal. No managed target.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildAccountDeletionMigration } from './account-deletion-migration';
import { buildRegistrationCompatibility, registrationCatalogDocumentSql } from './account-deletion-registration-compat';
import { quoteSql as q } from './account-deletion-catalog-fixture';
import { buildPermissionMvpCatalogInstall } from './permission-mvp-catalog-install';

export const DBR098_SOURCE = 'supabase/migrations/098_restore_private_market_journal_owner_reads.sql';
export const DBR098_INVERSE = 'supabase/rollbacks/098_restore_private_market_journal_owner_reads.sql';
const VERSION = 'dbr-098-fixture-v1';
const RECEIPT = 'dbr098Fixture';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const read = (path: string) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n');

// Exact reviewed PG17 deparse; qualification differs by catalog search_path.
const predicate = (post: boolean, qualified: boolean) =>
  "((owner_id = auth.uid()) AND (EXISTS ( SELECT 1\n   FROM " +
  (qualified ? 'public.' : '') + (post ? 'staff_accessible_markets' : 'markets') +
  " m\n  WHERE ((m.id = market_journals.market_id) AND (m.owner_id = auth.uid())" +
  (post ? " AND (m.access_type = 'owner'::text)" : '') +
  " AND (NOT COALESCE(m.is_deleted, false))))))";

// Validate the exact reviewed DDL, not just its first/last token. Only outer
// whitespace and CRLF normalization are allowed. This is fixture-only.
export function extractDbr098Inverse(source: string) {
  const normalized = source.replaceAll('\r\n','\n');
  const m = normalized.match(/^-- Restore the SELECT predicate from migration 076\. Apply only after reviewing\n-- the impact on free owners\. This does not change journal rows\.\nBEGIN;\nSET LOCAL lock_timeout = '5s';\s*([\s\S]*?)\s*COMMIT;\s*$/);
  const expected = "ALTER POLICY market_journals_owner_read ON public.market_journals\nUSING (\n  market_journals.owner_id = auth.uid()\n  AND EXISTS (\n    SELECT 1\n    FROM public.markets AS m\n    WHERE m.id = market_journals.market_id\n      AND m.owner_id = auth.uid()\n      AND NOT COALESCE(m.is_deleted, false)\n  )\n);";
  if (!m || m[1].trim() !== expected) throw new Error('DBR098 inverse source requires review');
  return expected;
}

export function buildDbr098Fixture(fullBaseline = false, activeAdmin = false) {
  if(activeAdmin&&!fullBaseline)throw Error('DBR active Admin requires full baseline');
  const original = buildAccountDeletionMigration();
  const registration = buildRegistrationCompatibility();
  const source = read(DBR098_SOURCE), inverse = read(DBR098_INVERSE);
  const sourceSha = sha(source), inverseSha = sha(inverse);
  const inverseDdl = extractDbr098Inverse(inverse);
  const ack = "SET deletion.dbr098_fixture='synthetic-only';";
  const guard = `
 IF current_database() <> 'deletion_engine_test'
    OR session_user <> 'postgres' OR current_user <> 'postgres'
    OR current_setting('deletion.dbr098_fixture',true) IS DISTINCT FROM 'synthetic-only'
    OR nullif(current_setting('app.settings.project_ref',true),'') IS NOT NULL
    OR nullif(current_setting('supabase.project_ref',true),'') IS NOT NULL
 THEN RAISE EXCEPTION 'dbr098_fixture_only'; END IF;
`;
  const document = '(' + registrationCatalogDocumentSql() + ')';
  const columnAcl = `(SELECT md5(coalesce(jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attname,a.attacl)
    ORDER BY n.nspname,c.relname,a.attnum),'[]'::jsonb)::text)
    FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
      AND (n.nspname='public' OR n.nspname LIKE 'deletion_%'))`;
  // The canonical 097 hash omits column ACLs. The installed MVP12 receipt
  // attests them separately. Never accept a partial Admin receipt chain.
  const baselineGuard = fullBaseline ? `
 IF installed.target_ack->'permissionMvp10'->>'version' IS DISTINCT FROM ${q(buildPermissionMvpCatalogInstall().contract)}
    OR installed.target_ack->'permissionMvp10'->>'sourceSha256' IS DISTINCT FROM ${q(buildPermissionMvpCatalogInstall().sourceHash)}
    OR installed.target_ack->'permissionMvp11'->>'version' IS DISTINCT FROM 'permission-mvp-1.1-096-097-v1'
    OR installed.target_ack->'permissionMvp12'->>'version' IS DISTINCT FROM 'permission-mvp-1.2-member-directory-v1'
 THEN RAISE EXCEPTION 'dbr098_full_receipt_required'; END IF;
 IF installed.target_ack->'permissionMvp12'->>'columnAclMd5' IS DISTINCT FROM ${columnAcl}
 THEN RAISE EXCEPTION 'dbr098_column_acl_drift'; END IF;
` : `
 IF installed.target_ack ?| ARRAY['permissionMvp10','permissionMvp11','permissionMvp12']
 THEN RAISE EXCEPTION 'dbr098_full_receipt_required'; END IF;
`;
  // Fixture-only: verify both runtime states independently; never toggle a gate
  // inside the governance repair. Full mode acquires Admin after 096, before tables.
  const adminGuard=fullBaseline ? `
 IF (SELECT count(*) FROM stallight_admin_private.runtime_gate)<>1
    OR NOT EXISTS(SELECT 1 FROM stallight_admin_private.runtime_gate WHERE singleton AND enabled=${activeAdmin?'true':'false'})
 THEN RAISE EXCEPTION 'dbr098_admin_gate_mismatch'; END IF;
`:'';
  const adminLock=fullBaseline ? "PERFORM pg_advisory_xact_lock(78261204,1);\n ":'';
  const prepare = `
 SELECT * INTO STRICT installed FROM deletion_release_private.installation;
 IF installed.version IS DISTINCT FROM ${q(original.version)}
    OR installed.project_ref IS DISTINCT FROM ${q(original.projectRef)}
    OR installed.payload_sha IS DISTINCT FROM ${q(original.payloadSha)}
    OR installed.target_ack->'registration097'->>'version' IS DISTINCT FROM ${q(registration.version)}
    OR installed.target_ack->'registration097'->>'payloadSha' IS DISTINCT FROM ${q(registration.payloadSha)}
    OR installed.target_ack->'registration097'->>'source097Sha' IS DISTINCT FROM ${q(registration.source097Sha)}
 THEN RAISE EXCEPTION 'dbr098_installation_mismatch'; END IF;
 ${baselineGuard}
 ${adminGuard}
 IF (SELECT count(*) FROM deletion_release_private.controls)<>1
    OR NOT EXISTS(SELECT 1 FROM deletion_release_private.controls WHERE slot AND NOT runtime_enabled)
    OR EXISTS(SELECT 1 FROM deletion_engine_private.frozen)
    OR EXISTS(SELECT 1 FROM public.account_deletion_requests)
    OR to_regclass('deletion_release_private.preview_grant') IS NOT NULL
 THEN RAISE EXCEPTION 'dbr098_inactive_required'; END IF;
 SELECT contract INTO STRICT approved FROM deletion_engine_private.approved_access;
 live := deletion_engine_private.access_catalog();
 doc := ${document};
 SELECT ord INTO STRICT ai FROM jsonb_array_elements(approved->'policies') WITH ORDINALITY z(p,ord)
  WHERE p->>0='public.market_journals' AND p->>1='market_journals_owner_read';
 SELECT ord INTO STRICT si FROM jsonb_array_elements(doc->'policies') WITH ORDINALITY z(p,ord)
  WHERE p->>0='public' AND p->>1='market_journals' AND p->>2='market_journals_owner_read';
 ap := ARRAY['policies',(ai-1)::text]; sp := ARRAY['policies',(si-1)::text];
 old_a := jsonb_build_array('public.market_journals','market_journals_owner_read',true,'r',
   ARRAY['authenticated'::regrole::oid],${q(predicate(false,true))},NULL);
 new_a := jsonb_set(old_a,'{5}',to_jsonb(${q(predicate(true,true))}::text));
 old_s := jsonb_build_array('public','market_journals','market_journals_owner_read',true,'r',
   ARRAY['authenticated'::regrole::oid],${q(predicate(false,false))},NULL);
 new_s := jsonb_set(old_s,'{6}',to_jsonb(${q(predicate(true,false))}::text));
 IF doc#>sp IS DISTINCT FROM new_s THEN RAISE EXCEPTION 'dbr098_schema_policy_mismatch'; END IF;
 prior_doc := jsonb_set(doc,sp,old_s,false);
 stamp := installed.target_ack->${q(RECEIPT)};
`;
  const verifyInstalled = `
 IF stamp IS NULL OR approved#>ap IS DISTINCT FROM new_a OR approved IS DISTINCT FROM live
    OR installed.schema_hash IS DISTINCT FROM md5(doc::text)
    OR stamp IS DISTINCT FROM jsonb_build_object(
      'version',${q(VERSION)},'scope','synthetic-only','sourceSha',${q(sourceSha)},'inverseSha',${q(inverseSha)},
      'beforeAccessHash',md5(jsonb_set(approved,ap,old_a,false)::text),'afterAccessHash',md5(approved::text),
      'beforeSchemaHash',md5(prior_doc::text),'afterSchemaHash',md5(doc::text))
 THEN RAISE EXCEPTION 'dbr098_receipt_or_drift'; END IF;
 PERFORM deletion_engine_private.assert_catalog();
`;
  const declare = 'DECLARE installed record; approved jsonb; live jsonb; doc jsonb; prior_doc jsonb; expected jsonb; stamp jsonb; old_a jsonb; new_a jsonb; old_s jsonb; new_s jsonb; ai bigint; si bigint; ap text[]; sp text[];';
  const transaction = (body: string, readonly = false) => `BEGIN${readonly ? ' READ ONLY' : ''};
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
SET LOCAL search_path=public,pg_catalog;
DO $dbr098$ ${declare}
BEGIN
 ${guard}
 ${readonly ? '' : "PERFORM pg_advisory_xact_lock(hashtextextended('feria:account-deletion:migration:096',0));\n "+adminLock+"LOCK TABLE public.markets,public.events,public.market_journals IN ACCESS EXCLUSIVE MODE;\n LOCK TABLE deletion_release_private.installation,deletion_release_private.controls,deletion_engine_private.approved_access IN ACCESS EXCLUSIVE MODE;\n LOCK TABLE public.account_deletion_requests,deletion_engine_private.frozen IN SHARE MODE;"}
 ${prepare}
 ${body}
END $dbr098$;
${readonly ? "SELECT 'DBR098_FIXTURE_READBACK_PASS';\nROLLBACK;" : 'COMMIT;'}
`;
  const installSql = transaction(`
 IF stamp IS NOT NULL THEN RAISE EXCEPTION 'dbr098_already_installed'; END IF;
 IF approved#>ap IS DISTINCT FROM old_a THEN RAISE EXCEPTION 'dbr098_approved_policy_mismatch'; END IF;
 expected := jsonb_set(approved,ap,new_a,false);
 IF live IS DISTINCT FROM expected OR installed.schema_hash IS DISTINCT FROM md5(prior_doc::text)
 THEN RAISE EXCEPTION 'dbr098_unreviewed_drift'; END IF;
 -- Reconstruct only the reviewed policy from the old approved document.
 UPDATE deletion_engine_private.approved_access SET contract=expected;
 UPDATE deletion_release_private.installation SET schema_hash=md5(doc::text),
   target_ack=target_ack||jsonb_build_object(${q(RECEIPT)},jsonb_build_object(
    'version',${q(VERSION)},'scope','synthetic-only','sourceSha',${q(sourceSha)},'inverseSha',${q(inverseSha)},
    'beforeAccessHash',md5(approved::text),'afterAccessHash',md5(expected::text),
    'beforeSchemaHash',md5(prior_doc::text),'afterSchemaHash',md5(doc::text)));
 IF deletion_engine_private.access_catalog() IS DISTINCT FROM expected
   OR ${document} IS DISTINCT FROM doc
   OR NOT EXISTS(SELECT 1 FROM deletion_release_private.controls WHERE slot AND NOT runtime_enabled)
 THEN RAISE EXCEPTION 'dbr098_postcheck'; END IF;
 PERFORM deletion_engine_private.assert_catalog();
 ${adminGuard}
 -- DBR098_LATE_FAILURE_TEST_ANCHOR
`);
  // Isolated inverse only: restore pre-098 policy AND original governed contract.
  // This reverts Free journal behavior and is NOT a production rollback.
  const rollbackSql = transaction(verifyInstalled + `
 expected := jsonb_set(approved,ap,old_a,false);
 EXECUTE ${q(inverseDdl)};
 IF deletion_engine_private.access_catalog() IS DISTINCT FROM expected
    OR ${document} IS DISTINCT FROM prior_doc
 THEN RAISE EXCEPTION 'dbr098_inverse_drift'; END IF;
 UPDATE deletion_engine_private.approved_access SET contract=expected;
 UPDATE deletion_release_private.installation SET schema_hash=md5(prior_doc::text),target_ack=target_ack-${q(RECEIPT)};
 PERFORM deletion_engine_private.assert_catalog();
 ${adminGuard}
`);
  return { ack, installSql, rollbackSql, readbackSql: transaction(verifyInstalled, true), sourceSha, inverseSha };
}
