'use client';
import type { ReactNode } from 'react';
import { useAuth } from '@/lib/supabase/auth-context';
import { useRoleContext } from '@/lib/role-context';
import { useSyncContext } from '@/lib/sync-context';
import { SyncStatus } from '@/hooks/useSync';
import { InitialSyncContent } from './InitialSyncContent';

export function InitialOwnerSyncGate({ children, showStatus = false }: { children: ReactNode; showStatus?: boolean }) {
  const { user, isConfigured } = useAuth();
  const { isOwner } = useRoleContext();
  const state = useSyncContext();
  // Do not mount data routes or automatic materialization on a cold owner
  // session until the existing full sync completion contract has succeeded.
  if (!user || !isConfigured || !isOwner || state.hasCompletedCurrentIdentitySync) return <>{children}</>;
  if (!showStatus) return null;
  const input = { status: state.status, pendingCount: state.pendingCount, isOnline: state.isOnline,
    isTakingLonger: false, downloadProgress: state.downloadProgress, uploadProgress: state.uploadProgress };
  return <section className="p-4" aria-label="歷史資料尚未完整">
    <h1 className="text-lg font-semibold">歷史資料尚未完整</h1>
    <p className="text-sm">可瀏覽導覽，但資料頁面與操作將於完整同步後開放。</p>
    <InitialSyncContent input={input} error={state.error} failureDetails={state.failureDetails} />
    {state.isOnline && state.status !== SyncStatus.SYNCING && <button type="button" onClick={state.sync} className="min-h-11 rounded-control bg-primary px-4 text-white">重新同步</button>}
  </section>;
}
