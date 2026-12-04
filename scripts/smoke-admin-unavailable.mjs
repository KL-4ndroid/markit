import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { join, relative, isAbsolute } from 'node:path';
import { cpSync, existsSync, mkdtempSync, readdirSync, realpathSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
const root = fileURLToPath(new URL('../', import.meta.url));
const portProbe = createServer();
portProbe.listen(0, '127.0.0.1');
await once(portProbe, 'listening');
const port = portProbe.address().port;
await new Promise((resolve, reject) => portProbe.close(e => e ? reject(e) : resolve()));
// Explicit minimal environment: do not inherit deployment credentials.
const env = { NODE_ENV:'production', NEXT_TELEMETRY_DISABLED:'1', PATH:process.env.PATH ?? '', HOME:process.env.HOME ?? '', SystemRoot:process.env.SystemRoot ?? '' };
const packaged = mkdtempSync(join(tmpdir(),'stallight-admin-standalone-'));
let child;
function verifyPackage(dir) {
  for (const entry of readdirSync(dir,{withFileTypes:true})) {
    const path=join(dir,entry.name);
    if(entry.isSymbolicLink()) {
      const target=relative(packaged,realpathSync(path));
      assert.ok(!isAbsolute(target) && target !== '..' && !target.startsWith('../'), 'External package symlink');
    } else if(entry.isDirectory()) {
      assert.ok(entry.name !== '.git','Repository metadata in package');
      verifyPackage(path);
    } else {
      assert.ok(!/^\.env(?:\.|$)/.test(entry.name),'Environment file in package');
      assert.ok(!['fixture-schema.sql','fixture-test.sql','concurrent-rehearsal.py','read-policy.test.mjs','read-boundary.test.mjs','provider-identity.test.mjs','login-mfa.test.mjs','login-preview.test.mjs','auth-transport.test.mjs','session-storage-fixture.sql','session-storage.integration.mjs','postgres-session-store.mjs','postgres-auth-quota.mjs','auth-quota-fixture.sql','auth-quota.integration.mjs','auth-quota.test.mjs','admin-rbac-fixture.sql','admin-rbac.integration.mjs','postgres-rbac-reader.mjs','rbac-reader.test.mjs','postgres-session-lifecycle.mjs','session-lifecycle.test.mjs','admin-lifecycle-fixture.sql','admin-lifecycle.integration.mjs','admin-overview-activity-fixture.sql','admin-overview-activity.integration.mjs','postgres-overview-activity.mjs','overview-activity.test.mjs','postgres-logout-reserve.mjs','logout-reserve.test.mjs','logout-reserve-fixture.sql','logout-reserve.integration.mjs','access-envelope.mjs','access-envelope.test.mjs','postgres-access-lifecycle.mjs','access-lifecycle.test.mjs','admin-access-envelope-fixture.sql','admin-access-envelope.integration.mjs','fixture-overview-endpoint.mjs','fixture-overview-endpoint.test.mjs','admin-end-to-end.integration.mjs','fixture-capacity-gate.mjs','fixture-capacity-gate.test.mjs','bounded-provider-fetch.mjs','bounded-provider-fetch.test.mjs','fixture-resource-pool.mjs','resource-protection-fixture.sql','resource-protection.integration.mjs','postgres-read-quota.mjs','fixture-ingress-admission.mjs','ingress-read-quota.test.mjs','read-quota-fixture.sql','read-quota.integration.mjs'].includes(entry.name),'Fixture source in package');
    }
  }
}
try {
  cpSync(join(root,'apps/admin/.next/standalone'),packaged,{recursive:true,verbatimSymlinks:true});
  const appDir=join(packaged,'apps/admin');
  assert.ok(existsSync(join(appDir,'server.js')),'Expected app-local standalone entry point');
  mkdirSync(join(appDir,'.next/static'),{recursive:true});
  cpSync(join(root,'apps/admin/.next/static'),join(appDir,'.next/static'),{recursive:true});
  verifyPackage(packaged);
  child=spawn(process.execPath,[join(appDir,'server.js')],{cwd:appDir,env:{...env,HOSTNAME:'127.0.0.1',PORT:String(port),NODE_PATH:''},stdio:'ignore'});
} catch(error) {
  rmSync(packaged,{recursive:true,force:true});
  throw error;
}
const origin = 'http://127.0.0.1:'+port;
let stopped = false;
child.once('exit',()=>{stopped=true});
let spawnError;
child.once('error',e=>{spawnError=e;stopped=true});
const get = (path,headers={})=>fetch(origin+path,{headers,redirect:'manual',signal:AbortSignal.timeout(3000)});
try {
  let ready;
  for(let i=0;i<60;i++){
    if(stopped)throw spawnError ?? Error('Admin test server exited');
    try { ready=await get('/'); break; } catch { await new Promise(r=>setTimeout(r,250)); }
  }
  assert.ok(ready,'Admin test server unavailable');
  assert.equal(ready.status,200);
  assert.match(await ready.text(),/STALLIGHT_ADMIN_ISOLATION_A00_06_PAGE/);
  for(const headers of [{},{cookie:'fixture_role=super_admin','x-admin-role':'super_admin'}]){
    const res=await get('/',headers);
    const html=await res.text();
    assert.equal(res.status,200);
    assert.match(html,/尚未開放登入/);
    assert.doesNotMatch(html,/STALLIGHT_ADMIN_DESIGN_PREVIEW_A01_01/);
    const preview=await get('/design-preview?preview=1',headers);
    assert.equal(preview.status,404,'Production preview route must be unavailable');
    assert.doesNotMatch(await preview.text(),/STALLIGHT_ADMIN_DESIGN_PREVIEW_A01_01/);
    const loginPreview=await get('/design-preview/login?preview=1',headers);
    assert.equal(loginPreview.status,404,'Production login preview must be unavailable');
    assert.doesNotMatch(await loginPreview.text(),/STALLIGHT_ADMIN_LOGIN_PREVIEW_A01_02/);
  }
  const auth=await fetch(origin+'/api/admin/v1/auth',{method:'POST',
    headers:{'content-type':'application/json','origin':origin,'x-stallight-admin-request':'1'},
    body:JSON.stringify({action:'begin',email:'fixture@example.invalid',password:'fixture-only'}),
    signal:AbortSignal.timeout(3000)});
  assert.equal(auth.status,503,'Disabled auth must return unavailable');
  assert.deepEqual(await auth.json(),{error:'unavailable'});
  assert.equal(auth.headers.get('set-cookie'),null);
  assert.match(auth.headers.get('cache-control')??'',/no-store/);
  assert.equal((await get('/api/admin/v1/auth')).status,405);
  const probe=await get('/api/isolation-probe');
  assert.equal(probe.status,200);
  assert.deepEqual(await probe.json(),{status:'fixture_only',marker:'STALLIGHT_ADMIN_ISOLATION_A00_06_SERVER'});
  assert.equal((await get('/api/admin/v1/members')).status,404);
  for(const headers of [{},{cookie:'fixture_role=super_admin','x-admin-role':'super_admin',authorization:'Bearer synthetic-invalid'}]){
    const response=await get('/api/admin/v1/overview',headers);
    assert.equal(response.status,503,'Overview must be unavailable until reviewed adapters are wired');
    assert.match(response.headers.get('cache-control')??'',/no-store/);
    assert.deepEqual(await response.json(),{error:'unavailable'});
  }
  const rejected=await fetch(origin+'/api/admin/v1/overview',{method:'POST',signal:AbortSignal.timeout(3000)});
  assert.equal(rejected.status,405);
  const html=await (await get('/')).text();
  const css=html.match(/href="([^"]+\.css(?:\?[^"]*)?)"/)?.[1];
  assert.ok(css && css.startsWith('/_next/static/'),'Expected local stylesheet');
  assert.equal((await get(css)).status,200);
  console.log('PASS isolated standalone runtime, CSS, unavailable overview, preview denial, synthetic probe and absent member API');
} finally {
  try { if(!stopped){ const exited=once(child,'exit');child.kill();await exited; } }
  finally { rmSync(packaged,{recursive:true,force:true}); }
}
