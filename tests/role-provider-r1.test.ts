import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

type TestFn = () => void;

const tests: Array<{ name: string; fn: TestFn }> = [];

function runTest(name: string, fn: TestFn): void {
  tests.push({ name, fn });
}

const projectRoot = join(__dirname, '..');

function readProjectFile(path: string): string {
  return readFileSync(join(projectRoot, path), 'utf8');
}

const roleContextSource = readProjectFile('lib/role-context.tsx');
const userRoleHookSource = readProjectFile('hooks/useUserRole.ts');
const layoutSource = readProjectFile('app/layout.tsx');
const roleGuardSource = readProjectFile('components/auth/RoleGuard.tsx');
const syncContextSource = readProjectFile('lib/sync-context.tsx');
const topNavigationSource = readProjectFile('components/TopNavigation.tsx');
const bottomNavigationSource = readProjectFile('components/BottomNavigation.tsx');
const staffModeNoticeSource = readProjectFile('components/staff/StaffModeNotice.tsx');
const roleStatusBannerSource = readProjectFile('components/auth/RoleStatusBanner.tsx');
const initialSyncDialogSource = readProjectFile('components/sync/InitialSyncDialog.tsx');
const accountSwitcherSource = readProjectFile('components/account/AccountSwitcher.tsx');
const databaseRecoveryPanelSource = readProjectFile('components/common/DatabaseRecoveryPanel.tsx');
const staffStatusMonitorSource = readProjectFile('hooks/useStaffStatusMonitor.ts');
const settlementReportPageSource = readProjectFile('components/reports/settlement/SettlementReportScreen.tsx');
const homePageSource = readProjectFile('app/page.tsx');
const marketsPageSource = readProjectFile('app/markets/page.tsx');
const productsPageSource = readProjectFile('app/products/page.tsx');
const analyticsPageSource = readProjectFile('app/analytics/page.tsx');
const settingsPageSource = readProjectFile('app/settings/page.tsx');
const recoveryPageSource = readProjectFile('app/recovery/page.tsx');
const roleRefreshPlanSource = readProjectFile('docs/FORM_DRAFT_AND_ROLE_REFRESH_STABILITY_PLAN_2026_07_03.md');

console.log('\n=== RoleProvider R1/R2/R3/R4 guardrails ===');

