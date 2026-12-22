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
  const b = await load(B, 'candidate-first');
  const owner = await login(b);
  await b.pullOwnerEvents(owner, () => {}, 3);
  const initial = await snapshot(b);
  const server0 = await cloud(b);
  assert.equal(initial.ids.length, 850);
  assert.deepEqual(initial.ids, server0.map(e => e.id).sort());
  const market = (await b.db.markets.toArray()).find(m => m.owner_id === owner);
  assert.ok(market?.id);
  const id = await b.recordEvent('interaction_recorded', { market_id: market.id, type: 'touch' });
  const s0 = await snapshot(b);
  const pending = s0.events.find(e => e.id === id);
  assert.ok(pending && ['pending','local_only'].includes(pending.sync_status));
  assert.equal(pending.actor_id, owner);
  assert.equal(s0.ids.length, 851);
  assert.equal(s0.cursor, initial.cursor);
  assert.equal(s0.revision, initial.revision);
  assert.deepEqual(await cloud(b), server0);
  b.db.close();
  const a = await load(A, 'rollback');
  assert.equal(await login(a), owner);
  assert.deepEqual(await snapshot(a), s0);
  await a.pullOwnerEvents(owner, () => {}, 3);
  const s1 = await snapshot(a);
  assert.deepEqual(s1, s0);
  assert.deepEqual(await cloud(a), server0);
  console.log('PASS RB-01..09 old runtime read/pull preserves 851 IDs, pending payload, cursor and revision');
  a.db.close();
  const b2 = await load(B, 'candidate-return');
  assert.equal(await login(b2), owner);
  assert.deepEqual(await snapshot(b2), s1);
  assert.equal(await b2.pushEvents(owner), 1);
  await b2.pullOwnerEvents(owner, () => {}, 3);
  const s2 = await snapshot(b2);
  assert.deepEqual(s2.ids, s0.ids);
  assert.equal(new Set(s2.ids).size, 851);
  const synced = s2.events.find(e => e.id === id);
  assert.equal(synced.sync_status, 'synced');
  assert.deepEqual(synced.payload, pending.payload);
  assert.deepEqual(s2.events.filter(e => e.id !== id), initial.events);
  assert.equal(s2.revision, s0.revision);
  const server2 = await cloud(b2);
  assert.equal(server2.length, 851);
  assert.deepEqual(server2.filter(e => e.id !== id), server0);
  const uploaded = server2.find(e => e.id === id);
  assert.deepEqual(uploaded.payload, pending.payload);
  assert.equal(s2.cursor, Math.max(...server2.map(e => Date.parse(e.created_at))));
  assert.ok(s2.cursor >= s0.cursor);
  assert.equal(await b2.pushEvents(owner), 0);
  assert.deepEqual(await cloud(b2), server2);
  console.log('PASS RB-10..11 candidate return uploads exactly once; server/local IDs, payload, cursor and revision conserved');
}
try { await main(); } finally {
  for (const app of clients) { await app.supabase.auth.stopAutoRefresh(); app.db.close(); }
  dom.window.close();
  rmSync(tmp, { recursive: true, force: true });
}
process.exit(0);
