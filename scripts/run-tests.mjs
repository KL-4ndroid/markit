import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const projectRoot = join(__dirname, '..');
const manifestPath = join(__dirname, 'test-files.txt');
const tsxBin = process.platform === 'win32'
  ? join(projectRoot, 'node_modules', '.bin', 'tsx.cmd')
  : join(projectRoot, 'node_modules', '.bin', 'tsx');

const testFiles = readFileSync(manifestPath, 'utf8')
  .split(/\r?\n/)
  .map(line => line.trim())
  .filter(line => line.length > 0 && !line.startsWith('#'))
  .map(line => line.replace(/^tsx\s+/, ''));

// D11: isolated integration tests remain mandatory release gates, but
// cannot run in the secret-free Web quality job.
const isolatedTests = new Set([
  'tests/auth-lifecycle.test.tsx',
  'tests/f06-real-auth-hook.test.tsx',
  'tests/f07-login-path.test.tsx',
]);
const isolatedOnly = process.argv.includes('--stage1-isolated');
for (const file of isolatedTests) {
  if (!testFiles.includes(file)) throw new Error('Missing isolated test: ' + file);
}
if (!isolatedOnly) {
  console.log('D11 RELEASE GATE PENDING: isolated auth tests require a separate loopback fixture run; general CI is not release approval.');
}
for (const testFile of testFiles) {
  if (isolatedTests.has(testFile) !== isolatedOnly) continue;
  const env = [
    'tests/apple-b04.test.ts',
    'tests/app-api-server-mutation-client.test.ts',
    'tests/subscription-price-foundation-authenticated-smoke.test.ts',
    'tests/subscription-simulation.test.ts',
    'tests/subscription-write-access.test.ts',
    'tests/native-reconciliation-foundation.test.ts',
  ].includes(testFile)
    ? {
        ...process.env,
        NODE_OPTIONS: [process.env.NODE_OPTIONS, '--conditions=react-server']
          .filter(Boolean)
          .join(' '),
      }
    : process.env;
  const result = spawnSync(tsxBin, [testFile], {
    cwd: projectRoot,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env,
  });

  if (result.error) {
    console.error(result.error);
    process.exit(1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
