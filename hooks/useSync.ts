/**
 * 背景同步引擎
 * 
 * 實現離線優先的雙向同步機制
 * - Push: 上傳本地未同步的事件到雲端
 * - Pull: 從雲端下載新事件並重放到本地
 */

'use client';

import { classifyLowerRepairFailure } from '@/lib/sync/lower-repair-failure';
import { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useAuth } from '@/lib/supabase/auth-context';
import { db } from '@/lib/db';
import { pullOwnerEvents, type OwnerPullDeps } from '@/lib/sync/owner-pull-service';
export interface UseSyncDeps {
  countPendingAfter?: () => Promise<number>;
  ownerPull?: OwnerPullDeps;
  pendingAfterRetry?: boolean;
}
import { pullEventsFromViews } from '@/lib/sync/staff-pull-service';
import {
  classifySyncFailure,
  handlePermissionSyncError,
} from '@/lib/sync/sync-error-policy';
import { associateSyncTiming, bindSyncTiming, type SyncTiming, type SyncPhase } from '@/lib/sync/sync-phase-timing';
import { createTraceAttempt, type TraceOutcome } from '@/lib/sync/login-console-trace';
import { pushEvents } from '@/lib/sync/sync-push-service';
import { completeSyncState } from '@/lib/sync/sync-completion';
import { subscribeLocalPendingCount } from '@/lib/sync/local-pending-count-observer';
import { reportSyncIncident } from '@/lib/observability/sync-incident-client';
import { getNetworkPort } from '@/lib/platform/network-capability';
import { getLifecyclePort } from '@/lib/platform/lifecycle-capability';
import {
  acquireSyncLock,
  canRetainOwnerView,
  getActiveSyncIdentity,
  getGlobalSyncState,
  getSyncLockGeneration,
  hasExecutedInitialSyncFlag,
  claimSyncIntervals,
  markInitialSyncExecuted,
  releaseSyncLock,
  reconcileSyncIdentity,
  subscribeGlobalSyncState,
  SyncStatus,
  type SyncState,
  updateGlobalState,
} from '@/lib/sync/sync-runtime-state';
export { getLocalPendingCount, getCloudEventCount } from '@/lib/sync/sync-count-service';
export { detectAndResolveConflict } from '@/lib/sync/sync-conflict-resolution-service';
export { resetInitialSyncFlag, SyncStatus } from '@/lib/sync/sync-runtime-state';
import {
  getSyncPauseUntil,
} from '@/lib/sync/sync-permission-pause-service';
import type { InfoLevel } from '@/lib/data-sanitization';

interface UseSyncOptions {
  checkingOwner?: boolean;
  enabled?: boolean;       // 是否啟用同步
  interval?: number;       // 同步間隔（毫秒）
  throttle?: number;       // 節流延遲（毫秒）
  roleInfoLevel?: InfoLevel;  // 角色資訊揭露層級（3=老闆, 0-2=員工）
  deps?: UseSyncDeps;
}

/**
 * 背景同步 Hook
 */
