import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
const root = fileURLToPath(new URL('../', import.meta.url));
const portProbe = createServer();
portProbe.listen(0, '127.0.0.1');
await once(portProbe, 'listening');
const port = portProbe.address().port;
await new Promise((resolve, reject) => portProbe.close(e => e ? reject(e) : resolve()));
// Explicit minimal environment: do not inherit deployment credentials.
const env = { NODE_ENV:'production', NEXT_TELEMETRY_DISABLED:'1', PATH:process.env.PATH ?? '', HOME:process.env.HOME ?? '', SystemRoot:process.env.SystemRoot ?? '' };
const child = spawn(process.execPath,[join(root,'node_modules/next/dist/bin/next'),'start','--hostname','127.0.0.1','--port',String(port)],{cwd:join(root,'apps/admin'),env,stdio:'ignore'});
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
  }
  const probe=await get('/api/isolation-probe');
  assert.equal(probe.status,200);
  assert.deepEqual(await probe.json(),{status:'fixture_only',marker:'STALLIGHT_ADMIN_ISOLATION_A00_06_SERVER'});
  assert.equal((await get('/api/admin/v1/members')).status,404);
  console.log('PASS production admin unavailable page, preview denial, synthetic probe and absent private API');
} finally {
  if(!stopped){ const exited=once(child,'exit');child.kill();await exited; }
}
