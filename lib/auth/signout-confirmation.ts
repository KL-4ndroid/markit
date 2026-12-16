import { AuthenticatedCacheResetBlockedError } from '@/lib/supabase/auth-context';
import type { GuardedAuthenticatedCacheResetResult } from '@/lib/sync/authenticated-cache-reset-guard';

export function isSignOutBlockedByLocalChanges(error: unknown): error is AuthenticatedCacheResetBlockedError {
  return error instanceof AuthenticatedCacheResetBlockedError;
}

export function confirmDiscardLocalChangesForSignOut(error: unknown): boolean {
  if (!isSignOutBlockedByLocalChanges(error)) return false;
  if (typeof window === 'undefined' || !getSignOutBlockPresentation(error.result).canDiscard) return false;

  const report = error.result.finalReport;
  const pendingCount = report.pendingEventCount;
  const queueCount = report.unfinishedSyncQueueCount;
  const pendingPhotoEvidenceCount = report.pendingSalesPhotoEvidenceCreationCount;
  const pendingPhotoPayloadCount = report.pendingSalesPhotoEvidencePayloadCount;

  return window.confirm(
    [
      [
        `There are ${pendingCount} unsynced local event(s)`,
        `${queueCount} unfinished sync queue item(s)`,
        `${pendingPhotoEvidenceCount} pending sales photo evidence item(s)`,
        `and ${pendingPhotoPayloadCount} pending local photo payload(s).`,
      ].join(', '),
      `${report.pendingMarketJournalDraftCount ?? 0} 篇出攤心得草稿尚未送達雲端。請回到出攤心得儲存；一般同步不會代為送出草稿。`,
      `${report.pendingMarketCashDraftCount ?? 0} 份現金草稿尚未送達雲端，請回市集的開／收攤現金儲存；也可在帳號同步設定處理。`,
      'Signing out now will discard local changes that have not reached Cloud.',
      'Press OK only if you want to force sign out and discard these local changes.',
    ].join('\n')
  );
}

export function getSignOutBlockPresentation(result: GuardedAuthenticatedCacheResetResult) {
  const report = result.finalReport;
  const { blockingReasonCodes: reasons } = result;
  const counts = [
    [report.pendingEventCount, '筆事件'],
    [report.unfinishedSyncQueueCount, '筆同步工作'],
    [report.pendingSalesPhotoEvidenceCreationCount + report.pendingSalesPhotoEvidencePayloadCount, '筆成交照片工作'],
    [report.pendingProductCoverPhotoUploadCount + report.pendingProductCoverPhotoPayloadCount, '筆商品封面工作'],
    [report.pendingMarketJournalDraftCount ?? 0, '篇心得草稿'],
    [report.pendingMarketCashDraftCount ?? 0, '份現金草稿'],
  ] as const;
  const pending = counts.filter(([count]) => count > 0).map(([count, label]) => `${count} ${label}`);
  if (pending.length && !reasons.includes('read_failed') && !reasons.includes('actor_mismatch')) {
    return {
      canDiscard: true,
      message: `尚未送達雲端：${pending.join('、')}。心得與現金草稿請回原功能儲存。強制登出會捨棄這些本機內容。`,
    };
  }

  let message = '目前無法確認本機資料狀態。請稍後再試登出。';
  if (reasons.includes('offline')) message = '目前為離線狀態。恢復網路連線後，請再按登出。';
  else if (reasons.includes('actor_mismatch')) message = '帳號或本機資料歸屬已變更。請確認目前帳號後，再按登出。';
  else if (reasons.includes('read_failed')) message = '暫時無法讀取本機資料。請稍後再試登出。';
  else if (reasons.includes('sync_locked')) message = '正在同步。請等同步完成後，再按登出。';
  else if (reasons.includes('sync_failed')) message = '同步未完成。請確認同步狀態後，再按登出。';
  return { canDiscard: false, message };
}
