import assert from 'node:assert/strict';
import { buildDbr098Fixture } from '../scripts/lib/dbr-098-fixture-compat';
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
