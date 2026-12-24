import { clearSyncPause } from '@/lib/sync/sync-permission-pause-service';

export enum SyncStatus {
  IDLE = 'idle',
  SYNCING = 'syncing',
  SUCCESS = 'success',
  ERROR = 'error',
  OFFLINE = 'offline',
}

import type { SyncPhase } from './sync-phase-timing';
export interface SyncFailureDetails { code: SyncPhase; lastCompletedPhase: SyncPhase | null; failedPhase: SyncPhase | null; phaseMs?: Partial<Record<SyncPhase, number>>; phaseCounts?: Partial<Record<SyncPhase, number[]>>; failedSubphases?: SyncPhase[]; }

export interface SyncState {
  failureDetails?: SyncFailureDetails;
  status: SyncStatus;
  lastSyncAt: number | null;
  pendingCount: number;
  error: string | null;
  uploadProgress?: { current: number; total: number; currentItem?: string };
  downloadProgress?: { current: number; total: number; currentItem?: string; phase?: 'incremental' | 'replaying' };
}

let hasExecutedInitialSync = false;
let syncIntervalOwner: symbol | null = null;
let isSyncLocked = false;
let syncLockGeneration = 0;
let activeSyncIdentity: string | null = null;

let globalSyncState: SyncState = {
  status: SyncStatus.IDLE,
  lastSyncAt: null,
  pendingCount: 0,
  error: null,
  uploadProgress: undefined,
  downloadProgress: undefined,
};

const globalStateListeners = new Set<(state: SyncState) => void>();

export function getGlobalSyncState(): SyncState {
  return globalSyncState;
}

export function subscribeGlobalSyncState(listener: (state: SyncState) => void): () => void {
  globalStateListeners.add(listener);
  return () => {
    globalStateListeners.delete(listener);
  };
}

export function updateGlobalState(updater: (prev: SyncState) => SyncState): void {
  globalSyncState = updater(globalSyncState);
  globalStateListeners.forEach(listener => listener(globalSyncState));
}

export function resetSyncRuntimeState(): void {
  hasExecutedInitialSync = false;
  syncIntervalOwner = null;
  isSyncLocked = false;
  syncLockGeneration++;
  updateGlobalState(() => ({
    status: SyncStatus.IDLE,
    lastSyncAt: null,
    pendingCount: 0,
    error: null,
    uploadProgress: undefined,
    downloadProgress: undefined,
  }));
}

export function resetInitialSyncFlag(): void {
  activeSyncIdentity = null;
  resetSyncRuntimeState();
  clearSyncPause();
}

export function getActiveSyncIdentity(): string | null {
  return activeSyncIdentity;
}

export function setActiveSyncIdentity(syncIdentity: string | null): void {
  activeSyncIdentity = syncIdentity;
}

export function acquireSyncLock(): boolean {
  if (isSyncLocked) return false;
  syncLockGeneration++;
  isSyncLocked = true;
  return true;
}

export function getSyncLockGeneration(): number {
  return syncLockGeneration;
}

export function releaseSyncLock(generation = syncLockGeneration): void {
  if (generation !== syncLockGeneration) return;
  isSyncLocked = false;
}

export function isSyncLockActive(): boolean {
  return isSyncLocked;
}

// Manual sign-out can wait briefly for a reconnect sync that already owns the lock.
export async function waitForSyncIdle(timeoutMs = 2500): Promise<boolean> {
  const identity = getActiveSyncIdentity();
  const deadline = Date.now() + timeoutMs;
  while (isSyncLockActive() && getActiveSyncIdentity() === identity && Date.now() < deadline) {
    await new Promise<void>(resolve => setTimeout(resolve, Math.min(50, Math.max(0, deadline - Date.now()))));
  }
  return !isSyncLockActive() && getActiveSyncIdentity() === identity;
}

// The specific effect instance owns the scheduler. Old cleanup cannot release a new lease.
export function claimSyncIntervals(identity: string): (() => void) | null {
  if (activeSyncIdentity !== identity || syncIntervalOwner !== null) return null;
  const owner = Symbol();
  syncIntervalOwner = owner;
  return () => {
    if (syncIntervalOwner === owner) syncIntervalOwner = null;
  };
}

export function hasExecutedInitialSyncFlag(): boolean {
  return hasExecutedInitialSync;
}

export function markInitialSyncExecuted(): void {
  hasExecutedInitialSync = true;
}
