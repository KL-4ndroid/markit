import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {buildPermissionMvpCatalogInstall} from './lib/permission-mvp-catalog-install';

const [mode] = process.argv.slice(2);
assert.ok(process.argv.length===3 && (mode==='--check' || mode==='--write'));
const candidate = buildPermissionMvpCatalogInstall();
for (const [name, contents, hash] of [
  ['permission-mvp-install-with-deletion-candidate.sql',candidate.sql,candidate.sqlHash],
  ['permission-mvp-catalog-readback.sql',candidate.readback,candidate.readbackHash],
]) {
  const path = 'docs/admin-console/sql/' + name;
  if (mode==='--write') writeFileSync(path,contents);
  assert.equal(readFileSync(path,'utf8'),contents,'Regenerate reviewed candidate: '+name);
  console.log(hash+'  '+name);
}
console.log('Admin install payload SHA-256 '+candidate.sourceHash);
