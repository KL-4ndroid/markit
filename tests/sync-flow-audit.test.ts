import assert from 'node:assert/strict';
import ts from 'typescript';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  acquireSyncLock,
  claimSyncIntervals,
  getSyncLockGeneration,
  hasExecutedInitialSyncFlag,
  isSyncLockActive,
  markInitialSyncExecuted,
  releaseSyncLock,
  resetInitialSyncFlag,
  setActiveSyncIdentity,
} from '../lib/sync/sync-runtime-state';

type TestFn = () => Promise<void> | void;

const tests: Array<{ name: string; fn: TestFn }> = [];

function runTest(name: string, fn: TestFn): void {
  tests.push({ name, fn });
}

const projectRoot = join(__dirname, '..');
const useSyncPath = join(projectRoot, 'hooks/useSync.ts');
const syncDir = join(projectRoot, 'lib/sync');

function readSource(path: string): string {
  return readFileSync(path, 'utf-8');
}

function readSyncSources(): string {
  const paths = [useSyncPath];

  if (existsSync(syncDir)) {
    for (const entry of readdirSync(syncDir)) {
      if (entry.endsWith('.ts') || entry.endsWith('.tsx')) {
        paths.push(join(syncDir, entry));
      }
    }
  }

  return paths.map(path => `\n/* ${path} */\n${readSource(path)}`).join('\n');
}

function findFunctionBody(source: string, functionName: string): string {
  const parsed = ts.createSourceFile('sync-audit.ts', source, ts.ScriptTarget.Latest, true);
  const matches = parsed.statements.filter(
    (node): node is ts.FunctionDeclaration =>
      ts.isFunctionDeclaration(node) && node.name?.text === functionName && !!node.body,
  );
  assert.equal(matches.length, 1, `Expected exactly one function body for ${functionName}`);
  return matches[0].body!.getText(parsed);
}

function assertBefore(source: string, earlier: string, later: string): void {
  const earlierIndex = source.indexOf(earlier);
  const laterIndex = source.indexOf(later);
  assert.ok(earlierIndex >= 0, `Expected to find ${earlier}`);
  assert.ok(laterIndex >= 0, `Expected to find ${later}`);
  assert.ok(earlierIndex < laterIndex, `Expected ${earlier} to appear before ${later}`);
}

const hookSource = readSource(useSyncPath);
const syncSources = readSyncSources();

runTest('function body extraction ignores default parameter object literals', () => {
  assert.equal(findFunctionBody('async function fixture(deps = {}) { await work(); }', 'fixture'), '{ await work(); }');
});

