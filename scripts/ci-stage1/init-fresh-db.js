// MARKIT Stage 1 isolated fresh DB initializer (D6C semantics).
// Fail-closed: only runs against an explicitly confirmed isolated DB.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Client } = require('pg');

function fail(msg) { console.error('REFUSED: ' + msg); process.exit(2); }
function arg(name) { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : undefined; }
const repo = arg('--repo');
const mode = arg('--mode');
const authMigrationsDir = arg('--auth-migrations');
const apply = process.argv.includes('--apply');
if (!repo) fail('--repo is required');
if (mode !== 'bare' && mode !== 'supabase-local') fail('--mode must be bare|supabase-local');
if (process.env.MARKIT_ISO_CONFIRM !== 'MARKIT-ISOLATED-LOCAL-V1') fail('MARKIT_ISO_CONFIRM must be MARKIT-ISOLATED-LOCAL-V1');
const db = {
  host: process.env.MARKIT_ISO_DB_HOST,
  port: Number(process.env.MARKIT_ISO_DB_PORT),
  database: process.env.MARKIT_ISO_DB_NAME,
  user: process.env.MARKIT_ISO_DB_USER,
  password: process.env.MARKIT_ISO_DB_PASSWORD || undefined,
};
if (!db.host || !db.port || !db.database || !db.user) fail('MARKIT_ISO_DB_HOST/PORT/NAME/USER are required (no defaults)');
if (!['127.0.0.1', 'localhost', 'postgres', 'db'].includes(db.host)) fail('DB host must be isolated local/container host: ' + db.host);

const migrationsDir = path.join(repo, 'supabase', 'migrations');
const all = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();
const num = f => { const m = f.match(/^(\d{3})_/); return m ? Number(m[1]) : null; };
const head = all.filter(f => num(f) !== null && num(f) <= 20);
const staff = all.filter(f => f === '20240220_staff_system_simple.sql');
const tail = all.filter(f => num(f) !== null && num(f) >= 21 && num(f) <= 99);
const ordered = [...head, ...staff, ...tail];
if (!ordered.length) fail('no migrations found in ' + migrationsDir);
console.log('plan mode=' + mode + ' apply=' + apply + ' migrations=' + ordered.length);
ordered.forEach((f, i) => console.log(String(i + 1).padStart(3, '0') + ' ' + f));
if (!apply) { console.log('dry-run only; pass --apply to execute'); process.exit(0); }

const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
async function runSql(client, label, sql) {
  console.log('>> ' + label);
  try { await client.query(sql); }
  catch (e) {
    if (/view column|cannot change.*view|42P16/i.test(String(e.message) + ' ' + (e.code || ''))) {
      console.log('view column conflict; dropping public views and retrying ' + label);
      const views = await client.query("SELECT viewname FROM pg_views WHERE schemaname='public'");
      for (const v of views.rows) await client.query('DROP VIEW IF EXISTS public."' + v.viewname.replace(/"/g, '""') + '" CASCADE');
      await client.query(sql);
    } else throw e;
  }
}
async function runFile(client, label, file, transform) {
  let sql = fs.readFileSync(file, 'utf8');
  if (transform) sql = transform(sql);
  await runSql(client, label, sql);
  return sql;
}

async function main() {
  const client = new Client(db);
  await client.connect();
  try {
    const id = (await client.query('SELECT current_database() AS db, current_user AS usr, inet_server_port() AS port')).rows[0];
    if (id.db !== db.database || id.usr !== db.user || Number(id.port) !== db.port) fail('connection identity mismatch: ' + JSON.stringify(id));
    const marker = await client.query("SELECT to_regclass('markit_isolation.marker') AS reg");
    if (marker.rows[0].reg) fail('markit_isolation.marker exists; refusing re-init');
    const pub = await client.query("SELECT count(*)::int AS n FROM pg_tables WHERE schemaname='public'");
    if (pub.rows[0].n > 0) fail('public schema is not empty (' + pub.rows[0].n + ' tables); refusing');
    await client.query('CREATE SCHEMA IF NOT EXISTS markit_isolation');
    await client.query('CREATE TABLE IF NOT EXISTS markit_isolation.migration_ledger (filename text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())');
    if (mode === 'bare') {
      await runFile(client, '00-shim.sql', path.join(__dirname, '00-shim.sql'));
      await client.query('SET search_path TO public, extensions');
      const authUsers = await client.query("SELECT to_regclass('auth.users') AS reg");
      if (!authUsers.rows[0].reg) {
        if (!authMigrationsDir) fail('auth.users missing and --auth-migrations not provided');
        const files = fs.readdirSync(authMigrationsDir).filter(f => f.endsWith('.sql')).sort();
        for (const f of files) await runFile(client, 'auth/' + f, path.join(authMigrationsDir, f), s => s.replace(/\{\{\s*index\s+\.Options\s+"Namespace"\s*\}\}/g, 'auth'));
      }
    } else {
      await client.query('SET search_path TO public, extensions');
    }
    for (const f of ordered) {
      const n = num(f);
      if (n === 34) {
        const compat = path.join(repo, 'supabase', 'bootstrap', 'quick_test_database_compat_sync_status_columns.sql');
        if (fs.existsSync(compat)) await runFile(client, 'bootstrap/quick_test_database_compat_sync_status_columns.sql', compat);
      }
      if (n === 41) {
        await runSql(client, 'operator shim text_eq_boolean', [
          'CREATE OR REPLACE FUNCTION public.text_eq_boolean(text, boolean) RETURNS boolean LANGUAGE sql IMMUTABLE AS $$ SELECT CASE lower($1) WHEN ''true'' THEN $2 WHEN ''false'' THEN NOT $2 ELSE false END $$;',
          'DROP OPERATOR IF EXISTS = (text, boolean);',
          'CREATE OPERATOR = (LEFTARG = text, RIGHTARG = boolean, FUNCTION = public.text_eq_boolean);',
        ].join('\n'));
      }
      if (n === 85) await runFile(client, 'shim-085.sql', path.join(__dirname, 'shim-085.sql'));
      const sql = await runFile(client, f, path.join(migrationsDir, f));
      await client.query('INSERT INTO markit_isolation.migration_ledger(filename, sha256) VALUES ($1,$2) ON CONFLICT (filename) DO UPDATE SET sha256=EXCLUDED.sha256, applied_at=now()', [f, sha256(sql)]);
    }
    await client.query('CREATE TABLE IF NOT EXISTS markit_isolation.marker (id int PRIMARY KEY CHECK (id=1), mode text NOT NULL, migrations int NOT NULL, created_at timestamptz NOT NULL DEFAULT now())');
    await client.query('INSERT INTO markit_isolation.marker(id, mode, migrations) VALUES (1,$1,$2)', [mode, ordered.length]);
    const stats = (await client.query("SELECT (SELECT count(*)::int FROM pg_tables WHERE schemaname='public') AS tables, (SELECT count(*)::int FROM pg_views WHERE schemaname='public') AS views, (SELECT count(*)::int FROM pg_policies WHERE schemaname='public') AS policies")).rows[0];
    console.log('DONE tables=' + stats.tables + ' views=' + stats.views + ' policies=' + stats.policies + ' migrations=' + ordered.length);
  } finally { await client.end(); }
}
main().catch(e => { console.error('FAIL init-fresh-db', e.message); process.exit(1); });
