import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const { build } = createRequire(join(root, 'package.json'))('esbuild');
assert.ok(process.env.MUX_PLAYWRIGHT_ROOT);
const { chromium, webkit } = createRequire(join(process.env.MUX_PLAYWRIGHT_ROOT, 'package.json'))('playwright');
const temp = mkdtempSync(join(tmpdir(), 'mux-settings-'));
const source = `
import React from 'react';
import {createRoot} from 'react-dom/client';
import {Users} from 'lucide-react';
import {SettingsPageShell} from './components/settings/SettingsPageShell';
import {StaffManagement} from './components/settings/StaffManagement';
import {AccountSyncPanel} from './components/settings/AccountSyncPanel';
import {InteractionSettingsPanel} from './components/settings/InteractionSettingsPanel';
import SettingsPage from './app/settings/page';
const root=createRoot(document.getElementById('root'));
window.fixture={writes:0,staff:false,allowed:true,simulation:false,shifts:[],surface:'team',canAnalyze:true,signOutMode:'pending',cacheClears:0,logouts:0};
if(PerformanceObserver.supportedEntryTypes.includes('layout-shift')){
 const observer=new PerformanceObserver(list=>window.fixture.shifts.push(...list.getEntries().filter(e=>!e.hadRecentInput).map(e=>({value:e.value,time:e.startTime}))));
 observer.observe({type:'layout-shift'});
}
window.renderFixture=patch=>{
 const f=Object.assign(window.fixture,patch);
 if(f.surface==='index')root.render(<SettingsPage/>);
 else if(f.surface==='account')root.render(<SettingsPageShell title="帳號與同步" description="查看同步狀態。" icon={Users} isStaff={false}><AccountSyncPanel/><InteractionSettingsPanel/></SettingsPageShell>);
 else root.render(<SettingsPageShell title="團隊與權限" description="管理團隊成員與角色。" icon={Users} isStaff={false} backHref="/settings"><StaffManagement teamFeatureAllowed={f.allowed} managerWorkflowAllowed={f.allowed} simulationActive={f.simulation}/></SettingsPageShell>);
};
window.renderFixture({});`;
const rejectWrite = `()=>{window.fixture.writes++;throw Error('fixture must not write');}`;
const stubs = {
  'next/link': `import React from 'react'; export default ({href,children,...props})=>React.createElement('a',{href,...props},children);`,
  'next/dynamic': `export default ()=>()=>null;`,
  '@/lib/supabase/auth-context': `import {guardedAuthenticatedCacheReset} from './lib/sync/authenticated-cache-reset-guard';
    import {acquireSyncLock,releaseSyncLock,isSyncLockActive} from './lib/sync/sync-runtime-state';
    const user={id:'fixture-owner',email:'${'long-account-address-'.repeat(4)}@example.invalid'};
    export class AuthenticatedCacheResetBlockedError extends Error {constructor(result){super('fixture blocked signout');this.result=result;}}
    const signOut=async options=>{
      if(options?.forceDiscardLocalChanges)(${rejectWrite})();
      const mode=window.fixture.signOutMode;
      if(mode==='reconnect'||mode==='transient'){
        acquireSyncLock();
        window.releaseFixtureSync=()=>releaseSyncLock();
      }
      const getReport=async()=>{
        const busy=isSyncLockActive(), pending=mode==='pending';
        return {isClean:!busy&&!pending,pendingEventCount:pending?1:0,unfinishedSyncQueueCount:0,
          pendingSalesPhotoEvidenceCreationCount:0,pendingSalesPhotoEvidencePayloadCount:0,
          pendingProductCoverPhotoUploadCount:0,pendingProductCoverPhotoPayloadCount:0,
          blockingReasonCodes:busy?['sync_locked']:pending?['offline','local_pending_events']:[]};
      };
      try{
        const result=await guardedAuthenticatedCacheReset({scope:'full',reason:'manual_signout',userId:user.id,allowSyncAttempt:true},{
          getReport,push:${rejectWrite},reset:async()=>{window.fixture.cacheClears++;},
          ...(mode==='transient'?{waitForIdle:async()=>false}:{}),
        });
        if(result.decision==='blocked')throw new AuthenticatedCacheResetBlockedError(result);
        window.fixture.logouts++;
      }finally{releaseSyncLock();}
    };
    export const useAuth=()=>({user,signOut,isConfigured:true});`,
  '@/lib/sync/local-pending-write-report': `export const getLocalPendingWriteReport=${rejectWrite};`,
  '@/lib/sync/sync-push-service': `export const pushEvents=${rejectWrite};`,
  '@/lib/db/clear-user-data': `export const resetAuthenticatedCache=${rejectWrite};`,
  '@/lib/supabase/client': `export const supabase={rpc:${rejectWrite}};`,
  '@/lib/role-context': `export const useRoleContext=()=>({isStaff:window.fixture.staff,userRole:{staffRole:'viewer'}});`,
  '@/components/subscription/SubscriptionExperienceProvider': `export const useSubscriptionExperience=()=>({tier:'free',canAnalyze:window.fixture.canAnalyze});`,
  '@/components/subscription/SubscriptionSimulationPanel': `export const SubscriptionSimulationPanel=()=>null;`,
  '@/components/settings/CashDraftList': `export const CashDraftList=()=>null;`,
  '@/components/settings/InteractionSetupWizard': `export const InteractionSetupWizard=()=>null;`,
  '@/hooks/useSync': `export {SyncStatus} from './lib/sync/sync-runtime-state';`,
  '@/lib/sync-context': `export const useSyncContext=()=>({status:'offline',isOnline:false,pendingCount:1,lastSyncAt:null,error:null,sync:${rejectWrite}});`,
  '@/lib/interaction-buttons-store': `export const getInteractionButtons=()=>[1,2,3].map(id=>({id,label:'超長測試互動名稱'.repeat(5),emoji:'☀'})); export const isInteractionSetupComplete=()=>true,resetInteractionButtons=${rejectWrite};`,
  '@/lib/supabase/staff': `export const getMyStaffMembers=()=>new Promise(resolve=>window.releaseMembers=()=>resolve([{id:'fixture-member',relationship_id:'fixture-link',email:'member@example.invalid',role:'operator',status:'active',joined_at:'2026-12-01',permissions:{can_view:true}}])); export const inviteStaff=${rejectWrite},removeStaff=${rejectWrite},restoreStaffRelationship=${rejectWrite},updateStaffRole=${rejectWrite};`,
  '@/lib/supabase/staff-invitations': `export const getMyInvitations=async()=>[]; export const createInvitation=${rejectWrite},deleteInvitation=${rejectWrite}; export const generateInvitationUrl=()=>'',formatRemainingTime=()=>'';`,
};

