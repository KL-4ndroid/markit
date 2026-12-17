import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildDbr098Fixture, DBR098_INVERSE, extractDbr098Inverse } from '../scripts/lib/dbr-098-fixture-compat';
const inverse = readFileSync(DBR098_INVERSE,'utf8').replaceAll('\r\n','\n');
const extracted = extractDbr098Inverse(inverse);
assert.ok(extracted.endsWith(';'));
assert.equal(extractDbr098Inverse(inverse.replace(/\nCOMMIT;/,'\n\n\nCOMMIT;')),extracted);
assert.throws(()=>extractDbr098Inverse(inverse.replace('NOT COALESCE','COALESCE')),/requires review/);
assert.throws(()=>extractDbr098Inverse(inverse.replace('COMMIT;','SELECT 1;\nCOMMIT;')),/requires review/);
const c=buildDbr098Fixture();
for(const s of [c.installSql,c.rollbackSql,c.readbackSql]){
  assert.match(s,/current_database\(\) <> 'deletion_engine_test'/);
  assert.match(s,/dbr098_fixture_only/);
  assert.match(s,/dbr098_inactive_required/);
  assert.doesNotMatch(s,/SET\s+runtime_enabled\s*=\s*true|DROP TABLE|DROP COLUMN|TRUNCATE/i);
}
assert.match(c.installSql,/expected := jsonb_set\(approved,ap,new_a,false\)/);
assert.match(c.installSql,/live IS DISTINCT FROM expected/);
assert.match(c.installSql,/md5\(prior_doc::text\)/);
assert.doesNotMatch(c.installSql,/SET contract\s*=\s*(live|deletion_engine_private\.access_catalog\(\))/);
assert.doesNotMatch(c.installSql,/ALTER POLICY/i);
assert.match(c.rollbackSql,/ALTER POLICY market_journals_owner_read/);
assert.match(c.readbackSql,/^BEGIN READ ONLY;/);
assert.doesNotMatch(c.readbackSql,/UPDATE deletion_engine_private|UPDATE deletion_release_private|LOCK TABLE/);
console.log('PASS DBR098 isolated candidate source contract; not a database behavior test');

const full=buildDbr098Fixture(true);
assert.match(full.installSql,/dbr098_column_acl_drift/);
assert.match(full.readbackSql,/permission-mvp-1.2-member-directory-v1/);
assert.match(full.rollbackSql,/dbr098_full_receipt_required/);
assert.match(c.installSql,/dbr098_full_receipt_required/);

const active=buildDbr098Fixture(true,true);
const lock096=active.installSql.indexOf("feria:account-deletion:migration:096");
const adminLock=active.installSql.indexOf("pg_advisory_xact_lock(78261204,1)");
const tableLock=active.installSql.indexOf("LOCK TABLE");
assert.ok(lock096>=0&&adminLock>lock096&&tableLock>adminLock,'dual lock order before table locks');
assert.ok(active.installSql.includes("singleton AND enabled=true"));
assert.ok(full.installSql.includes("singleton AND enabled=false"));
assert.ok(active.rollbackSql.includes("singleton AND enabled=true"));
assert.ok(active.readbackSql.includes("singleton AND enabled=true"));
assert.ok(!active.readbackSql.includes("pg_advisory_xact_lock"));
assert.ok(!active.installSql.includes("UPDATE stallight_admin_private.runtime_gate"));
assert.throws(()=>buildDbr098Fixture(false,true),/requires full baseline/);
console.log('PASS DBR098 active Admin source boundary; real concurrent behavior requires isolated CI');