runTest('useSync keeps push before pull in the main sync cycle', () => {
  assert.match(hookSource, /import \{ pushEvents \} from ['"]@\/lib\/sync\/sync-push-service['"]/);
  assert.doesNotMatch(hookSource, /from ['"]@\/lib\/sync\/event-sync-service['"]/);
  assertBefore(hookSource, 'await pushEvents(user.id', 'await pullAllEvents(user.id');
  assert.match(hookSource, /\.where\(['"]sync_status['"]\)[\s\S]*\.anyOf\(\[['"]pending['"],\s*['"]local_only['"]\]\)/);
});

runTest('useSync callback tracks infoLevel used by pull routing', () => {
  assert.match(hookSource, /const effectiveInfoLevel = roleInfoLevel \?\? 3/);
  assert.match(hookSource, /await pullAllEvents\(user\.id,[\s\S]*effectiveInfoLevel, assertActive, depsRef\.current\?\.ownerPull\)/);
  assert.match(
    hookSource,
    /\}, \[enabled,\s*isConfigured,\s*user,\s*accessToken,\s*effectiveInfoLevel,\s*syncIdentity\]\);/
  );
});

runTest('useSync does not keep an unused replayEvents helper', () => {
  assert.doesNotMatch(hookSource, /async function replayEvents\(/);
  assert.doesNotMatch(hookSource, /await replayEvents\(/);
});

runTest('sync runtime state service owns global state and lock contracts', () => {
  const acquireBody = findFunctionBody(syncSources, 'acquireSyncLock');
  const resetBody = findFunctionBody(syncSources, 'resetSyncRuntimeState');

  assert.match(hookSource, /export \{ resetInitialSyncFlag,\s*SyncStatus \} from ['"]@\/lib\/sync\/sync-runtime-state['"]/);
  assert.match(hookSource, /useState<SyncState>\(getGlobalSyncState\(\)\)/);
  assert.match(hookSource, /return subscribeGlobalSyncState\(listener\)/);
  assert.match(hookSource, /if\s*\(!acquireSyncLock\(\)\)/);
  assert.match(hookSource, /releaseSyncLock\(lockGeneration\)[\s\S]*status:\s*SyncStatus\.OFFLINE/);
  assert.match(hookSource, /finally\s*\{[\s\S]*releaseSyncLock\(lockGeneration\)/);
  assert.match(hookSource, /const releaseIntervals = claimSyncIntervals\(syncIdentity\)/);
  assert.match(hookSource, /clearInterval\(intervalId\);\s*releaseIntervals\(\);/);
  assert.match(hookSource, /\[interval, syncIdentity\]/);
  assert.match(hookSource, /getSyncLockGeneration\(\) === lockGeneration/);
  assert.match(hookSource, /if \(active && pendingCount > 0 && currentIdentityRef.current === syncIdentity/);
  assert.match(hookSource, /if\s*\(!hasExecutedInitialSyncFlag\(\)\)/);
  assert.match(hookSource, /markInitialSyncExecuted\(\)/);
  assert.doesNotMatch(hookSource, /let\s+(hasExecutedInitialSync|hasSetupIntervals|isSyncLocked|activeSyncIdentity|globalSyncState)\b/);
  assert.match(syncSources, /export enum SyncStatus/);
  assert.match(acquireBody, /if\s*\(isSyncLocked\)\s*return false/);
  assert.match(acquireBody, /isSyncLocked\s*=\s*true/);
  assert.match(resetBody, /hasExecutedInitialSync\s*=\s*false/);
  assert.match(resetBody, /syncIntervalOwner\s*=\s*null/);
  assert.match(resetBody, /isSyncLocked\s*=\s*false/);
});

runTest('F-01 scheduler lease can restart on cleanup and stale cleanup cannot release a new login', () => {
  const identity = 'fixture:owner';
  resetInitialSyncFlag();
  try {
    assert.equal(claimSyncIntervals(identity), null, 'signed out session must not own a scheduler');
    setActiveSyncIdentity(identity);
    const releaseFirst = claimSyncIntervals(identity);
    assert.ok(releaseFirst);
    assert.equal(claimSyncIntervals(identity), null, 'one scheduler per scope');

    markInitialSyncExecuted();
    releaseFirst();
    const releaseReplacement = claimSyncIntervals(identity);
    assert.ok(releaseReplacement, 'same-session effect restart can schedule again');
    assert.equal(hasExecutedInitialSyncFlag(), true, 'do not duplicate the initial sync');
    releaseFirst();
    assert.equal(claimSyncIntervals(identity), null, 'old cleanup must not release the replacement');

    assert.equal(acquireSyncLock(), true);
    const staleLock = getSyncLockGeneration();
    resetInitialSyncFlag();
    setActiveSyncIdentity(identity);
    assert.equal(hasExecutedInitialSyncFlag(), false, 'same account is still a new login');
    const releaseNewLogin = claimSyncIntervals(identity);
    assert.ok(releaseNewLogin);
    assert.equal(acquireSyncLock(), true);
    assert.notEqual(getSyncLockGeneration(), staleLock);
    releaseSyncLock(staleLock);
    assert.equal(isSyncLockActive(), true, 'stale attempt must not unlock the new attempt');
    releaseReplacement();
    assert.equal(claimSyncIntervals(identity), null, 'old login cleanup must not release the new scheduler');
    releaseNewLogin();
    releaseSyncLock();
  } finally {
    resetInitialSyncFlag();
  }
});

runTest('sync count service preserves local and cloud count contracts', () => {
  const localBody = findFunctionBody(syncSources, 'getLocalPendingCount');
  const cloudBody = findFunctionBody(syncSources, 'getCloudEventCount');

  assert.match(hookSource, /export \{ getLocalPendingCount,\s*getCloudEventCount \} from ['"]@\/lib\/sync\/sync-count-service['"]/);
  assert.match(localBody, /\.where\(['"]sync_status['"]\)[\s\S]*\.anyOf\(\[['"]pending['"],\s*['"]local_only['"]\]\)[\s\S]*\.count\(\)/);
  assert.match(localBody, /catch\s*\{[\s\S]*return 0/);
  assert.match(cloudBody, /\.from\(['"]owner_accessible_events['"]\)[\s\S]*\.select\(['"]id['"],\s*\{\s*count:\s*['"]exact['"],\s*head:\s*true\s*\}\)/);
  assert.doesNotMatch(cloudBody, /market_members|actor_id/);
  assert.match(cloudBody, /const \{ count \}\s*=\s*await query/);
  assert.match(cloudBody, /return count \|\| 0/);
});

runTest('legacy conflict resolution stays sanitized behind useSync re-export', () => {
  const sanitizeBody = findFunctionBody(syncSources, 'sanitizeWritePayload');
  const detectBody = findFunctionBody(syncSources, 'detectAndResolveConflict');
  const marketMergeBody = findFunctionBody(syncSources, 'mergeMarketData');
  const productMergeBody = findFunctionBody(syncSources, 'mergeProductData');

  assert.match(hookSource, /export \{ detectAndResolveConflict \} from ['"]@\/lib\/sync\/sync-conflict-resolution-service['"]/);
  assert.match(sanitizeBody, /if\s*\(infoLevel\s*>=\s*3\)\s*return data as unknown as Record<string, unknown>/);
  assert.match(sanitizeBody, /createPermissionGate\(\{\s*infoLevel,\s*entity:\s*['"]market['"]\s*\}\)[\s\S]*\.sanitizeMarketProjection/);
  assert.match(sanitizeBody, /sanitizeWithLevel\([\s\S]*['"]product['"],\s*infoLevel/);
  assert.match(detectBody, /const remote\s*=\s*sanitizeWritePayload\(/);
  assert.match(detectBody, /await db\.markets\.update\(localData\.id,\s*remote as unknown as Partial<Market>\)/);
  assert.match(detectBody, /await db\.products\.update\(localData\.id,\s*remote as unknown as Partial<Product>\)/);
  assert.match(marketMergeBody, /const sanitizedRemote\s*=\s*sanitizeWritePayload\(/);
  assert.match(marketMergeBody, /totalRevenue:\s*Math\.max\(/);
  assert.match(productMergeBody, /infoLevel\s*>=\s*3[\s\S]*stock:\s*Math\.min\(/);
  assert.match(productMergeBody, /:\s*\{\s*stock:\s*sanitizedRemote\.stock\s*\}/);
});

runTest('pushEvents only uploads current-user or local events and blocks actor mismatches', () => {
  const body = findFunctionBody(syncSources, 'pushEvents');

  assert.match(body, /\.where\(['"]sync_status['"]\)[\s\S]*\.anyOf\(\[['"]pending['"],\s*['"]local_only['"]\]\)/);
  assert.match(body, /event\.actor_id\s*===\s*userId[\s\S]*validEvents\.push\(event\)/);
  assert.match(body, /event\.actor_id\s*===\s*['"]local['"][\s\S]*await bindEventActor\(event\.id!,\s*userId\)/);
  assert.match(body, /event\.actor_id\s*=\s*userId[\s\S]*validEvents\.push\(event\)/);
  assert.match(body, /invalidEvents\.push\(event\)/);
  assert.match(body, /await markEventBlocked\(event\.id!,\s*['"]actor_id_mismatch['"],\s*event\.actor_id\)/);
});

runTest('pushEvents is idempotent and downgrades unpushable writes to local-only', () => {
  const body = findFunctionBody(syncSources, 'pushEvents');

  assert.match(body, /\.from\(['"]events['"]\)[\s\S]*\.select\(['"]id,\s*sync_status['"]\)[\s\S]*\.eq\(['"]id['"],\s*event\.id\)[\s\S]*\.maybeSingle\(\)/);
  const ack = findFunctionBody(syncSources, 'acknowledgeExisting');
  const keep = findFunctionBody(syncSources, 'retainPending');
  assert.match(body, /if\s*\(existing\)\s*\{\s*await acknowledgeExisting\(event\)/);
  assert.match(body, /insertError\.code\s*===\s*['"]23505['"]\)\s*\{\s*await acknowledgeExisting\(event\)/);
  assert.match(ack, /await confirmExistingDeal\(event\)[\s\S]*db\.transaction[\s\S]*sameCloudDeal[\s\S]*await markEventSynced\(event\.id!\)/);
  assert.match(keep, /event\.type !== 'deal_closed'\) return markEventLocalOnly\(event\.id!\)/);
  assert.match(keep, /db\.transaction[\s\S]*sync_status === 'pending' && sameCloudDeal[\s\S]*await markEventLocalOnly\(event\.id!\)/);
  assert.match(body, /insertError\.code\s*===\s*['"]23503['"][\s\S]*events_market_id_fkey[\s\S]*await retainPending\(event\)/);
  assert.match(body, /insertError\.code\s*===\s*['"]42501['"][\s\S]*event\.type\s*===\s*['"]market_created['"][\s\S]*ensureMarketMember\(userId,\s*cloudEvent\.market_id\)/);
  assert.match(body, /insertError\.code\s*===\s*['"]PGRST301['"][\s\S]*insertError\.code\s*===\s*['"]42501['"][\s\S]*policy[\s\S]*await retainPending\(event\)/);
});

runTest('pushEvents market member helper preserves owner membership insert contract', () => {
  const body = findFunctionBody(syncSources, 'ensureMarketMember');

  assert.match(body, /if\s*\(checkError\)\s*\{[\s\S]*return false/);
  assert.match(body, /market_id:\s*marketId/);
  assert.match(body, /user_id:\s*userId/);
  assert.match(body, /role:\s*['"]owner['"]/);
  assert.match(body, /joined_at:\s*new Date\(\)\.toISOString\(\)/);
  assert.match(body, /insertError\.code\s*===\s*['"]23505['"][\s\S]*return true/);
  assert.match(body, /insertError\.code\s*===\s*['"]23503['"][\s\S]*return false/);
});

runTest('pushEvents profile helper preserves profile creation contract', () => {
  const body = findFunctionBody(syncSources, 'ensureUserProfile');

  assert.match(body, /\.from\(['"]profiles['"]\)[\s\S]*\.select\(['"]id['"]\)[\s\S]*\.eq\(['"]id['"],\s*userId\)[\s\S]*\.single\(\)/);
  assert.match(body, /checkError\.code\s*!==\s*['"]PGRST116['"][\s\S]*throw checkError/);
  assert.match(body, /supabase\.auth\.getUser\(\)/);
  assert.match(body, /id:\s*userId/);
  assert.match(body, /email:\s*userData\.user\.email\s*\|\|\s*`\$\{userId\}@local\.app`/);
  assert.match(body, /created_at:\s*new Date\(\)\.toISOString\(\)/);
  assert.match(body, /updated_at:\s*new Date\(\)\.toISOString\(\)/);
  assert.match(body, /insertError\.code\s*===\s*['"]23505['"][\s\S]*return/);
});

runTest('permission sync error policy preserves pause and state cleanup', () => {
  const body = findFunctionBody(syncSources, 'handlePermissionSyncError');

  assert.match(hookSource, /handlePermissionSyncError,[\s\S]*from ['"]@\/lib\/sync\/sync-error-policy['"]/);
  assert.match(hookSource, /await handlePermissionSyncError\(\(\)\s*=>\s*\{/);
  assert.match(hookSource, /kind:\s*['"]permission_blocked['"]/);
  assert.match(hookSource, /kind:\s*['"]unexpected_failure['"]/);
  assert.doesNotMatch(hookSource, /errorMessage:\s*error\.message|userId:\s*user\.id/);
  assert.match(hookSource, /uploadProgress:\s*undefined/);
  assert.match(hookSource, /downloadProgress:\s*undefined/);
  assert.match(body, /const pauseUntil\s*=\s*pauseSyncTemporarily\(\)/);
  assert.match(body, /recordSyncPermissionError\(pauseUntil\)/);
});

runTest('pullAllEvents sends staff sessions to view pull and refuses owner fallback', () => {
  const body = findFunctionBody(syncSources, 'pullAllEvents');

  assert.match(body, /if\s*\(infoLevel\s*<\s*3\)\s*\{/);
  assert.match(body, /await pullEventsFromViews\(userId,\s*onProgress,\s*infoLevel\)/);
  assert.match(body, /throw error/);
  assert.match(body, /await pullOwnerEvents\(userId,\s*onProgress,\s*infoLevel,\s*assertActive,\s*ownerPullDeps\)/);
  assertBefore(body, 'if (infoLevel < 3)', 'await pullOwnerEvents(userId, onProgress, infoLevel, assertActive, ownerPullDeps)');
});

runTest('owner pull uses created_at cursor and owner projection reconciliation', () => {
  const body = findFunctionBody(syncSources, 'pullOwnerEvents');

  assert.match(hookSource, /import \{ pullOwnerEvents, type OwnerPullDeps \} from ['"]@\/lib\/sync\/owner-pull-service['"]/);
  assert.match(body, /await getLastSyncTimestamp\(\)/);
  assert.match(body, /\.gte\(['"]created_at['"],\s*new Date\(cursor\)\.toISOString\(\)\)/);
  assert.match(body, /lastSyncAt === null \? readEventPage\(0, OWNER_EVENT_PAGE_SIZE - 1, null\)/);
  assert.match(body, /if \(start === 0 && firstPage !== undefined\) return firstPage/);
  assert.match(body, /return readEventPage\(start, end, lastSyncAt\)/);
  assert.match(body, /getLatestCloudEventTimestamp\(newEvents\)/);
  assert.match(body, /const hydrationIds\s*=\s*new Set\(marketIds\)/);
  assert.match(body, /hydrationIds\.add\(id\)/);
  assert.match(body, /await batchHydrateMarkets\(hydrationIds,\s*infoLevel,\s*assertActive\)/);
  assertBefore(body, 'await replayOwnerEvents(', 'deps.updateCursor ?? updateLastSyncTimestamp');
  assert.match(body, /cursorResult\.persisted/);
  const cursorBody = findFunctionBody(syncSources, 'getLatestCloudEventTimestamp');
  assert.match(cursorBody, /Number\.isFinite\(timestamp\)/);
  assert.doesNotMatch(cursorBody, /Math\.max\(\.\.\./);
  assert.match(body, /const updateLastSyncTimestamp = bindCursorWriter\(timing\)/);
  const writerBody = findFunctionBody(syncSources, 'bindCursorWriter');
  assert.match(writerBody, /return lastSyncedCreatedAt => writeCursor\(lastSyncedCreatedAt, timing\)/);
  assert.match(body, /await \(deps\.reconcileSyncedProjectionMarkets \?\? reconcileSyncedProjectionMarkets\)\(touchedMarketIds,\s*['"]owner-full['"]\)/);
  assertBefore(body, 'await (deps.reconcileSyncedProjectionMarkets ?? reconcileSyncedProjectionMarkets)', 'deps.updateCursor ?? updateLastSyncTimestamp');
});

runTest('projection reconciliation runner preserves context dry-run policy', () => {
  const body = findFunctionBody(syncSources, 'reconcileSyncedProjectionMarkets');

  assert.match(body, /if\s*\(marketIds\.size\s*===\s*0\)\s*return/);
  assert.match(body, /const dryRun\s*=\s*!shouldAutoRepairForContext\(context\)/);
  assert.match(body, /await reconcileTouchedMarketProjections\(marketIds,\s*\{\s*context,\s*dryRun\s*\}\)/);
  assert.match(body, /result\.skipped\.some\(item\s*=>\s*item\.reason\s*===\s*['"]dry_run['"]\)/);
  assert.match(body, /result\.errors\.length\s*>\s*0/);
  assert.match(body, /console\.warn\(['"]\[useSync\] projection reconciliation skipped:/);
});

runTest('owner market access helper includes member and owner-owned markets', () => {
  const body = findFunctionBody(syncSources, 'getOwnerAccessibleMarketIds');

  assert.match(body, /supabase\.from\(['"]market_members['"]\)\.select\(['"]market_id['"]\)\.eq\(['"]user_id['"],\s*userId\)/);
  assert.match(body, /supabase\.from\(['"]owner_accessible_markets['"]\)\.select\(['"]id['"]\)\.eq\(['"]owner_id['"],\s*userId\)/);
  assert.match(body, /readCloudPages/);
  assert.match(body, /if\s*\(error\)\s*throw error/);
  assert.match(body, /\.range\(start,\s*end\)/);
  assert.match(body, /Array\.from\(new Set\(\[\.\.\.memberIds,\s*\.\.\.ownedIds\]\)\)/);
});

runTest('owner market hydration preserves local-first fetch and sanitized cache writes', () => {
  const body = findFunctionBody(syncSources, 'batchHydrateMarkets');
  const gateBody = findFunctionBody(syncSources, 'marketGateForLevel');

  assert.match(body, /await db\.markets\.bulkGet\(toFetch\)/);
  assert.match(body, /notYetLocal\.push\(marketId\)/);
  assert.match(body, /hydrated\.add\(marketId\)/);
  assert.match(body, /readCloudIdBatches\(notYetLocal/);
  assert.match(body, /\.from\(['"]owner_accessible_markets['"]\)[\s\S]*\.select\(['"]\*['"]\)[\s\S]*\.in\(['"]id['"],\s*ids\)/);
  assert.match(body, /catch\s*\(error\)\s*\{[\s\S]*for\s*\(const id of notYetLocal\)\s*failed\.add\(id\)[\s\S]*return \{ hydrated, missing, failed \}/);
  assert.match(body, /marketRowToLocal\(market\)/);
  assert.match(body, /marketGateForLevel\(infoLevel\)\.sanitizeMarketProjection/);
  assert.match(body, /resetMarketProjectionFields\(/);
  assert.match(body, /await db\.markets\.bulkPut\(localRows\)/);
  assert.match(body, /if\s*\(!foundIds\.has\(id\)\)\s*missing\.add\(id\)/);
  assert.match(gateBody, /createPermissionGate\(\{\s*infoLevel,\s*entity:\s*['"]market['"]\s*\}\)/);
});

runTest('staff pull reads authorized views as a full pull without lastSyncAt filtering', () => {
  const body = findFunctionBody(syncSources, 'pullEventsFromViews');

  assert.match(hookSource, /import \{ pullEventsFromViews \} from ['"]@\/lib\/sync\/staff-pull-service['"]/);
  assert.match(body, /\.from\(['"]staff_accessible_markets['"]\)[\s\S]*\.select\(['"]\*['"]\)/);
  assert.match(body, /\.from\(['"]staff_accessible_products['"]\)[\s\S]*\.select\(['"]\*['"]\)/);
  assert.match(body, /\.from\(['"]staff_accessible_events['"]\)[\s\S]*\.select\(['"]\*['"]\)[\s\S]*\.order\(['"]timestamp['"],\s*\{\s*ascending:\s*true\s*\}\)/);
  assert.doesNotMatch(body, /getLastSyncTimestamp\(\)/);
  assert.doesNotMatch(body, /\.gt\(['"]created_at['"]/);
  assert.match(body, /await syncMarketsToIndexedDB\(marketsData\s*\|\|\s*\[\],\s*userId,\s*infoLevel\)/);
  assert.match(body, /await syncProductsToIndexedDB\(productsData\s*\|\|\s*\[\],\s*userId,\s*infoLevel\)/);
  assert.match(body, /await syncEventsToIndexedDB\(eventsData\s*\|\|\s*\[\],\s*infoLevel\)/);
  assert.match(body, /await reconcileSyncedProjectionMarkets\(touchedMarketIds,\s*infoLevel\s*<\s*3\s*\?\s*['"]staff-view['"]\s*:\s*['"]owner-full['"]\)/);
});

runTest('staff cache writers sanitize data before writing to IndexedDB', () => {
  const marketsBody = findFunctionBody(syncSources, 'syncMarketsToIndexedDB');
  const productsBody = findFunctionBody(syncSources, 'syncProductsToIndexedDB');
  const eventsBody = findFunctionBody(syncSources, 'syncEventsToIndexedDB');

  assert.match(syncSources, /import \{\s*syncEventsToIndexedDB,\s*syncMarketsToIndexedDB,\s*syncProductsToIndexedDB,\s*\} from ['"]@\/lib\/sync\/local-cache-writer['"]/);
  assert.match(marketsBody, /sanitizeWithLevel\(market,\s*['"]market['"],\s*infoLevel\)/);
  assert.match(marketsBody, /resetMarketProjectionFields\(mappedMarket as Market\)/);
  assert.match(marketsBody, /earlyEntryEnabled:\s*mappedMarket\.earlyEntryEnabled\s*\?\?\s*existing\?\.earlyEntryEnabled\s*\?\?\s*false/);
  assert.match(marketsBody, /operatingEndTime:\s*mappedMarket\.operatingEndTime\s*\?\?\s*existing\?\.operatingEndTime/);
  assert.match(productsBody, /sanitizeWithLevel\(product,\s*['"]product['"],\s*infoLevel\)/);
  assert.match(productsBody, /totalSold:\s*0/);
  assert.match(eventsBody, /existing\.sync_status\s*!==\s*['"]synced['"][\s\S]*markEventSynced\(event\.id\)/);
  assert.match(eventsBody, /sanitizeEventsWithLevel\(events,\s*infoLevel\)/);
  assert.match(eventsBody, /preflightStaffEventImport\(localEvent/);
  assert.match(eventsBody, /await sanitizeStaffProjectionsAfterReplay\(localEvent,\s*infoLevel\)/);
});

runTest('staff projection sanitizer preserves post-replay fail-closed behavior', () => {
  const body = findFunctionBody(syncSources, 'sanitizeStaffProjectionsAfterReplay');

  assert.match(syncSources, /import \{ sanitizeStaffProjectionsAfterReplay \} from ['"]@\/lib\/sync\/staff-projection-sanitizer['"]/);
  assert.match(syncSources, /const PROJECTION_EVENT_TYPES\s*=\s*new Set\(\[['"]deal_closed['"],\s*['"]deal_deleted['"]\]\)/);
  assert.match(body, /if\s*\(infoLevel\s*===\s*3\)\s*return/);
  assert.match(body, /if\s*\(!PROJECTION_EVENT_TYPES\.has\(event\.type\)\)\s*return/);
  assert.match(body, /const marketId\s*=\s*getEventMarketId\(event\)/);
  assert.match(body, /createPermissionGate\(\{\s*infoLevel,\s*entity:\s*['"]market['"]\s*\}\)/);
  assert.match(body, /createPermissionGate\(\{\s*infoLevel,\s*entity:\s*['"]stats['"]\s*\}\)/);
  assert.match(body, /await db\.markets\.put\(\{\s*\.\.\.sanitized,\s*id:\s*marketId\s*\} as Market\)/);
  assert.match(body, /await db\.dailyStats\.put\(\{\s*\.\.\.sanitized,\s*id:\s*stat\.id\s*\} as DailyStats\)/);
});

async function main(): Promise<void> {
  let failed = 0;

  for (const test of tests) {
    try {
      await test.fn();
      console.log(`PASS ${test.name}`);
    } catch (error) {
      failed++;
      console.error(`FAIL ${test.name}`);
      console.error(error);
    }
  }

  if (failed > 0) {
    throw new Error(`${failed} sync flow audit tests failed`);
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
