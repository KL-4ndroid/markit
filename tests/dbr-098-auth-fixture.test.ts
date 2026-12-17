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

import { classifyDbrStartupFailure } from '../scripts/lib/dbr-098-http-services';
for(const [detail,expected] of [
  ['manifest unknown: secret-fixture-value','image-manifest'],
  ['pull access denied: secret-fixture-value','registry-access'],
  ['failed to bind: secret-fixture-value','port-binding'],
  ['network is unreachable: secret-fixture-value','network'],
  ['connection refused: secret-fixture-value','database-or-connection'],
  ['migration failed: secret-fixture-value','migration-or-schema'],
  ['missing required configuration: secret-fixture-value','configuration'],
  ['timeout: secret-fixture-value','timeout'],
  ['secret-fixture-value','unclassified'],
])assert.equal(classifyDbrStartupFailure(detail),expected);
const httpSource=readFileSync('scripts/lib/dbr-098-http-services.ts','utf8');
assert.match(httpSource,/docker\(\['create','--name'/);
assert.match(httpSource,/docker\(\['start',name\]\)/);
assert.match(httpSource,/check\(name,false\);docker\(\['rm','-fv',name\]\)/);
assert.match(httpSource,/HostConfig\.PortBindings/);
assert.match(httpSource,/NetworkSettings\.Ports/);
assert.doesNotMatch(httpSource,/console\.(?:log|error)\((?:errorDetail|docker\(\['logs')/);
console.log('PASS DBR startup diagnostic classification and guarded cleanup source contract');

// Internal-network regression: host publication must not be a dependency.
assert.equal(httpSource.includes("'-p'"),false,"HTTP source absent: '-p'");
assert.equal(httpSource.includes("'--publish'"),false,"HTTP source absent: '--publish'");
assert.equal(httpSource.includes("DBR host ports forbidden"),true,"HTTP source present: DBR host ports forbidden");
assert.equal(httpSource.includes("DBR effective published ports forbidden"),true,"HTTP source present: DBR effective published ports forbidden");
assert.equal(httpSource.includes("docker(['exec','-i',client,'node','-e',fetchScript,authOrigin,restOrigin]"),true,"HTTP source present: docker(['exec','-i',client,'node','-e',fetchScript,authOrigin,restOrigin]");
assert.equal(httpSource.includes("redirect:'error'"),true,"HTTP source present: redirect:'error'");
assert.equal(httpSource.includes("--cap-drop','ALL'"),true,"HTTP source present: --cap-drop','ALL'");
assert.equal(httpSource.includes("--read-only'"),true,"HTTP source present: --read-only'");
assert.equal(httpSource.includes("DBR internal endpoint only"),true,"HTTP source present: DBR internal endpoint only");
console.log('PASS DBR private HTTP transport source guard; actual service behavior requires CI');
