// Isolated service-level rollback rehearsal; not a browser/PWA deployment test.
import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';

const A = 'bbfa63f340eccfbab73befad3990dd8a6e640d40';
const B = '3249e1a62193d5e46301f4a0099779b9705afe07';
const root = process.cwd();
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
const url = process.env.MARKIT_ISO_SUPABASE_URL;
assert.equal(process.env.MARKIT_ISO_CONFIRM, 'MARKIT-ISOLATED-LOCAL-V1');
assert.equal(url, 'http://127.0.0.1:54321');
assert.ok(process.env.ANON_KEY && process.env.PAID_OWNER_PW);
process.env.NEXT_PUBLIC_SUPABASE_URL = url;
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = process.env.ANON_KEY;
process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = process.env.ANON_KEY;
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://127.0.0.1:3100' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, sessionStorage: dom.window.sessionStorage, CustomEvent: dom.window.CustomEvent, Event: dom.window.Event });
Object.defineProperty(globalThis, 'navigator', { value: dom.window.navigator, configurable: true });
// Sequential runtime switches are not concurrent browser tabs. Node's native
// BroadcastChannel cannot dispatch against the JSDOM Event constructor.
Object.defineProperty(globalThis, 'BroadcastChannel', { value: undefined, configurable: true });
Object.defineProperty(dom.window, 'indexedDB', { value: globalThis.indexedDB });
Object.defineProperty(dom.window, 'IDBKeyRange', { value: globalThis.IDBKeyRange });
Object.defineProperty(globalThis.indexedDB, 'deleteDatabase', { value: () => { throw new Error('RB: database deletion forbidden'); } });
const tmp = mkdtempSync(join(tmpdir(), 'markit-rb-'));
const require = createRequire(import.meta.url);
const clients = [];
async function load(sha, label) {
  assert.equal(git('rev-parse', sha), sha);
  const lock = git('rev-parse', sha + ':package-lock.json');
  const dir = join(tmp, label);
  mkdirSync(dir);
  const archive = join(tmp, label + '.tar');
  execFileSync('git', ['archive', '--format=tar', '-o', archive, sha], { cwd: root });
  execFileSync('tar', ['-xf', archive, '-C', dir]);
  if (lock === git('rev-parse', 'HEAD:package-lock.json')) {
    symlinkSync(resolve(root, 'node_modules'), join(dir, 'node_modules'), 'dir');
  } else {
    // Install the archived version's exact dependencies before loading its runtime.
    execFileSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: dir, stdio: 'inherit', env: { ...process.env, SERVICE_ROLE_KEY: '', JWT_SECRET: '', POSTGRES_PASSWORD: '', MARKIT_ISO_DB_PASSWORD: '', PAID_OWNER_PW: '', FREE_OWNER_PW: '', SECOND_OWNER_PW: '', STAFF_PW: '', ANON_KEY: '', AUTH_ADMIN_PASSWORD: '', AUTHENTICATOR_PASSWORD: '' } });
  }
  console.log('RB dependency lock ' + label + ' ' + lock);
  const entry = join(dir, 'rb-entry.ts');
  writeFileSync(entry, "export { db } from './lib/db';\nexport { recordEvent } from './lib/db/events';\nexport { supabase } from './lib/supabase/client';\nexport { pullOwnerEvents } from './lib/sync/owner-pull-service';\nexport { pushEvents } from './lib/sync/sync-push-service';\nexport { getLastSyncTimestamp } from './lib/sync/sync-cursor-service';\n");
  const outfile = join(dir, 'rb-runtime.cjs');
  await build({ absWorkingDir: dir, entryPoints: [entry], outfile, bundle: true, platform: 'node', format: 'cjs', packages: 'external', tsconfig: join(dir, 'tsconfig.json'), logLevel: 'warning' });
  const app = require(outfile);
  clients.push(app);
  console.log('RB loaded ' + label + ' ' + sha);
  return app;
}
async function login(app) {
  const { data, error } = await app.supabase.auth.signInWithPassword({ email: 'paid-owner@local.test', password: process.env.PAID_OWNER_PW });
  assert.ifError(error);
  assert.ok(data.user?.id);
  await app.supabase.auth.stopAutoRefresh();
  await app.db.open();
  return data.user.id;
}
async function snapshot(app) {
  const events = (await app.db.events.toArray()).sort((a,b) => a.id.localeCompare(b.id));
  const settings = await app.db.settings.toCollection().first();
  const cursor = await app.getLastSyncTimestamp();
  assert.equal(cursor, settings?.lastSyncAt);
  assert.ok(Number.isFinite(cursor) && cursor > 0);
  assert.ok(settings?.ownerReplayRevision);
  return { events, ids: events.map(e => e.id), cursor, revision: settings.ownerReplayRevision };
}
async function cloud(app) {
  const { data, error } = await app.supabase.from('events').select('id,payload,created_at').order('id').limit(1000);
  assert.ifError(error);
  assert.ok(Array.isArray(data));
  return data;
}
async function main() {
  const phase=process.argv[2];
  assert.ok(['baseline','installed','installed-cold','restored'].includes(phase));
  const app=await load(git('rev-parse','HEAD'),phase);
  const owner=await login(app);
  await app.pullOwnerEvents(owner,()=>{},3);
  const before=await snapshot(app);
  const server=await cloud(app);
  assert.deepEqual(before.ids,server.map(e=>e.id).sort());
  const statePath=process.argv[3];
  const fs=await import('node:fs');
  if(phase==='baseline') fs.writeFileSync(statePath,JSON.stringify({before,server}));
  else {
    const prior=JSON.parse(fs.readFileSync(statePath,'utf8'));
    if(phase==='installed-cold') {
      const id=prior.newId;
      assert.ok(id);
      assert.deepEqual(before,{...prior.before,events:prior.before.events.map(e=>e.id===id?{...e,payload:{...e.payload,marketId:e.payload.market_id}}:e)});
      fs.writeFileSync(statePath,JSON.stringify({before,server}));
    } else assert.deepEqual(before,prior.before);
    assert.deepEqual(server,prior.server);
  }
  if(phase==='installed'){
    const market=(await app.db.markets.toArray()).find(m=>m.owner_id===owner);
    assert.ok(market?.id);
    const id=await app.recordEvent('interaction_recorded',{market_id:market.id,type:'touch'});
    assert.equal(await app.pushEvents(owner),1);
    await app.pullOwnerEvents(owner,()=>{},3);
    const after=await snapshot(app);
    const remote=await cloud(app);
    assert.deepEqual(after.ids,[...before.ids,id].sort());
    assert.deepEqual(after.ids,remote.map(e=>e.id).sort());
    assert.deepEqual(after.events.filter(e=>e.id!==id),before.events);
    assert.deepEqual(remote.filter(e=>e.id!==id),server);
    assert.deepEqual(after.events.find(e=>e.id===id).payload,remote.find(e=>e.id===id).payload);
    assert.equal(after.events.find(e=>e.id===id).sync_status,'synced');
    assert.equal(await app.pushEvents(owner),0);
    fs.writeFileSync(statePath,JSON.stringify({before:after,server:remote,newId:id}));
  }
  console.log('PASS RCA06 APP '+phase+' authenticated current runtime pull/write/replay');
}
try { await main(); } finally {
  for (const app of clients) { await app.supabase.auth.stopAutoRefresh(); app.db.close(); }
  dom.window.close();
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(0);
