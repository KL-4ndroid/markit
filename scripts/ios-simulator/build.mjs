// Disposable Debug simulator only. The normal generator keeps all release checks.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { drive } from './driver.mjs';
import { installFixture } from './fixture.mjs';
import { accountFixture } from './synthetic-account.mjs';

const ci = process.env;
if (process.platform !== 'darwin' || ci.RUNNER_ARCH !== 'X64' || ci.GITHUB_ACTIONS !== 'true' ||
    ci.GITHUB_REPOSITORY !== 'KL-4ndroid/markit' || ci.GITHUB_REF !== 'refs/heads/codex/ios-native-probe' ||
    ci.GITHUB_EVENT_NAME !== 'push' || ci.GITHUB_WORKSPACE !== process.cwd() ||
    ['ios', 'out'].some(path => existsSync(path)) ||
    readdirSync('.').some(path => path.startsWith('.env') && path !== '.env.example') ||
    Object.keys(ci).some(k => /^(NEXT_PUBLIC_|SUPABASE_|IOS_|CAPACITOR_|VERCEL_|FERIA_)/.test(k))) {
  throw Error('isolated_simulator_checkout_required');
}

const env = {
  PATH: ci.PATH, HOME: ci.HOME, TMPDIR: ci.TMPDIR, LANG: 'en_US.UTF-8', CI: 'true',
  NEXT_TELEMETRY_DISABLED: '1', IOS_APP_ID: 'dev.fixture.markit',
  NEXT_PUBLIC_API_BASE_URL: 'https://mobile-api.invalid',
  NEXT_PUBLIC_APP_WEB_ORIGIN: 'https://markit-web.invalid',
  NEXT_PUBLIC_SUPABASE_URL: 'https://markit-auth.invalid',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'sb_publishable_OFFLINE_FIXTURE_ONLY',
};
for (const args of [
  ['scripts/build-mobile.mjs', '--require-api-base'],
  ['scripts/verify-mobile-static-output.mjs'],
  ['scripts/verify-admin-isolation.mjs', 'mobile'],
  ['scripts/smoke-mobile-static-output.mjs'],
  ['node_modules/@capacitor/cli/bin/capacitor', 'add', 'ios', '--packagemanager', 'SPM'],
  ['scripts/configure-ios-media.mjs', '--apply'],
  ['scripts/configure-ios-navigation.mjs', '--apply'],
  ['scripts/configure-ios-media.mjs', '--check'],
  ['scripts/configure-ios-navigation.mjs', '--check'],
  ['scripts/verify-ios-copy.mjs'],
]) execFileSync(process.execPath, args, { env, stdio: 'inherit' });

const require = createRequire(import.meta.url);
const { resolveServerAccountCapabilities } = require('../../lib/subscription/account-capability-server.ts');
const account = await accountFixture(resolveServerAccountCapabilities);
const source = '(' + installFixture.toString() + ')(' + JSON.stringify(account) + ');window.__markitStep=' + drive.toString() + ';';
if (source.includes('__name(')) throw Error('unexpected_transformation');
const injected = readFileSync(new URL('./Probe.swift.txt', import.meta.url), 'utf8')
  .replace('__FIXTURE_SOURCE__', Buffer.from(source).toString('base64'));
const path = 'ios/App/App/FeriaBridgeViewController.swift';
const controller = readFileSync(path, 'utf8');
const anchor = '    override func router()';
if (controller.split(anchor).length !== 2) throw Error('unexpected_controller');
writeFileSync(path, '#if !targetEnvironment(simulator) || !DEBUG\n#error("Simulator Debug only")\n#endif\nimport WebKit\n'
  + controller.replace(anchor, injected + '\n' + anchor));