runTest('RoleProvider owns the shared role refresh state without direct data access', () => {
  assert.match(roleContextSource, /'use client'/);
  assert.match(roleContextSource, /import \{ useUserRole, type UserRole \}/);
  assert.match(roleContextSource, /import \{ useAuth \}/);
  assert.match(roleContextSource, /deriveRoleRefreshState/);
  assert.match(roleContextSource, /const roleState = useUserRole\(\)/);
  assert.match(roleContextSource, /hasUsablePreviousRoleRef/);
  assert.match(roleContextSource, /trackedUserIdRef\.current !== userId/);
  assert.match(roleContextSource, /roleState\.resolvedUserId === userId/);
  assert.match(roleContextSource, /!isResolvedForCurrentUser/);
  assert.match(roleContextSource, /userRole: userId \? roleState\.userRole : null/);
  assert.match(roleContextSource, /<RoleContext\.Provider value=\{contextValue\}>/);
  assert.doesNotMatch(roleContextSource, /\.from\(|staff_relationships|localStorage|sessionStorage|indexedDB|Dexie|db\./i);
});

runTest('layout places RoleProvider between AuthProvider and SyncProvider', () => {
  const authIndex = layoutSource.indexOf('<AuthProvider>');
  const roleIndex = layoutSource.indexOf('<RoleProvider>');
  const syncIndex = layoutSource.indexOf('<SyncProvider>');
  const appChromeIndex = layoutSource.indexOf('<AppChrome>{children}</AppChrome>');

  assert.ok(authIndex > 0, 'AuthProvider must exist');
  assert.ok(roleIndex > authIndex, 'RoleProvider must be under AuthProvider');
  assert.ok(syncIndex > roleIndex, 'SyncProvider must be under RoleProvider');
  assert.ok(appChromeIndex > syncIndex, 'AppChrome must remain under SyncProvider');
});

runTest('R2 and R3 replace RoleGuard and SyncProvider consumers', () => {
  assert.match(roleGuardSource, /useRoleContext\(\)/);
  assert.match(roleGuardSource, /roleRefreshState\.shouldShowBlockingFallback/);
  assert.doesNotMatch(roleGuardSource, /useUserRole\(\)/);
  assert.match(syncContextSource, /useRoleContext\(\)/);
  assert.match(syncContextSource, /roleRefreshState\.syncInfoLevel/);
  assert.match(syncContextSource, /roleRefreshState\.stage === ['"]ready['"]/);
  assert.doesNotMatch(syncContextSource, /useUserRole\(\)/);
});

runTest('display, navigation, and recovery consumers use the shared role context', () => {
  for (const source of [
    topNavigationSource,
    bottomNavigationSource,
    staffModeNoticeSource,
    roleStatusBannerSource,
  ]) {
    assert.match(source, /useRoleContext\(\)/);
    assert.doesNotMatch(source, /useUserRole\(\)/);
  }

  assert.match(bottomNavigationSource, /roleReady:\s*roleRefreshState\.isAuthorizationFresh/);
  assert.match(bottomNavigationSource, /getAppNavigationItems/);
  assert.doesNotMatch(bottomNavigationSource, /shouldMountProtectedChildren/);
  assert.match(databaseRecoveryPanelSource, /useRoleContext\(\)/);
  assert.doesNotMatch(databaseRecoveryPanelSource, /useUserRole\(\)/);
});

runTest('initial sync and sensitive monitors use the shared role context', () => {
  assert.match(initialSyncDialogSource, /useRoleContext\(\)/);
  assert.match(initialSyncDialogSource, /const isRoleReady = roleRefreshState\.stage === ['"]ready['"]/);
  assert.match(initialSyncDialogSource, /resolveRoleMode\(userRole\)/);
  assert.match(initialSyncDialogSource, /const isEligible = Boolean\(user && isConfigured && isRoleReady\)/);
  assert.match(initialSyncDialogSource, /const showDialog = isEligible && isOpen && !view\.succeeded/);
  assert.match(initialSyncDialogSource, /open=\{showDialog && !isSuppressed\}/);
  assert.doesNotMatch(initialSyncDialogSource, /useUserRole\(\)/);

  assert.doesNotMatch(accountSwitcherSource, /useUserRole\(\)/);
  assert.doesNotMatch(accountSwitcherSource, /getCurrentDatabaseInfo/);
  assert.match(staffStatusMonitorSource, /useRoleContext\(\)/);
  assert.doesNotMatch(staffStatusMonitorSource, /useUserRole\(\)/);
  assert.match(databaseRecoveryPanelSource, /useRoleContext\(\)/);
});

runTest('R4c migrates settlement report and list pages with fail-closed data scope', () => {
  assert.match(settlementReportPageSource, /useRoleContext\(\)/);
  assert.match(settlementReportPageSource, /const isRoleReady = roleRefreshState\.stage === ['"]ready['"]/);
  assert.match(settlementReportPageSource, /isOwner:\s*isRoleReady && roleRefreshState\.permissions\.isOwner/);
  assert.match(settlementReportPageSource, /const hasOwnerReportRole =\s*isRoleReady &&/);
  assert.match(settlementReportPageSource, /settlementView\.canReadMarkets/);
  assert.match(settlementReportPageSource, /if \(!isRoleReady\)/);
  assert.doesNotMatch(settlementReportPageSource, /useUserRole\(\)/);

  for (const source of [marketsPageSource, productsPageSource]) {
    assert.match(source, /useRoleContext\(\)/);
    assert.match(source, /const isRoleReady = roleRefreshState\.stage === ['"]ready['"]/);
    assert.match(source, /const ROLE_NOT_READY_OWNER_ID = ['"]__role_not_ready__['"]/);
    assert.match(source, /ownerId:\s*scopedOwnerId/);
    assert.match(source, /if \(!canLoadScopedData \|\| dbStatus === null\)/);
    assert.doesNotMatch(source, /useUserRole\(\)/);
  }

  assert.match(marketsPageSource, /const currentOwnerId = isRoleReady \? \(isStaffMode \? userRole\.ownerId : user\?\.id\) : undefined/);
  assert.match(marketsPageSource, /if \(!isRoleReady \|\| !currentOwnerId\)/);
  assert.match(marketsPageSource, /initializeDatabaseSafely\(\{\s*profile:\s*isStaffMode \? ['"]staff_scoped['"] : ['"]owner_full['"]/);

  assert.match(productsPageSource, /const effectiveOwnerId = isRoleReady \? \(isStaffMode \? userRole\.ownerId : user\?\.id\) : undefined/);
  assert.match(productsPageSource, /if \(!isRoleReady \|\| !effectiveOwnerId\)/);
  assert.match(productsPageSource, /isOwner:\s*isRoleReady && roleRefreshState\.permissions\.isOwner/);
  assert.match(productsPageSource, /initializeDatabaseSafely\(\{\s*profile:\s*isStaffMode \? ['"]staff_scoped['"] : ['"]owner_full['"]/);

  for (const source of [
    homePageSource,
    analyticsPageSource,
    settingsPageSource,
    recoveryPageSource,
  ]) {
    assert.match(source, /useRoleContext\(\)/);
    assert.doesNotMatch(source, /useUserRole\(\)/);
  }
});

runTest('dashboard uses the shared role snapshot without broad local reads', () => {
  assert.match(roleRefreshPlanSource, /### Slice R4c-3A: Dashboard Inventory and Static Guardrails/);
  assert.match(homePageSource, /useRoleContext\(\)/);
  assert.doesNotMatch(homePageSource, /useUserRole\(\)/);
  assert.match(homePageSource, /const currentOwnerId = isStaff \? userRole\.ownerId : user\?\.id/);
  assert.match(homePageSource, /DASHBOARD_ROLE_NOT_READY_OWNER_ID/);
  assert.match(homePageSource, /ownerId:\s*scopedOwnerId/);
  assert.match(homePageSource, /buildTodayViewModel\(allMarkets, now\)/);
  assert.doesNotMatch(homePageSource, /useMonthlyStats\(/);
  assert.match(homePageSource, /useSyncContext\(\)/);
  assert.doesNotMatch(homePageSource, /\bsignOut\s*\(/);
});

runTest('role snapshots are bound to the authenticated user before protected UI mounts', () => {
  assert.match(userRoleHookSource, /const \[resolvedUserId, setResolvedUserId\]/);
  assert.match(userRoleHookSource, /setResolvedUserId\(requestUserId\)/);
  assert.match(userRoleHookSource, /setResolvedUserId\(null\)/);
  assert.match(userRoleHookSource, /resolvedUserId,/);
  assert.match(
    roleContextSource,
    /isLoading: roleState\.isLoading \|\| \(userId !== null && !isResolvedForCurrentUser\)/,
  );
});

runTest('all production role consumers stay behind RoleProvider', () => {
  const productionSources = [
    homePageSource,
    analyticsPageSource,
    settingsPageSource,
    recoveryPageSource,
    staffStatusMonitorSource,
    databaseRecoveryPanelSource,
  ];

  for (const source of productionSources) {
    assert.match(source, /useRoleContext\(\)/);
    assert.doesNotMatch(source, /useUserRole\(\)/);
  }

  assert.match(homePageSource, /ownerId:\s*scopedOwnerId|ownerId:\s*dashboardOwnerId/);
  assert.match(homePageSource, /useMarketsQuery\(\{[\s\S]*?ownerId:\s*scopedOwnerId/);
  assert.match(homePageSource, /useHomePhotoReminders\(\{[\s\S]*?canRead: canAnalyze && roleRefreshState\.stage === 'ready' && roleRefreshState\.shouldMountProtectedChildren/);
  assert.doesNotMatch(homePageSource, /useMonthlyStats\(currentOwnerId\)/);
});

function main(): void {
  let failed = 0;

  for (const test of tests) {
    try {
      test.fn();
      console.log(`PASS ${test.name}`);
    } catch (error) {
      failed++;
      console.error(`FAIL ${test.name}`);
      console.error(error);
    }
  }

  if (failed > 0) {
    throw new Error(`${failed} RoleProvider R1/R2/R3/R4 tests failed`);
  }
}

main();

// The rendered container sets the native inert attribute independently of React's prop handling.
assert.match(roleGuardSource, /const isAuthorizationFresh = roleRefreshState\.isAuthorizationFresh/);
assert.match(roleGuardSource, /toggleAttribute\('inert', !isAuthorizationFresh\)/);
assert.match(roleGuardSource, /ref=\{setProtectedContainer\}/);
assert.match(roleGuardSource, /aria-busy=\{!isAuthorizationFresh \|\| undefined\}/);
