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
assert.doesNotMatch(httpSource,/'-p','127\\.0\\.0\\.1/);
assert.match(httpSource,/DBR host ports forbidden/);
assert.match(httpSource,/DBR effective published ports forbidden/);
assert.match(httpSource,/docker\\(\\['exec','-i',client,'node','-e',fetchScript,authOrigin,restOrigin\\]/);
assert.match(httpSource,/redirect:'error'/);
assert.match(httpSource,/--cap-drop','ALL'/);
assert.match(httpSource,/--read-only'/);
assert.match(httpSource,/DBR internal endpoint only/);
console.log('PASS DBR private HTTP transport source guard; actual service behavior requires CI');
