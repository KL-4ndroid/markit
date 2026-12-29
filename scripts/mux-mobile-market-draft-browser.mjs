import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const require = createRequire(join(root, 'package.json'));
const { build } = require('esbuild');
assert.ok(process.env.MUX_PLAYWRIGHT_ROOT, 'Set MUX_PLAYWRIGHT_ROOT to an isolated Playwright package');
const { chromium, webkit } = createRequire(join(process.env.MUX_PLAYWRIGHT_ROOT, 'package.json'))('playwright');
const origin = 'https://mux-draft-fixture.invalid';
const draftKey = 'form_autosave_add-market:fixture-owner';
const title = '保留尚未完成的市集草稿？';
const marketName = '草稿保存回歸・合成市集';

const source = [
  "import React, { useState } from 'react';",
  "import { createRoot } from 'react-dom/client';",
  "import { AddMarketForm } from './components/markets/AddMarketForm';",
  "function Fixture() {",
  "  const [open, setOpen] = useState(false);",
  "  return <main><button onClick={() => setOpen(true)}>開啟新增市集</button>",
  "    {open && <AddMarketForm isOpen={open} onClose={() => setOpen(false)} />}",
  "  </main>;",
  "}",
  "createRoot(document.getElementById('root')).render(<Fixture />);",
].join('\n');

const stubs = new Map([
  ['@/lib/role-context', 'export function useRoleContext(){return {roleRefreshState:{isAuthorizationFresh:true,permissions:{isOwner:true}}}}'],
  ['@/lib/db/hooks', 'export async function createMarket(){throw new Error("Unexpected fixture write");}'],
  ['@/lib/supabase/auth-context', 'export function useAuth(){return {user:{id:"fixture-owner"}};}'],
  ['@/lib/sales/photo-evidence-settings', 'export async function loadDefaultSalesPhotoEvidenceRequired(){return false;}'],
  ['@/components/subscription/SubscriptionExperienceProvider',
    'export function useSubscriptionExperience(){return {canRecord:true,isLoading:false};}'],
  ['@/components/markets/MarketTextImportPanel', 'export function MarketTextImportPanel(){return null;}'],
  ['next/navigation', 'export function usePathname(){return "/markets";}'],
]);

const fixtureStubs = {
  name: 'mux-draft-fixture',
  setup(context) {
    context.onResolve({ filter: /.*/ }, args =>
      stubs.has(args.path) ? { path: args.path, namespace: 'draft-fixture' } : undefined);
    context.onLoad({ filter: /.*/, namespace: 'draft-fixture' }, args =>
      ({ contents: stubs.get(args.path), loader: 'js', resolveDir: root }));
  },
};

const temp = mkdtempSync(join(tmpdir(), 'feria-mux-draft-'));
try {
  const bundle = await build({
    stdin: { contents: source, loader: 'tsx', resolveDir: root },
    tsconfig: join(root, 'tsconfig.json'),
    bundle: true,
    write: false,
    platform: 'browser',
    format: 'iife',
    plugins: [fixtureStubs],
    define: { 'process.env': '{}', 'process.env.NODE_ENV': '"production"' },
  });
  const cssPath = join(temp, 'app.css');
  execFileSync(process.execPath, [
    join(root, 'node_modules/tailwindcss/lib/cli.js'), '-c', join(root, 'tailwind.config.ts'),
    '-i', join(root, 'app/globals.css'), '-o', cssPath,
  ], { cwd: root, stdio: 'inherit' });

  const assets = new Map([
    ['/', ['text/html', '<!doctype html><html lang="zh-TW"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script>']],
    ['/app.css', ['text/css', readFileSync(cssPath, 'utf8')]],
    ['/app.js', ['application/javascript', bundle.outputFiles[0].text]],
  ]);

  for (const [engine, driver] of [['chromium', chromium], ['webkit', webkit]]) {
    const browser = await driver.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 320, height: 568 }, isMobile: true, hasTouch: true });
      page.setDefaultTimeout(8000);
      page.on('pageerror', error => console.error(error));
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        const asset = url.origin === origin && assets.get(url.pathname);
        return asset ? route.fulfill({ contentType: asset[0], body: asset[1] }) : route.abort();
      });
      await page.addInitScript(key => {
        const save = Storage.prototype.setItem;
        window.__refuseDraft = true;
        Storage.prototype.setItem = function (name, value) {
          if (name === key && window.__refuseDraft) throw new DOMException('Simulated draft storage failure', 'QuotaExceededError');
          return save.call(this, name, value);
        };
      }, draftKey);

      await page.goto(origin);
      const launch = page.getByRole('button', { name: '開啟新增市集' });
      const name = page.locator('#add-market-name');
      const keepDraft = page.getByRole('button', { name: '保留草稿', exact: true });
      await launch.click();
      await name.fill(marketName);
      await page.getByRole('button', { name: '取消', exact: true }).click();
      const confirmation = page.getByRole('heading', { name: title });
      await confirmation.waitFor();
      await keepDraft.click();
      await page.waitForFunction(() => (
        document.querySelector('[role="alert"]')?.textContent?.includes('草稿未能保留')
        || !document.getElementById('add-market-name')
      ));
      assert.ok(await confirmation.isVisible(), engine + ' failed local save closed the draft');
      assert.equal(await name.inputValue(), marketName);
      assert.equal(await page.evaluate(key => sessionStorage.getItem(key), draftKey), null);
      await page.evaluate(() => { window.__refuseDraft = false; });
      await keepDraft.click();
      await confirmation.waitFor({ state: 'detached' });
      await launch.click();
      await page.waitForFunction(expected => document.getElementById('add-market-name')?.value === expected, marketName);
      console.log('UIUX-B02 market draft PASS ' + engine + ' failure kept input, retry persisted and reopened');
    } finally {
      await browser.close();
    }
  }
} finally {
  rmSync(temp, { recursive: true, force: true });
}
