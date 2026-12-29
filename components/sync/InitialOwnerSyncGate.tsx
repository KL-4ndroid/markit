'use client';
import type { ReactNode } from 'react';
import { useAuth } from '@/lib/supabase/auth-context';
import { useRoleContext } from '@/lib/role-context';
import { useSyncContext } from '@/lib/sync-context';
import { SyncStatus } from '@/hooks/useSync';
import { HomeLoadingState } from '@/components/home/HomeLoadingState';

export function InitialOwnerSyncGate({ children, showStatus = false }: { children: ReactNode; showStatus?: boolean }) {
  const { user, isConfigured } = useAuth();
  const { isOwner } = useRoleContext();
  const state = useSyncContext();
  // Do not mount data routes or automatic materialization on a cold owner
  // session until the existing full sync completion contract has succeeded.
  if (!user || !isConfigured || !isOwner || state.hasCompletedCurrentIdentitySync
    || (showStatus && state.retainingOwnerView)) return <>{children}</>;
  if (!showStatus) return null;
  // Background is a skeleton only. Loading copy/progress belongs to the
  // InitialSyncDialog overlay; repeating it here showed two identical
  // loading screens. Retry stays available once sync is no longer running.
  const canRetry = state.isOnline && state.status !== SyncStatus.SYNCING;
  return <HomeLoadingState
    message={canRetry ? (state.error ?? '資料尚未載入完成，請連線後重試。') : '正在載入市集資料…'}
    onRetry={canRetry ? state.sync : undefined}
  />;
}
