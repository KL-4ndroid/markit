import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dbrFixtureAuthSql } from '../scripts/lib/dbr-098-auth-fixture';
for(const http of [false,true]){
  const sql=dbrFixtureAuthSql(http);
  for(const tag of ['$dbr_uid$','$dbr_role$'])assert.equal(sql.split(tag).length,3,'exact opening and closing SQL delimiter');
  assert.doesNotMatch(sql,/\bAS \$SELECT/);
  assert.match(sql,/auth\.uid\(\) RETURNS uuid/);
  assert.match(sql,/auth\.role\(\) RETURNS text/);
  assert.equal(sql.includes("request.jwt.claims"),http);
  assert.equal(sql.includes("CREATE OR REPLACE FUNCTION"),http);
  assert.match(sql,/GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;/);
}
const runner=readFileSync('scripts/verify-account-deletion-migration.ts','utf8');
assert.match(runner,/sql\(dbrFixtureAuthSql\(httpDbr\)\)/);
assert.doesNotMatch(runner,/\bAS \$SELECT/);
console.log('PASS DBR fixture SQL source dollar-quote regression; actual SQL behavior requires isolated CI');
