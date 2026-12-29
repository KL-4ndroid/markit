import assert from 'node:assert/strict';
import {
  acquireSyncLock, canRetainOwnerView, claimSyncIntervals, getActiveSyncIdentity,
  getGlobalSyncState, getSyncLockGeneration, hasExecutedInitialSyncFlag,
  markInitialSyncExecuted, reconcileSyncIdentity, resetInitialSyncFlag,
  SyncStatus, updateGlobalState,
} from '@/lib/sync/sync-runtime-state';

const owner = 'a:owner';
function loaded() {
  resetInitialSyncFlag();
  reconcileSyncIdentity(owner, null);
  markInitialSyncExecuted();
  updateGlobalState(previous => ({ ...previous, status: SyncStatus.SUCCESS, lastSyncAt: 123, pendingCount: 2 }));
}

try {
  resetInitialSyncFlag();
  reconcileSyncIdentity(owner, null);
  assert.equal(canRetainOwnerView(owner), false);
  assert.equal(reconcileSyncIdentity(null, owner), 'reset', 'a cold session still has to complete sync');

  loaded();
  assert.ok(claimSyncIntervals(owner));
  assert.ok(acquireSyncLock());
  const generation = getSyncLockGeneration();
  updateGlobalState(s => ({ ...s, status: SyncStatus.SYNCING }));
  assert.equal(reconcileSyncIdentity(null, owner), 'suspended');
  assert.notEqual(getSyncLockGeneration(), generation);
  assert.equal(getActiveSyncIdentity(), null);
  assert.equal(claimSyncIntervals(owner), null);
  assert.equal(getGlobalSyncState().status, SyncStatus.IDLE);
  assert.equal(canRetainOwnerView(owner), true);
  assert.equal(canRetainOwnerView('a:staff'), false);
  assert.equal(canRetainOwnerView('b:owner'), false);
  assert.equal(reconcileSyncIdentity(null, owner), 'unchanged');
  assert.equal(reconcileSyncIdentity(owner, null), 'resumed');
  assert.equal(getGlobalSyncState().lastSyncAt, 123);
  assert.equal(getGlobalSyncState().pendingCount, 2);
  assert.equal(hasExecutedInitialSyncFlag(), true);
  assert.ok(claimSyncIntervals(owner));
  assert.equal(claimSyncIntervals(owner), null);

  for (const next of [null, 'a:staff', 'b:owner']) {
    loaded();
    reconcileSyncIdentity(null, owner);
    assert.equal(reconcileSyncIdentity(next, null), 'reset');
    assert.equal(canRetainOwnerView(owner), false);
    assert.equal(getGlobalSyncState().lastSyncAt, null);
    assert.equal(hasExecutedInitialSyncFlag(), false);
  }
  loaded();
  reconcileSyncIdentity(null, owner);
  resetInitialSyncFlag();
  assert.equal(reconcileSyncIdentity(owner, null), 'reset');
  assert.equal(canRetainOwnerView(owner), false, 'same account after logout starts cold');
  console.log('PASS owner resume, cold start, pending data, stale attempt, logout and role isolation');
} finally {
  resetInitialSyncFlag();
}
