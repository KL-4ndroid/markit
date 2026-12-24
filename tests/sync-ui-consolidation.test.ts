import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

const appChrome = read('components/AppChrome.tsx');
const overlayHost = read('components/global-overlays/GlobalOverlayHost.tsx');
const indicator = read('components/common/SyncStatusIndicator.tsx');
const recordStatus = read('components/common/RecordSyncStatus.tsx');
const syncContext = read('lib/sync-context.tsx');

assert.match(appChrome, /<GlobalOverlayHost \/>/);
assert.match(overlayHost, /InitialSyncDialog/);
assert.doesNotMatch(appChrome, /SyncProgressManager/);
assert.doesNotMatch(indicator, /showLargeDialog|fixed inset-0|SyncProgressDialog/);
assert.doesNotMatch(indicator, /console\.(log|debug|info)/);
assert.doesNotMatch(indicator, /恢復連線後會再次同步/);
assert.match(recordStatus, /min-h-11 min-w-11/);
assert.match(recordStatus, /aria-haspopup="dialog"/);
assert.match(recordStatus, /<span>\{presentation\.label\}<\/span>/);
assert.match(recordStatus, /心得、現金草稿與照片/);
assert.doesNotMatch(recordStatus, /onMouseEnter|onMouseLeave/);
assert.match(syncContext, /const contextValue = useMemo<SyncContextType>/);
assert.match(syncContext, /\[infoLevel, isDataSanitized, syncState\]/);

console.log('PASS consolidated non-blocking sync UI');

const ownerGate = read('components/sync/InitialOwnerSyncGate.tsx');
assert.match(appChrome, /<InitialOwnerSyncGate><RecurringOperationsMaterializationGate/);
assert.match(appChrome, /<InitialOwnerSyncGate showStatus><SubscriptionSurfaceGate>/);
assert.match(ownerGate, /hasCompletedCurrentIdentitySync/);
assert.match(ownerGate, /<HomeLoadingState/);
assert.doesNotMatch(ownerGate, /InitialSyncContent|歷史資料尚未完整/, 'background must be skeleton only, dialog owns loading copy');

// Render the actual failure component, not merely its state shape.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { InitialSyncContent } from '../components/sync/InitialSyncContent';
import { SyncStatus } from '../lib/sync/sync-runtime-state';
const html = renderToStaticMarkup(createElement(InitialSyncContent, {
  input: { status: SyncStatus.ERROR, pendingCount: 0, isOnline: true, isTakingLonger: false },
  failureDetails: { code: 'sync.failure.lower-repair-history', lastCompletedPhase: 'owner.history-field-metadata', failedPhase: 'owner.lower-repair',
    phaseMs: { 'owner.history-expected': 0.01, 'owner.history-mismatch': 0.01, 'owner.event-page': 19127 },
    phaseCounts: { 'owner.history-expected': [783], 'owner.history-mismatch': [2], 'owner.history-unsynced': [0], 'owner.event-page': [500,283,0] },
    failedSubphases: ['owner.history-mismatch','owner.history-invariant','owner.lower-repair'] }
}));
assert.match(html, /owner.history-expected: 783/);
assert.match(html, /owner.history-mismatch: 2/);
assert.match(html, /owner.history-unsynced: 0/);
assert.match(html, /owner.event-page: 500, 283, 0/);
assert.match(html, /owner.event-page: 19127 ms/);
assert.doesNotMatch(html, /owner.history-expected: 0 ms/);
assert.match(html, /owner.history-invariant/);
console.log('PASS rendered sync diagnostics separate counts, duration and failed subphases');
