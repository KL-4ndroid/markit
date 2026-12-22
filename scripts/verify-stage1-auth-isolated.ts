// Stage 1 isolated Auth verification entry (workflow d1ea347c).
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const base = process.env.MARKIT_ISO_SUPABASE_URL ?? 'http://127.0.0.1:54321';
function fail(msg: string): never { console.error(`REFUSED: ${msg}`); process.exit(2); }
for (const key of ['ANON_KEY', 'PAID_OWNER_PW', 'SECOND_OWNER_PW', 'FREE_OWNER_PW']) {
  if (!process.env[key]) fail(`missing env ${key} (synthetic isolated credentials required)`);
}
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)) fail('MARKIT_ISO_SUPABASE_URL must be local isolated stack');
async function main() {
  const health = await fetch(`${base}/auth/v1/health`).catch(() => null);
  if (!health?.ok) fail(`isolated stack unreachable at ${base}/auth/v1/health`);
  process.env.NEXT_PUBLIC_SUPABASE_URL = base;
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??= process.env.ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??= process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const tsxBin = process.platform === 'win32' ? join(root, 'node_modules', '.bin', 'tsx.cmd') : join(root, 'node_modules', '.bin', 'tsx');
  const suites: Array<[string, string[]]> = [
    ['G02 auth-lifecycle', ['tests/auth-lifecycle.test.tsx']],
    ['G02 f06-real-auth-hook', ['tests/f06-real-auth-hook.test.tsx']],
    ['G02 f07-login-path', ['tests/f07-login-path.test.tsx']],
    ['G03 h08-pending-after-fault', ['tests/h08-pending-after-fault.test.tsx']],
    ['S2 automatic pending-after retry', ['tests/h08-pending-after-fault.test.tsx', '--auto-retry']],
    ['G04 paid-owner-isolation', ['tests/g04-paid-owner-isolation.test.ts']],
    ['FS03 cursor-persistence-fault', ['tests/fs03-cursor-persistence-fault.test.tsx']],
  ];
  let failed = 0;
  for (const [name, args] of suites) {
    console.log(`\n=== ${name} ===`);
    const result = spawnSync(tsxBin, args, { cwd: root, stdio: 'inherit', shell: process.platform === 'win32', env: process.env });
    if (result.error || result.status !== 0) { failed += 1; console.error(`FAIL ${name} exit=${result.status ?? 'error'}`); }
    else console.log(`PASS ${name}`);
  }
  if (failed > 0) { console.error(`Stage1 isolated verification FAILED (${failed}/${suites.length})`); process.exit(1); }
  console.log(`Stage1 isolated verification PASS (${suites.length}/${suites.length})`);
}
main().catch(e=>{console.error('FAIL',e.message);process.exit(1);});
