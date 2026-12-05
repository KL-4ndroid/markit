import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const origin = 'http://127.0.0.1:3196';
const root = fileURLToPath(new URL('../', import.meta.url));
const next = fileURLToPath(new URL('../node_modules/next/dist/bin/next', import.meta.url));
const server = spawn(process.execPath, [next, 'start', '-H', '127.0.0.1', '-p', '3196'], {
  cwd: root, stdio: 'inherit', env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1', ADMIN_RUNTIME_ENABLED: '0' },
});

const request = (path, method = 'GET') => fetch(origin + path, {
  method, redirect: 'manual', signal: AbortSignal.timeout(1500),
});

try {
  let entry;
  for (let attempt = 0; attempt < 60; attempt++) {
    assert.equal(server.exitCode, null, 'Product Web server exited');
    entry = await request('/admin').catch(() => null);
    if (entry) break;
    await delay(400);
  }
  assert.ok(entry, 'Product Web server did not respond');
  assert.equal(entry.status, 503);
  assert.equal(entry.headers.get('cache-control'), 'no-store');
  assert.equal(entry.headers.get('set-cookie'), null);
  assert.match(entry.headers.get('content-security-policy') ?? '', /^default-src 'none'/);
  assert.match((await request('/')).headers.get('content-security-policy') ?? '', /^base-uri 'self'/);
  assert.match(await entry.text(), /管理後台目前尚未開放/);
  assert.equal((await request('/admin', 'HEAD')).status, 503);
  assert.equal((await request('/admin', 'POST')).status, 503);
  assert.equal((await request('/api/admin/v1/auth', 'POST')).status, 404);
  assert.equal((await request('/api/admin/v1/member-access/commit', 'POST')).status, 404);
  console.log('PASS original product host admin entry is closed and admin write APIs are absent');
} finally {
  server.kill();
}
