import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout } from 'node:timers/promises';
import pg from 'pg';
const { Pool } = pg;

const image = 'postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9';
const db = 'admin_fixture_db';

function docker(args: string[], input?: string, extraEnv?: Record<string, string>) {
  return spawnSync('docker', args, {
    encoding: 'utf8', input, env: { ...process.env, ...extraEnv }, timeout: 20_000,
  });
}

export async function openRehearsalDb() {
  assert.ok(!process.env.DOCKER_HOST && !process.env.DOCKER_CONTEXT);
  assert.equal(docker(['context', 'show']).stdout?.trim(), 'desktop-linux');
  assert.equal(docker(['version', '--format', '{{.Server.Os}}']).stdout?.trim(), 'linux');
  const name = 'stallight-permission-mvp-' + randomUUID().slice(0, 12);
  const password = randomBytes(32).toString('hex');
  const started = docker(['run', '--pull=never', '--rm', '--detach', '--name', name,
    '--publish', '127.0.0.1::5432', '-e', 'POSTGRES_PASSWORD', '-e', 'POSTGRES_DB', image], undefined,
  { POSTGRES_PASSWORD: randomBytes(32).toString('hex'), POSTGRES_DB: db });
  if (started.status !== 0) throw Error('無法啟動隔離 PostgreSQL');
  let pool: InstanceType<typeof Pool> | undefined;
  const close = async () => {
    try { await pool?.end(); }
    finally {
      if (docker(['stop', '--time', '3', name]).status !== 0) throw Error('請確認本機演練容器已停止');
    }
  };
  try {
    const address = docker(['port', name, '5432/tcp']).stdout.trim();
    assert.match(address, /^127\.0\.0\.1:\d+$/);
    for (let attempt = 0; attempt < 40; attempt++) {
      if (docker(['exec', name, 'pg_isready', '-q', '-h', '127.0.0.1', '-U', 'postgres', '-d', db]).status === 0) break;
      if (attempt === 39) throw Error('隔離 PostgreSQL 未就緒');
      await setTimeout(300);
    }
    const sqlFiles = [
      'CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN; ' +
      'CREATE TABLE public.profiles(id uuid PRIMARY KEY); ' +
      'CREATE TABLE public.staff_relationships(owner_id uuid,staff_id uuid,status text);',
      readFileSync(new URL('../../../supabase/migrations/063_add_subscription_accounts.sql', import.meta.url), 'utf8'),
      readFileSync(new URL('./member-mvp.sql', import.meta.url), 'utf8'),
      `CREATE ROLE mvp_rehearsal_login LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB PASSWORD '${password}';` +
      'GRANT mvp_browser TO mvp_rehearsal_login WITH INHERIT TRUE, SET FALSE, ADMIN FALSE;',
    ];
    for (const [index, sql] of sqlFiles.entries()) {
      const result = docker(['exec', '-i', name, 'psql', '-Xq', '-v', 'ON_ERROR_STOP=1',
        '-v', 'VERBOSITY=verbose', '-U', 'postgres', '-d', db], sql);
      if (result.status !== 0) {
        const state = result.stderr?.match(/ERROR:\s+(\w{5}):/)?.[1] ?? 'unknown';
        throw Error(`隔離資料庫設定失敗（階段 ${index + 1}，SQLSTATE ${state}）`);
      }
    }
    pool = new Pool({
      host: '127.0.0.1', port: Number(address.split(':')[1]), database: db,
      user: 'mvp_rehearsal_login', password, max: 3, connectionTimeoutMillis: 2500,
      statement_timeout: 2500, query_timeout: 3500,
    });
    await pool.query('SELECT 1');
    return { pool, close };
  } catch (error) {
    await close();
    throw error;
  }
}
