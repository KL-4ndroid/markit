'use client';

import {
  Banknote,
  Camera,
  ChevronDown,
  Clock,
  CreditCard,
  ImageOff,
  MoreHorizontal,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Trash2,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import type {
  SalesPhotoEvidenceAlbumItem,
  SalesPhotoEvidenceAlbumItemDisplayStatus,
  SalesPhotoEvidenceOwnerAlbumViewModel,
} from '@/lib/sales/photo-evidence-owner-album-read-model';
import type { SalesPhotoEvidenceTransactionSummary } from '@/lib/sales/photo-evidence-owner-view';
import type { SalesPhotoEvidenceOwnerDeleteCapability } from '@/lib/sales/photo-evidence-owner-delete-client';
import {
  SALES_PAYMENT_METHOD_LABELS,
  type SalesPaymentMethod,
} from '@/lib/sales/payment-methods';
import { formatDisplayDate, formatDisplayDateTime } from '@/lib/presentation/formatters';
import { SalesPhotoEvidenceOwnerAlbumImage } from './SalesPhotoEvidenceOwnerAlbumImage';

interface SalesPhotoEvidenceOwnerAlbumShellProps {
  viewModel: SalesPhotoEvidenceOwnerAlbumViewModel;
  isLoading?: boolean;
  loadError?: string | null;
  onRefresh?: () => void;
  onDelete?: (evidenceId: string) => Promise<boolean>;
  deleteCapability?: SalesPhotoEvidenceOwnerDeleteCapability | null;
  marketRequiresEvidence?: boolean;
  transactionBySaleId?: ReadonlyMap<string, SalesPhotoEvidenceTransactionSummary>;
  className?: string;
}

const DISPLAY_STATUS_LABELS: Record<SalesPhotoEvidenceAlbumItemDisplayStatus, string> = {
  pending: '待補拍',
  captured_local: '本機已拍攝',
  uploaded_private: '已上傳',
  upload_failed: '上傳異常',
  expired: '已過期',
  waived: '已免除',
  skipped: '未要求',
};

const DISPLAY_STATUS_STYLES: Record<SalesPhotoEvidenceAlbumItemDisplayStatus, string> = {
  pending: 'bg-soft-yellow text-secondary',
  captured_local: 'bg-primary/10 text-primary',
  uploaded_private: 'bg-green-50 text-green-700',
  upload_failed: 'bg-orange-50 text-orange-700',
  expired: 'bg-gray-100 text-muted-foreground',
  waived: 'bg-gray-100 text-muted-foreground',
  skipped: 'bg-gray-100 text-muted-foreground',
};

function formatDateTime(value: string | null): string {
  return formatDisplayDateTime(value) || '未記錄';
}

function getRetentionNotice(
  item: SalesPhotoEvidenceAlbumItem,
  now: number | null
): { label: string; urgent: boolean } | null {
  if (now === null || item.displayStatus !== 'uploaded_private' || !item.expiresAt) return null;
  const expiresTime = new Date(item.expiresAt).getTime();
  if (!Number.isFinite(expiresTime)) return null;

  const remainingHours = Math.ceil((expiresTime - now) / (60 * 60 * 1000));
  if (remainingHours <= 0) return null;
  if (remainingHours <= 24) return { label: '24 小時內到期', urgent: true };
  return { label: `剩餘 ${Math.ceil(remainingHours / 24)} 天`, urgent: false };
}

function getStatusIcon(status: SalesPhotoEvidenceAlbumItemDisplayStatus) {
  if (status === 'uploaded_private') return <ShieldCheck className="h-4 w-4" />;
  if (status === 'upload_failed') return <XCircle className="h-4 w-4" />;
  if (status === 'pending' || status === 'captured_local') return <Clock className="h-4 w-4" />;
  return <ImageOff className="h-4 w-4" />;
}

const PAYMENT_METHOD_ICONS = {
  cash: Banknote,
  card: CreditCard,
  mobile: Smartphone,
  other: MoreHorizontal,
} satisfies Record<SalesPaymentMethod, typeof Banknote>;

function getItemCaption(item: SalesPhotoEvidenceAlbumItem): string | null {
  if (item.displayStatus === 'uploaded_private') {
    return null;
  }

  if (item.displayStatus === 'captured_local') {
    return '照片仍在本機流程，尚未提供雲端檢視。';
  }

  if (item.displayStatus === 'upload_failed') {
    return '上傳尚未完成，保留為待處理狀態。';
  }

  if (item.displayStatus === 'expired') {
    return item.status === 'expired'
      ? `照片已於 ${formatDateTime(item.expiresAt)} 到期，雲端檔案已完成清理。`
      : `照片已於 ${formatDateTime(item.expiresAt)} 到期並停止查看，雲端清理排程中。`;
  }

  return '目前沒有可顯示的照片物件。';
}

function expiredHistoryGroupLabel(item: SalesPhotoEvidenceAlbumItem): string {
  const date = new Date(item.expiresAt ?? item.saleCompletedAt ?? '');
  if (!Number.isFinite(date.getTime())) return '日期未記錄';
  return `${date.getFullYear()}年${date.getMonth() + 1}月`;
}

function ExpiredPhotoHistory({
  items,
  transactionBySaleId,
}: {
  items: readonly SalesPhotoEvidenceAlbumItem[];
  transactionBySaleId: ReadonlyMap<string, SalesPhotoEvidenceTransactionSummary>;
}) {
  const groups = new Map<string, SalesPhotoEvidenceAlbumItem[]>();
  for (const item of items) {
    const label = expiredHistoryGroupLabel(item);
    groups.set(label, [...(groups.get(label) ?? []), item]);
  }

  return (
    <div className="space-y-4">
      {[...groups.entries()].map(([label, groupItems]) => (
        <section key={label} aria-label={`${label}過期照片`}>
          <h3 className="mb-2 text-xs font-semibold text-atelier-muted">{label}</h3>
          <div className="divide-y divide-atelier-line rounded-card border border-atelier-line bg-atelier-canvas px-3">
            {groupItems.map(item => {
              const transaction = item.saleId ? transactionBySaleId.get(item.saleId) : undefined;
              const PaymentMethodIcon = transaction
                ? PAYMENT_METHOD_ICONS[transaction.paymentMethod]
                : null;

              return (
                <details key={item.id} className="group py-1">
                  <summary className="flex min-h-14 min-w-0 flex-wrap cursor-pointer list-none items-center gap-2 py-2 sm:gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 [&::-webkit-details-marker]:hidden">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control bg-gray-100 text-muted-foreground">
                      <ImageOff className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-foreground">{formatDateTime(item.saleCompletedAt)}</span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                        {item.status === 'expired' ? '雲端檔案已清理' : '等待雲端清理'}
                      </span>
                    </span>
                    {transaction && (
                      <strong className="min-w-0 max-w-full break-words [overflow-wrap:anywhere] text-sm font-semibold tabular-nums text-foreground">
                        NT$ {transaction.amount.toLocaleString()}
                      </strong>
                    )}
                    <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                  </summary>
                  <div className="min-w-0 break-words [overflow-wrap:anywhere] pb-3 px-2 sm:pl-12 sm:pr-7">
                    <p className="text-xs leading-relaxed text-muted-foreground">{getItemCaption(item)}</p>
                    <dl className="mt-3 grid gap-2 text-xs text-muted-foreground sm:grid-cols-3">
                      <div>
                        <dt>到期時間</dt>
                        <dd className="mt-0.5 font-medium text-foreground">{formatDateTime(item.expiresAt)}</dd>
                      </div>
                      <div>
                        <dt>上傳時間</dt>
                        <dd className="mt-0.5 font-medium text-foreground">{formatDateTime(item.uploadedAt)}</dd>
                      </div>
                      {transaction && PaymentMethodIcon && (
                        <div>
                          <dt>支付方式</dt>
                          <dd className="mt-0.5 inline-flex items-center gap-1.5 font-medium text-foreground">
                            <PaymentMethodIcon className="h-3.5 w-3.5" aria-hidden="true" />
                            {SALES_PAYMENT_METHOD_LABELS[transaction.paymentMethod]}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </div>
                </details>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

type AlbumFilter = 'current' | 'uploaded' | 'pending' | 'failed' | 'expired' | 'all';

function matchesAlbumFilter(item: SalesPhotoEvidenceAlbumItem, filter: AlbumFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'current') return !['expired', 'waived', 'skipped'].includes(item.displayStatus);
  if (filter === 'uploaded') return item.displayStatus === 'uploaded_private';
  if (filter === 'pending') return item.displayStatus === 'pending' || item.displayStatus === 'captured_local';
  if (filter === 'failed') return item.displayStatus === 'upload_failed';
  return item.displayStatus === 'expired';
}

function FilterButton({
  label,
  value,
  isActive,
  onClick,
}: {
  label: string;
  value: number;
  isActive: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={isActive}
      className={`inline-flex min-h-11 items-center gap-2 rounded-control border px-3 text-xs transition-colors ${
        isActive
          ? 'border-primary bg-primary text-white'
          : 'border-atelier-line bg-atelier-canvas text-atelier-muted hover:bg-atelier-sage-soft hover:text-atelier-ink'
      }`}
    >
      <span>{label}</span>
      <strong className={`font-semibold tabular-nums ${isActive ? 'text-white' : 'text-atelier-ink'}`}>{value}</strong>
    </button>
  );
}

export function SalesPhotoEvidenceOwnerAlbumShell({
  viewModel,
  isLoading = false,
  loadError = null,
  onRefresh,
  onDelete,
  deleteCapability = null,
  marketRequiresEvidence = false,
  transactionBySaleId = new Map(),
  className = '',
}: SalesPhotoEvidenceOwnerAlbumShellProps) {
  const { summary } = viewModel;
  const [deleteItem, setDeleteItem] = useState<SalesPhotoEvidenceAlbumItem | null>(null);
  const [deletingEvidenceId, setDeletingEvidenceId] = useState<string | null>(null);
  const [filter, setFilter] = useState<AlbumFilter>('current');
  const [retentionNow, setRetentionNow] = useState<number | null>(null);

  useEffect(() => {
    const updateNow = () => setRetentionNow(Date.now());
    updateNow();
    const intervalId = window.setInterval(updateNow, 60_000);
    return () => window.clearInterval(intervalId);
  }, []);
  const currentCount = useMemo(
    () => viewModel.items.filter(item => matchesAlbumFilter(item, 'current')).length,
    [viewModel.items]
  );
  const filteredItems = useMemo(
    () => viewModel.items.filter(item => matchesAlbumFilter(item, filter)),
    [filter, viewModel.items]
  );
  const filterOptions: ReadonlyArray<{ id: AlbumFilter; label: string; value: number }> = [
    { id: 'current', label: '目前', value: currentCount },
    { id: 'uploaded', label: '已上傳', value: summary.countByDisplayStatus.uploaded_private },
    {
      id: 'pending',
      label: '雲端處理中',
      value: summary.countByDisplayStatus.pending + summary.countByDisplayStatus.captured_local,
    },
    { id: 'failed', label: '上傳異常', value: summary.countByDisplayStatus.upload_failed },
    { id: 'expired', label: '已過期', value: summary.countByDisplayStatus.expired },
    { id: 'all', label: '全部', value: summary.totalCount },
  ];

  const confirmDelete = async () => {
    if (!deleteItem || !onDelete) return;
    setDeletingEvidenceId(deleteItem.id);
    try {
      const deleted = await onDelete(deleteItem.id);
      if (deleted) setDeleteItem(null);
    } finally {
      setDeletingEvidenceId(null);
    }
  };

  const deleteTransaction = deleteItem?.saleId
    ? transactionBySaleId.get(deleteItem.saleId)
    : undefined;
  const deleteCapabilityMessage = deleteCapability?.status === 'disabled'
    ? deleteCapability.message
    : null;
  const canDelete = deleteCapability?.status === 'enabled';
  const deleteDescription = deleteItem
    ? [
        `成交時間：${formatDateTime(deleteItem.saleCompletedAt)}`,
        deleteTransaction
          ? `成交金額：NT$ ${deleteTransaction.amount.toLocaleString()}（${SALES_PAYMENT_METHOD_LABELS[deleteTransaction.paymentMethod]}）`
          : null,
        '照片會從成交照片、每日表現與成交詳情中移除；成交紀錄、營收及統計不會改變。',
        marketRequiresEvidence
          ? '本市集要求成交照片。永久移除後，系統目前不會自動建立待補拍任務。'
          : null,
        '雲端照片檔案會一併刪除，且無法復原。',
      ].filter(Boolean).join('\n')
    : '';

  return (
    <section className={`min-w-0 rounded-card border border-atelier-line bg-atelier-paper p-3 sm:p-5 ${className}`}>
      <div className="mb-5 flex min-w-0 flex-wrap items-start justify-between gap-3 sm:gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <div className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-control bg-primary/10 text-primary">
            <Camera className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-atelier-clay">市集影像紀錄</p>
            <h2 className="mt-1 text-lg font-semibold text-atelier-ink">成交照片</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              依成交時間整理照片、金額與支付方式。
            </p>
          </div>
        </div>
        {onRefresh && (viewModel.items.length > 0 || Boolean(loadError)) && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-control border border-atelier-line px-3 text-sm font-medium text-atelier-ink transition-colors hover:bg-atelier-canvas disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            重新整理
          </button>
        )}
      </div>

      {viewModel.items.length > 0 && (
        <div className="mb-5 flex flex-wrap gap-2" aria-label="照片狀態篩選">
          {filterOptions.map(option => (
            <FilterButton
              key={option.id}
              label={option.label}
              value={option.value}
              isActive={filter === option.id}
              onClick={() => setFilter(option.id)}
            />
          ))}
        </div>
      )}

      {onDelete && deleteCapabilityMessage && summary.countByDisplayStatus.uploaded_private > 0 && (
        <div className="mb-4 rounded-card border border-status-warn-border bg-status-warn-bg px-4 py-3 text-sm text-status-warn-text">
          {deleteCapabilityMessage}
        </div>
      )}

      {loadError ? (
        <div className="rounded-card border border-status-danger-border bg-status-danger-bg px-4 py-3 text-sm text-status-danger-text">
          {loadError}
        </div>
      ) : isLoading && viewModel.items.length === 0 ? (
        <div className="rounded-card border border-dashed border-atelier-line bg-atelier-canvas px-4 py-8 text-center" role="status">
          <RefreshCw className="mx-auto h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
          <p className="mt-3 text-sm font-medium text-foreground">正在載入成交照片</p>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-card border border-dashed border-atelier-line bg-atelier-canvas px-4 py-8 text-center">
          <ImageOff className="mx-auto h-8 w-8 text-muted-foreground" />
          <p className="mt-3 text-sm font-medium text-foreground">
            {viewModel.items.length === 0 ? '目前沒有照片紀錄' : '此篩選沒有照片紀錄'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {viewModel.items.length === 0
              ? marketRequiresEvidence
                ? '完成成交拍照與上傳後，照片會依成交時間顯示在這裡。'
                : '有成交照片後，會依成交時間顯示在這裡。'
              : '可切換其他狀態查看歷史照片紀錄。'}
          </p>
        </div>
      ) : (
        <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
          {filteredItems.filter(item => item.displayStatus !== 'expired').map(item => {
            const transaction = item.saleId ? transactionBySaleId.get(item.saleId) : undefined;
            const PaymentMethodIcon = transaction
              ? PAYMENT_METHOD_ICONS[transaction.paymentMethod]
              : null;
            const caption = getItemCaption(item);
            const retentionNotice = getRetentionNotice(item, retentionNow);

            return (
              <article
                key={item.id}
                aria-busy={deletingEvidenceId === item.id}
                className={`min-w-0 overflow-hidden rounded-card border border-atelier-line bg-atelier-canvas p-3 transition-opacity ${
                  deletingEvidenceId === item.id ? 'pointer-events-none opacity-60' : ''
                }`}
              >
                <div className="mb-3 flex min-w-0 flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-foreground">
                      成交紀錄
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {formatDateTime(item.saleCompletedAt)}
                    </p>
                  </div>
                  <div className="flex min-w-0 flex-wrap items-center gap-1">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${DISPLAY_STATUS_STYLES[item.displayStatus]}`}
                    >
                      {getStatusIcon(item.displayStatus)}
                      {DISPLAY_STATUS_LABELS[item.displayStatus]}
                    </span>
                    {onDelete && item.displayStatus === 'uploaded_private' && (
                      <button
                        type="button"
                        onClick={() => setDeleteItem(item)}
                        disabled={!canDelete || deletingEvidenceId !== null}
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control text-danger transition-colors hover:bg-status-danger-bg focus-visible:ring-2 focus-visible:ring-danger disabled:cursor-not-allowed disabled:opacity-40"
                        aria-label="刪除成交照片"
                        title={canDelete ? '刪除成交照片' : (deleteCapabilityMessage ?? '正在確認刪除功能')}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="aspect-[4/3] overflow-hidden rounded-card bg-atelier-paper">
                  <SalesPhotoEvidenceOwnerAlbumImage
                    evidenceId={item.id}
                    canLoad={item.displayStatus === 'uploaded_private' && (item.hasPrivateThumbnailObject || item.hasPrivateImageObject)}
                    alt="成交照片"
                    previewVariant={item.hasPrivateThumbnailObject ? 'thumbnail' : 'image'}
                    fullVariant={item.hasPrivateImageObject ? 'image' : 'thumbnail'}
                  />
                </div>

                {transaction && PaymentMethodIcon && (
                  <div className="mt-3 flex min-w-0 flex-wrap items-center justify-between gap-2 border-b border-atelier-line pb-3">
                    <strong className="min-w-0 max-w-full break-words [overflow-wrap:anywhere] text-lg font-semibold tabular-nums text-foreground">
                      NT$ {transaction.amount.toLocaleString()}
                    </strong>
                    <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
                      <PaymentMethodIcon className="h-4 w-4" aria-hidden="true" />
                      {SALES_PAYMENT_METHOD_LABELS[transaction.paymentMethod]}
                    </span>
                  </div>
                )}

                {caption && (
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    {caption}
                  </p>
                )}

                <dl className="mt-3 grid min-w-0 grid-cols-1 gap-2 break-words [overflow-wrap:anywhere] text-xs text-muted-foreground sm:grid-cols-2">
                  <div>
                    <dt>上傳時間</dt>
                    <dd className="mt-0.5 font-medium text-foreground">{formatDateTime(item.uploadedAt)}</dd>
                  </div>
                  <div>
                    <dt>到期時間</dt>
                    <dd className="mt-0.5 font-medium text-foreground">{formatDateTime(item.expiresAt)}</dd>
                    {retentionNotice && (
                      <dd className={`mt-1 font-medium ${
                        retentionNotice.urgent ? 'text-status-warn-text' : 'text-atelier-muted'
                      }`}>
                        {retentionNotice.label}
                      </dd>
                    )}
                  </div>
                </dl>
              </article>
            );
          })}
          {filteredItems.some(item => item.displayStatus === 'expired') && (
            <div className="sm:col-span-2">
              <ExpiredPhotoHistory
                items={filteredItems.filter(item => item.displayStatus === 'expired')}
                transactionBySaleId={transactionBySaleId}
              />
            </div>
          )}
        </div>
      )}
      <ConfirmDialog
        open={deleteItem !== null}
        onClose={() => setDeleteItem(null)}
        onConfirm={confirmDelete}
        title="刪除成交照片？"
        description={deleteDescription}
        confirmLabel="永久移除照片"
        tone="danger"
        fitVisibleViewport
        confirmationText={marketRequiresEvidence ? '永久移除' : undefined}
      />
    </section>
  );
}