function cls(entries) {
  let maximum = 0, total = 0, first = -Infinity, last = -Infinity;
  for (const { value, time } of entries) {
    if (time - last >= 1000 || time - first >= 5000) { total = 0; first = time; }
    total += value;
    last = time;
    maximum = Math.max(maximum, total);
  }
  return maximum;
}

try {
  const bundle = await build({
    stdin: { contents: source, resolveDir: root, loader: 'tsx' },
    bundle: true, write: false, platform: 'browser', format: 'iife', jsx: 'automatic',
    tsconfig: join(root, 'tsconfig.json'),
    define: { 'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_TEST_TOOLS_ENABLED': '"0"', 'process.env.NEXT_PUBLIC_FINANCIAL_REVIEWS_ENABLED': '"false"' },
    plugins: [{ name: 'settings-fixture', setup(builder) {
      builder.onResolve({ filter: /.*/ }, args => Object.hasOwn(stubs, args.path) ? { path: args.path, namespace: 'fixture' } : undefined);
      builder.onLoad({ filter: /.*/, namespace: 'fixture' }, args => ({ contents: stubs[args.path], loader: 'js', resolveDir: root }));
    } }],
  });
  const css = join(temp, 'app.css');
  execFileSync(process.execPath, [join(root, 'node_modules/tailwindcss/lib/cli.js'), '-c', join(root, 'tailwind.config.ts'), '-i', join(root, 'app/globals.css'), '-o', css], { cwd: root, stdio: 'inherit' });
  const assets = {
    '/': { contentType: 'text/html', body: '<!doctype html><html lang="zh-TW"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/app.css"><div id="root"></div><script src="/app.js"></script>' },
    '/app.css': { contentType: 'text/css', body: readFileSync(css, 'utf8') },
    '/app.js': { contentType: 'application/javascript', body: bundle.outputFiles[0].text },
  };
  for (const [engine, driver] of [['chromium', chromium], ['webkit', webkit]]) {
    const browser = await driver.launch();
    try {
      for (const [width, height] of [[390, 844], [320, 568], [844, 390]]) {
        const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
        try {
          const errors = [];
          page.setDefaultTimeout(8000);
          page.on('pageerror', error => errors.push(error.message));
          await page.route('**/*', route => {
            const url = new URL(route.request().url());
            return url.origin === 'https://mux-settings.invalid' && assets[url.pathname] ? route.fulfill(assets[url.pathname]) : route.abort();
          });
          await page.goto('https://mux-settings.invalid/');
          await page.waitForFunction(() => typeof window.releaseMembers === 'function').catch(error => {
            throw new Error(`Team fixture did not initialize: ${errors.join(', ')}`, { cause: error });
          });
          const invite = page.getByRole('button', { name: 'Email 邀請', exact: true });
          await invite.waitFor();
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const before = await invite.boundingBox();
          const marker = await invite.elementHandle();
          await page.evaluate(() => { window.fixture.shifts.length = 0; window.releaseMembers(); });
          const edit = page.getByRole('button', { name: '修改 member@example.invalid 的角色' });
          await edit.waitFor().catch(error => {
            throw new Error(`Member did not render: ${errors.join(', ')}`, { cause: error });
          });
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          const after = await invite.boundingBox();
          const measuredCls = engine === 'chromium' ? cls(await page.evaluate(() => window.fixture.shifts)) : null;
          console.log(JSON.stringify({ engine, width, height, actionShiftY: after.y - before.y, cls: measuredCls }));
          assert.ok(Math.abs(after.y - before.y) <= 1, 'loading members must keep primary controls in place');
          assert.ok(await invite.evaluate((element, original) => element === original, marker), 'primary action remains mounted');
          if (measuredCls !== null) assert.ok(measuredCls <= 0.1, 'team member load CLS must stay within budget');

          if (width === 320) await page.evaluate(() => { document.documentElement.style.fontSize = '32px'; });
          await invite.press('Enter');
          const invitation = page.getByRole('dialog', { name: '邀請員工', exact: true });
          await invitation.waitFor({ state: 'attached' });
          const email = invitation.getByRole('textbox', { name: '員工 Email' });
          const send = invitation.getByRole('button', { name: '確認邀請' });
          await email.fill('incorrect');
          assert.ok(await email.evaluate(element => element.validity.typeMismatch));
          await email.press('Enter');
          assert.equal(await page.evaluate(() => window.fixture.writes), 0);
          await email.fill('new-member@example.invalid');
          assert.equal(await send.isEnabled(), true);
          const panel = invitation.locator('.mobile-dialog-fit-panel');
          const panelBounds = await panel.boundingBox();
          assert.ok(panelBounds && panelBounds.x >= -1 && panelBounds.y >= -1 && panelBounds.x + panelBounds.width <= width + 1 && panelBounds.y + panelBounds.height <= height + 1);
          assert.ok(await panel.evaluate(element => element.scrollWidth <= element.clientWidth + 1));
          await page.keyboard.press('Escape');
          await invitation.waitFor({ state: 'detached' });
          await page.waitForFunction(() => document.activeElement?.textContent.trim() === 'Email 邀請');

          await edit.press('Enter');
          const role = page.getByRole('dialog', { name: '修改員工角色' });
          const operator = role.getByRole('radio', { name: /出攤助手/ });
          const manager = role.getByRole('radio', { name: /管理員/ });
          const save = role.getByRole('button', { name: '儲存角色' });
          assert.equal(await operator.isChecked(), true);
          assert.equal(await save.isEnabled(), false);
          await operator.press('ArrowDown');
          assert.equal(await manager.isChecked(), true);
          assert.equal(await save.isEnabled(), true);
          await role.getByRole('button', { name: '取消' }).click();
          await role.waitFor({ state: 'detached' });

          await page.getByRole('button', { name: /移除員工 member/ }).press('Enter');
          const remove = page.getByRole('dialog', { name: '移除這位員工？' });
          await remove.getByRole('button', { name: '取消' }).click();
          await remove.waitFor({ state: 'detached' });
          await page.evaluate(() => window.renderFixture({ allowed: false }));
          await page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent.trim() === 'Email 邀請' && button.disabled));
          assert.equal(await edit.isEnabled(), false);
          await page.evaluate(() => window.renderFixture({ allowed: true, simulation: true }));
          await page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.getAttribute('aria-label')?.startsWith('移除員工') && button.disabled));
          assert.equal(await edit.isEnabled(), false);
          assert.equal(await invite.isEnabled(), false);

          await page.evaluate(() => window.renderFixture({ surface: 'index', staff: true }));
          await page.getByRole('heading', { name: '更多' }).waitFor();
          assert.equal(await page.locator('a[href="/settings/team"]').count(), 1);
          assert.equal(await page.locator('a[href="/settings/sales"]').count(), 0);
          assert.equal(await page.locator('a[href="/settings/data"]').count(), 0);
          assert.equal(await page.locator('a[href="/subscription"]').count(), 1);
          const account = page.getByText(/long-account-address/).first();
          assert.ok(await account.evaluate(element => element.scrollWidth <= element.clientWidth + 1));
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
          await page.evaluate(() => window.renderFixture({ staff: false, canAnalyze: false }));
          await page.locator('a[href="/settings/sales"]').waitFor();
          assert.equal(await page.locator('a[href="/settings/team"]').count(), 0);

          await page.evaluate(() => window.renderFixture({ surface: 'account' }));
          await page.getByRole('heading', { name: '紀錄同步' }).waitFor();
          await page.getByRole('button', { name: '登出', exact: true }).press('Enter');
          const signOut = page.getByRole('dialog', { name: '仍有資料尚未同步' });
          const force = signOut.getByRole('button', { name: '捨棄並登出' });
          assert.equal(await force.isEnabled(), false);
          await signOut.getByRole('textbox', { name: /請輸入「登出」/ }).fill('登出');
          assert.equal(await force.isEnabled(), true);
          await signOut.getByRole('button', { name: '取消' }).click();
          await signOut.waitFor({ state: 'detached' });
          await page.evaluate(() => window.renderFixture({ signOutMode: 'transient' }));
          await page.getByRole('button', { name: '登出', exact: true }).press('Enter');
          await page.getByRole('alert').filter({ hasText: '正在同步。請等同步完成後，再按登出。' }).waitFor();
          assert.equal(await page.getByRole('button', { name: '捨棄並登出' }).count(), 0);
          assert.equal(await page.evaluate(() => window.fixture.cacheClears), 0);

          await page.evaluate(() => {
            window.releaseFixtureSync = undefined;
            window.renderFixture({ signOutMode: 'reconnect' });
          });
          await page.getByRole('button', { name: '登出', exact: true }).press('Enter');
          await page.waitForFunction(() => typeof window.releaseFixtureSync === 'function');
          assert.equal(await page.evaluate(() => window.fixture.cacheClears), 0);
          await page.evaluate(() => window.releaseFixtureSync());
          await page.waitForFunction(() => window.fixture.logouts === 1);
          assert.equal(await page.evaluate(() => window.fixture.cacheClears), 1);
          assert.equal(await page.getByRole('alert').filter({ hasText: '正在同步。請等同步完成後，再按登出。' }).count(), 0);

          await page.getByRole('button', { name: '重置', exact: true }).press('Enter');
          const reset = page.getByRole('dialog', { name: '重置互動記錄設定？' });
          await reset.getByRole('button', { name: '取消' }).click();
          await reset.waitFor({ state: 'detached' });
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
          assert.equal(await page.evaluate(() => window.fixture.writes), 0, 'opening, editing and cancelling are read only');
          assert.deepEqual(errors, []);
          console.log(`MUX-07/08 settings PASS ${engine}/${width}x${height}`);
        } finally { await page.close(); }
      }
    } finally { await browser.close(); }
  }
} finally { rmSync(temp, { recursive: true, force: true }); }
