'use client';

import { startSyncPhase } from '@/lib/sync/sync-phase-timing';
import { useEffect, useState } from 'react';
import { useAuth } from '@/lib/supabase/auth-context';
import { SyncStatus } from '@/hooks/useSync';
import { useSyncContext } from '@/lib/sync-context';
import { useRoleContext } from '@/lib/role-context';
import { resolveRoleMode } from '@/lib/auth/role-mode';
import { type CoordinatedOverlayProps } from '@/components/global-overlays/overlay-types';
import { getSessionStatePort } from '@/lib/platform/session-state-capability';
import { getInitialSyncPresentation } from '@/lib/sync/initial-sync-presentation';
import { AppDialog } from '@/components/ui/AppDialog';
import { InitialSyncContent } from './InitialSyncContent';

const INITIAL_SYNC_KEY = 'hasCompletedInitialSync';
function getHasCompletedInitialSync(key: string): boolean {
  return getSessionStatePort().read(key) === 'true';
}
function setHasCompletedInitialSync(key: string, value: boolean): void {
  getSessionStatePort().write(key, value.toString());
}

export function InitialSyncDialog({ isSuppressed = false, onVisibilityChange }: CoordinatedOverlayProps) {
  const { user, isConfigured } = useAuth();
  const { userRole, roleRefreshState } = useRoleContext();
  const { status, downloadProgress, uploadProgress, pendingCount, isOnline, error, failureDetails, sync, retainingOwnerView } = useSyncContext();
  const isRoleReady = roleRefreshState.stage === 'ready';
  const roleMode = resolveRoleMode(userRole);
  const initialSyncKey = user ? `${INITIAL_SYNC_KEY}:${user.id}:${roleMode}` : INITIAL_SYNC_KEY;
  const isEligible = Boolean(user && isConfigured && isRoleReady);
  const [isOpen, setIsOpen] = useState(() => isEligible && !getHasCompletedInitialSync(initialSyncKey));
  const [slowSyncKey, setSlowSyncKey] = useState<string | null>(null);
  const [enteredEarlyKey, setEnteredEarlyKey] = useState<string | null>(null);
  const isTakingLonger = slowSyncKey === initialSyncKey;
  const input = { status, pendingCount, isOnline, isTakingLonger, downloadProgress, uploadProgress };
  const view = getInitialSyncPresentation(input);
  const showDialog = isEligible && isOpen && !view.succeeded && !retainingOwnerView;
  const isWaiting = showDialog && isOnline && (status === SyncStatus.SYNCING || status === SyncStatus.IDLE);

  useEffect(() => {
    if (isEligible) startSyncPhase(showDialog && !isSuppressed ? 'ui.initial-dialog-visible' : 'ui.initial-dialog-hidden')();
  }, [isEligible, showDialog, isSuppressed]);

  useEffect(() => { onVisibilityChange?.(showDialog); }, [showDialog, onVisibilityChange]);
  useEffect(() => () => onVisibilityChange?.(false), [onVisibilityChange]);

  useEffect(() => {
    if (isEligible && roleMode === 'owner' && view.canEnterEarly && isOpen) {
      setEnteredEarlyKey(initialSyncKey);
      setIsOpen(false);
    }
  }, [isEligible, roleMode, view.canEnterEarly, isOpen, initialSyncKey]);

  useEffect(() => {
    setIsOpen(isEligible && !getHasCompletedInitialSync(initialSyncKey));
  }, [isEligible, initialSyncKey]);

  useEffect(() => {
    if (isEligible && view.succeeded && isOpen) {
      // Allow the sync provider to reset a previous scope before recording completion.
      const timeoutId = setTimeout(() => {
        setHasCompletedInitialSync(initialSyncKey, true);
        setIsOpen(false);
      }, 1000);
      return () => clearTimeout(timeoutId);
    }
  }, [isEligible, view.succeeded, isOpen, initialSyncKey]);

  useEffect(() => {
    // IDLE and SYNCING are one wait episode. Switching between them cannot reset its budget.
    setSlowSyncKey(null);
    if (!isWaiting) return;
    const timeoutId = setTimeout(() => setSlowSyncKey(initialSyncKey), 30000);
    return () => clearTimeout(timeoutId);
  }, [isWaiting, initialSyncKey]);

  // A completed sync has no modal. Unmount the dialog rather than passing a
  // success title to a closing Headless UI instance during its lifecycle handoff.
  if (view.succeeded) return null;
  if (!isOpen && enteredEarlyKey === initialSyncKey && (view.syncing || view.failed)) {
    return <div role="status" className="fixed inset-x-0 bottom-16 z-40 mx-auto w-fit rounded-control bg-foreground/85 px-4 py-2 text-sm text-background">
      {view.failed ? <>資料整理未完成 <button type="button" onClick={() => sync()} className="underline">重新載入</button></> : '資料整理中，數字可能尚未完整'}
    </div>;
  }

  return <AppDialog open={showDialog && !isSuppressed} onClose={() => {}} title={view.title} dismissible={false} fitVisibleViewport
    footer={view.canContinue || (roleMode === 'owner' && view.syncing) ? <>
      <button type="button" onClick={() => setIsOpen(false)} className="min-h-11 rounded-control border border-primary/20 px-4 text-sm text-foreground">{roleMode === 'owner' ? '在背景繼續同步' : '先查看本機資料'}</button>
      {!view.syncing && <button type="button" disabled={!view.canRetry} onClick={() => sync()}
        className="min-h-11 rounded-control bg-primary px-4 text-sm text-white disabled:opacity-50">{!isOnline ? '連線後再載入' : '重新載入'}</button>}
    </> : undefined}>
    <InitialSyncContent input={input} error={error} failureDetails={failureDetails} />
  </AppDialog>;
}