export function useSync(options: UseSyncOptions = {}) {
  const {
    enabled = true,
    interval = 30000,
    throttle = 5000,
    roleInfoLevel,
  } = options;

  const { user, session, isConfigured } = useAuth();
  const depsRef = useRef(options.deps);
  depsRef.current = options.deps;
  const accessToken = session?.access_token ?? null;

  // ✅ 解析角色資訊揭露層級
  // 預設為 Level 3（老闆），由 SyncProvider 傳入精確值
  const effectiveInfoLevel = roleInfoLevel ?? 3;
  const effectiveStaffMode = effectiveInfoLevel < 3;
  const syncIdentity = enabled && isConfigured && user
    ? `${user.id}:${effectiveStaffMode ? 'staff' : 'owner'}`
    : null;
  const checkingOwner = !enabled && options.checkingOwner && isConfigured && user
    ? `${user.id}:owner` : null;
  
  // ✅ 使用全局狀態，並訂閱更新
  const [state, setState] = useState<SyncState>(getGlobalSyncState());
  const [isOnline, setIsOnline] = useState(() => getNetworkPort().getCurrentStatus().connected);

  const syncTimeoutRef = useRef<NodeJS.Timeout>();
  const isSyncingRef = useRef(false);
  const syncFnRef = useRef<() => Promise<void>>();
  const throttledSyncFnRef = useRef<() => void>();
  /** ✅ 只允許 force_initial_sync 消耗一次的本地標記（不受 module-level 重置影響） */
  const forceSyncExecutedRef = useRef(false);
  const currentIdentityRef = useRef(syncIdentity);
  currentIdentityRef.current = syncIdentity;

  // ✅ 訂閱全局狀態更新
  useEffect(() => {
    const listener = (newState: SyncState) => {
      setState(newState);
    };
    
    return subscribeGlobalSyncState(listener);
  }, []);

  useEffect(() => {
    const transition = reconcileSyncIdentity(syncIdentity, checkingOwner);
    if (transition === 'reset') forceSyncExecutedRef.current = false;
    // The old foreground timer was cancelled on suspension. Resume through
    // the ordinary throttle, never by rerunning the initial login sequence.
    if (transition === 'resumed') throttledSyncFnRef.current?.();
  }, [syncIdentity, checkingOwner]);

  // Local writes must update the indicator even when offline or sync is paused.
  // This subscription only reads IndexedDB; it never schedules uploads/retries.
  useEffect(() => {
    if (!syncIdentity) return;
    return subscribeLocalPendingCount(db.events, pendingCount => {
      if (getActiveSyncIdentity() !== syncIdentity) return;
      if (getGlobalSyncState().pendingCount === pendingCount) return;
      updateGlobalState(prev => ({ ...prev, pendingCount }));
    }, () => {
      // Keep the last known count on a read failure rather than claiming zero.
      console.warn('無法更新待同步筆數，保留上次確認結果');
    });
  }, [syncIdentity]);

  // ✅ force_initial_sync 專用 effect
  // 不被定期同步排程阻擋，確保條件就緒時才消耗 flag
  useEffect(() => {
    if (
      !enabled ||
      !isConfigured ||
      !user ||
      !syncFnRef.current ||
      forceSyncExecutedRef.current
    ) {
      return;
    }

    if (typeof window !== 'undefined' && sessionStorage.getItem('force_initial_sync') === '1') {
      forceSyncExecutedRef.current = true;
      sessionStorage.removeItem('force_initial_sync');
      syncFnRef.current();
    }
  }, [enabled, isConfigured, user]);

  /**
   * 執行同步
   */
  const sync = useCallback(async () => {
    // 檢查條件
    if (!enabled || !isConfigured || !user || isSyncingRef.current) {
      return;
    }

    if (getLifecyclePort().getCurrentState() !== 'active') return;

    const pauseUntil = getSyncPauseUntil();
    if (pauseUntil > Date.now()) {
      updateGlobalState(prev => ({
        ...prev,
        status: SyncStatus.ERROR,
        error: '同步因權限錯誤暫停，稍後會自動重試',
      }));
      return;
    }

    // ✅ 原子操作：檢查並獲取全局同步鎖（防止並發同步）
    if (!acquireSyncLock()) {
      console.log('⏸️ 同步已在進行中，跳過此次請求');
      return;
    }
    const lockGeneration = getSyncLockGeneration();

    // 檢查網路狀態
    if (!getNetworkPort().getCurrentStatus().connected) {
      releaseSyncLock(lockGeneration);
      updateGlobalState(prev => ({ ...prev, status: SyncStatus.OFFLINE }));
      return;
    }

    // ✅ 在同步開始前記錄 pendingCount（用於決定是否顯示大彈窗）
    let initialPendingCount = getGlobalSyncState().pendingCount;
    const ownsSyncAttempt = () =>
      currentIdentityRef.current === syncIdentity && getActiveSyncIdentity() === syncIdentity
      && getSyncLockGeneration() === lockGeneration;
    const assertActive = () => {
      if (!ownsSyncAttempt() || getLifecyclePort().getCurrentState() !== 'active') {
        throw new Error('SYNC_CONTEXT_CHANGED');
      }
    };

    // ✅ 設置本地同步標記
    isSyncingRef.current = true;
    updateGlobalState(prev => ({ 
      ...prev, 
      status: SyncStatus.SYNCING, 
      error: null,
      failureDetails: undefined,
      pendingCount: initialPendingCount, // ✅ 立即更新 pendingCount
      downloadProgress: { current: 0, total: 0, currentItem: '正在確認同步資料' },
    }));

    const baseTiming = bindSyncTiming(createTraceAttempt(lockGeneration));
    let lastCompletedPhase: SyncPhase | null = null;
    const openPhases = new Map<symbol, SyncPhase>();
    let explicitFailedPhase: SyncPhase | null = null;
    const phaseMs: Partial<Record<SyncPhase, number>> = {};
    const phaseCounts: Partial<Record<SyncPhase, number[]>> = {};
    const failedSubphases = new Set<SyncPhase>();
    const timing: SyncTiming = (phase, cause) => {
      const finish = baseTiming(phase, cause);
      const token = Symbol();
      const started = performance.now();
      openPhases.set(token, phase);
      let done = false;
      return (rows, outcome) => {
        if (done) return;
        done = true;
        openPhases.delete(token);
        phaseMs[phase] = (phaseMs[phase] ?? 0) + Math.max(0, performance.now() - started);
        if (typeof rows === 'number' && Number.isSafeInteger(rows) && rows >= 0) {
          const counts = phaseCounts[phase] ?? (phaseCounts[phase] = []);
          if (counts.length < 64) counts.push(rows);
        }
        if (outcome === 'error') { explicitFailedPhase = phase; failedSubphases.add(phase); }
        if (!outcome || outcome === 'finished' || outcome === 'success') lastCompletedPhase = phase;
        finish(rows, outcome);
      };
    };
    associateSyncTiming(assertActive, timing);
    const attemptTiming = timing('sync.attempt');
    let activeTiming: ReturnType<SyncTiming> | undefined;
    let attemptOutcome: TraceOutcome = 'cancelled';
    let finalPendingCount: number | undefined;
    try {
      assertActive();
      const pendingBeforeTiming = activeTiming = timing('sync.pending-before');
      initialPendingCount = await db.events.where('sync_status').anyOf(['pending', 'local_only']).count();
      pendingBeforeTiming(initialPendingCount);
      assertActive();
      updateGlobalState(prev => ({ ...prev, pendingCount: initialPendingCount }));
      // 1. Push local pending events.
      const pushTiming = activeTiming = timing('sync.push');
      await pushEvents(user.id, (current, total, currentItem) => {
        if (!ownsSyncAttempt()) return;
        updateGlobalState(prev => ({
          ...prev,
          uploadProgress: { current, total, currentItem },
        }));
      });
      assertActive();

      pushTiming();
      const pullTiming = activeTiming = timing('sync.pull');
      // 2. Pull cloud events directly. Snapshot sync is disabled until it can be redesigned around
      // complete event history rather than projection-only tables.
      await pullAllEvents(user.id, (current, total, currentItem, phase) => {
        if (!ownsSyncAttempt()) return;
        updateGlobalState(prev => ({
          ...prev,
          downloadProgress: { current, total, currentItem, phase },
        }));
      }, effectiveInfoLevel, assertActive, depsRef.current?.ownerPull);

      assertActive();
      pullTiming(undefined, 'success');
      // 3. 更新狀態
      const pendingAfterTiming = activeTiming = timing('sync.pending-after');
      const countPendingAfter = () => depsRef.current?.countPendingAfter
        ? depsRef.current.countPendingAfter()
        : db.events.where('sync_status').anyOf(['pending', 'local_only']).count();
      let pendingCount: number;
      try {
        pendingCount = await countPendingAfter();
      } catch (error) {
        assertActive();
        if (depsRef.current?.pendingAfterRetry === false || classifySyncFailure(error) !== 'unexpected') throw error;
        pendingAfterTiming(undefined, 'error');
        const retryTiming = activeTiming = timing('sync.pending-after-retry');
        updateGlobalState(prev => ({ ...prev, downloadProgress: { current: 0, total: 0, currentItem: '正在重新確認待同步資料' } }));
        await new Promise<void>(resolve => setTimeout(resolve, 250));
        assertActive();
        pendingCount = await countPendingAfter();
        retryTiming(pendingCount, 'success');
        explicitFailedPhase = null;
      }
      
      pendingAfterTiming(pendingCount);
      assertActive();
      finalPendingCount = pendingCount;
      attemptOutcome = pendingCount === 0 ? 'success' : 'pending';
      updateGlobalState(prev => completeSyncState(prev, pendingCount, Date.now()));

    } catch (error: unknown) {
      const failedPhase = explicitFailedPhase ?? [...openPhases.values()].pop() ?? null;
      activeTiming?.(undefined, !ownsSyncAttempt() || (error instanceof Error && error.message === 'SYNC_CONTEXT_CHANGED') ? 'cancelled' : 'error');
      if (!ownsSyncAttempt()) return;
      if (error instanceof Error && error.message === 'SYNC_CONTEXT_CHANGED') {
        updateGlobalState(prev => ({ ...prev, status: SyncStatus.IDLE, downloadProgress: undefined }));
        return;
      }
      const failureKind = classifySyncFailure(error);
      // Fixed vocabulary only: never expose raw error text or account data.
      const message = error instanceof Error ? error.message : '';
      const lowerCode = failedPhase === 'owner.lower-repair' ? classifyLowerRepairFailure(error) : null;
      const code = lowerCode ?? (message === 'OWNER_CURSOR_NOT_PERSISTED' ? 'cursor'
        : message === 'Owner history checkpoint unavailable' ? 'revision'
        : message === 'Owner full history reconciliation incomplete' ? 'reconciliation'
        : message === 'Owner history verification incomplete' ? 'history'
        : failureKind === 'network' ? 'network'
        : failureKind === 'permission' ? 'permission'
        : failedPhase === 'sync.pending-after' || failedPhase === 'sync.pending-after-retry' ? 'pending-after'
        : failedPhase === 'sync.pending-before' ? 'pending-before'
        : failedPhase === 'sync.push' ? 'push'
        : failedPhase === 'sync.pull' ? 'pull' : 'other');
      const safeCode = `sync.failure.${code}` as const;
      updateGlobalState(prev => ({ ...prev, failureDetails: { code: safeCode, lastCompletedPhase, failedPhase, phaseMs: { ...phaseMs }, phaseCounts, failedSubphases: [...failedSubphases] } }));
      if (code === 'cursor') timing('sync.failure.cursor')(undefined, 'error');
      else if (code === 'revision') timing('sync.failure.revision')(undefined, 'error');
      else if (code === 'reconciliation') timing('sync.failure.reconciliation')(undefined, 'error');
      else if (code === 'history') timing('sync.failure.history')(undefined, 'error');
      else timing(safeCode)(undefined, 'error');
      attemptOutcome = failureKind;

      if (failureKind === 'network') {
        console.warn('⚠️ 網路連線失敗，將在下次自動重試');
        updateGlobalState(prev => ({
          ...prev,
          status: SyncStatus.OFFLINE,
          error: '網路連線失敗',
        }));
        return;
      }
      
      if (failureKind === 'permission') {
        if (accessToken) {
          void reportSyncIncident({
            accessToken,
            kind: 'permission_blocked',
            pendingCount: initialPendingCount,
          });
        }
        await handlePermissionSyncError(() => {
          updateGlobalState(prev => ({
            ...prev,
            status: SyncStatus.ERROR,
            error: '同步因權限錯誤暫停，稍後會自動重試',
            uploadProgress: undefined,
            downloadProgress: undefined,
          }));
        });
        return;
      }

      if (accessToken) {
        void reportSyncIncident({
          accessToken,
          kind: 'unexpected_failure',
          pendingCount: initialPendingCount,
        });
      }

      updateGlobalState(prev => ({
        ...prev,
        status: SyncStatus.ERROR,
        error: '同步失敗，請稍後重試',
      }));
    } finally {
      // ✅ 釋放全局同步鎖
      attemptTiming(finalPendingCount, attemptOutcome);
      const needsNewAttempt = !ownsSyncAttempt();
      releaseSyncLock(lockGeneration);
      isSyncingRef.current = false;
      if (needsNewAttempt && currentIdentityRef.current
        && currentIdentityRef.current === getActiveSyncIdentity()) {
        void syncFnRef.current?.();
      }
    }
  }, [enabled, isConfigured, user, accessToken, effectiveInfoLevel, syncIdentity]);

  // 將 sync 存儲到 ref 中
  syncFnRef.current = sync;

  /**
   * 節流同步
   */
  const throttledSync = useCallback(() => {
    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
    }

    const scheduledIdentity = currentIdentityRef.current;
    syncTimeoutRef.current = setTimeout(() => {
      syncTimeoutRef.current = undefined;
      if (!scheduledIdentity || currentIdentityRef.current !== scheduledIdentity
        || getActiveSyncIdentity() !== scheduledIdentity) return;
      syncFnRef.current?.();
    }, throttle);
  }, [throttle]);

  // 將 throttledSync 存儲到 ref 中
  throttledSyncFnRef.current = throttledSync;

  /**
   * 手動觸發同步
   */
  const triggerSync = useCallback(() => {
    syncFnRef.current?.();
  }, []);

  // 監聽網路狀態和即時同步事件
  useEffect(() => {
    const network = getNetworkPort();
    setIsOnline(network.getCurrentStatus().connected);
    const unsubscribeNetwork = network.subscribe(status => {
      setIsOnline(status.connected);
      if (status.connected) throttledSyncFnRef.current?.();
      else updateGlobalState(prev => ({ ...prev, status: SyncStatus.OFFLINE }));
    });

    // ✅ 監聽即時同步事件
    const handleTriggerSync = (event: any) => {
      throttledSyncFnRef.current?.();
    };

    window.addEventListener('trigger-sync', handleTriggerSync as EventListener);

    return () => {
      unsubscribeNetwork();
      window.removeEventListener('trigger-sync', handleTriggerSync as EventListener);
    };
  }, []);

  useEffect(() => getLifecyclePort().subscribe(lifecycleState => {
    if (lifecycleState === 'active') throttledSyncFnRef.current?.();
  }), []);

  useEffect(() => () => {
    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = undefined;
    }
  }, [syncIdentity]);

  // 定期同步。以有效身分為設定基準，避免 token/user 物件更新時拆掉排程。
  useEffect(() => {
    if (!syncIdentity) return;

    const releaseIntervals = claimSyncIntervals(syncIdentity);
    if (!releaseIntervals) return;
    let active = true;

    if (!hasExecutedInitialSyncFlag()) {
      markInitialSyncExecuted();
      void syncFnRef.current?.();
    }

    const intervalId = setInterval(async () => {
      try {
        const pendingCount = await db.events.where('sync_status').anyOf(['pending', 'local_only']).count();

        if (active && pendingCount > 0 && currentIdentityRef.current === syncIdentity
          && getActiveSyncIdentity() === syncIdentity) {
          void syncFnRef.current?.();
        }
      } catch {
        // IndexedDB may be temporarily unavailable; do not fabricate an empty queue.
        if (active) console.warn('定期同步無法確認待同步筆數，將於下次重試');
      }
    }, interval);

    return () => {
      active = false;
      clearInterval(intervalId);
      releaseIntervals();
    };
  }, [interval, syncIdentity]);

  // ✅ 使用 useMemo 避免每次渲染都創建新對象
  return useMemo(() => ({
    ...state,
    hasCompletedCurrentIdentitySync: Boolean(syncIdentity && getActiveSyncIdentity() === syncIdentity && state === getGlobalSyncState() && state.lastSyncAt !== null),
    retainingOwnerView: canRetainOwnerView(checkingOwner ?? syncIdentity),
    sync: triggerSync,
    isOnline,
  }), [isOnline, state, triggerSync, syncIdentity, checkingOwner]);
}

/**
 * Pull cloud events, routing staff sessions through authorized views.
 */
async function pullAllEvents(
  userId: string,
  onProgress: (current: number, total: number, currentItem?: string, phase?: 'incremental' | 'replaying') => void,
  infoLevel: InfoLevel,
  assertActive: () => void,
  ownerPullDeps?: OwnerPullDeps,
): Promise<void> {
  // ✅ 檢查是否啟用員工模式（infoLevel < 3 表示員工）
  if (infoLevel < 3) {
    try {
      console.log('📊 員工模式已啟用（infoLevel=' + infoLevel + '），嘗試從視圖拉取數據...');
      await pullEventsFromViews(userId, onProgress, infoLevel);
      console.log('✅ 視圖拉取成功');
      return;
    } catch (error) {
      // ⚠️ 降級漏洞已修補：員工模式下視圖失敗直接拋錯，不降級到老闆邏輯
      // 否則員工可能短暫看到未脫敏資料
      console.error('Staff-view pull failed; owner fallback remains disabled.');
      throw error;
    }
  }
  
  // ✅ 原邏輯（降級方案）
  await pullOwnerEvents(userId, onProgress, infoLevel, assertActive, ownerPullDeps);
}

// ==================== 員工模式：視圖拉取函數 ====================
