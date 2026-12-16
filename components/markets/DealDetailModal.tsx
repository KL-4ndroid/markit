'use client';

import { useState } from 'react';
import { useVisibleViewportFrame } from '@/hooks/useVisibleViewportFrame';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { X, Edit, Trash2, Clock, CreditCard, Camera, ImageOff } from 'lucide-react';
import {
  getDealEventRevenue,
  getDealNotes,
  getDealItemProductName,
  getDealItemQuantity,
  getDealItemRevenue,
  getDealItems,
  getDealPaymentMethod,
  isBackfillDealEvent,
} from '@/lib/markets/event-view-utils';
import type {
  SalesPhotoEvidenceOwnerExpiredState,
  SalesPhotoEvidenceOwnerImageDescriptor,
} from '@/lib/sales/photo-evidence-owner-view';
import type { Event, DealClosedPayload } from '@/types/db';
import { SalesPhotoEvidenceOwnerAlbumImage } from './SalesPhotoEvidenceOwnerAlbumImage';

interface DealDetailModalProps {
  isOpen: boolean;
  deal: Event<DealClosedPayload> | null;
  onClose: () => void;
  onEdit?: (deal: Event<DealClosedPayload>) => void;
  onDelete?: (deal: Event<DealClosedPayload>) => Promise<void>;
  photoEvidence?: SalesPhotoEvidenceOwnerImageDescriptor | null;
  expiredPhotoEvidence?: SalesPhotoEvidenceOwnerExpiredState | null;
}

/**
 * 成交詳細內容彈窗
 * 顯示成交詳情、商品明細，僅呈現呼叫端已提供的操作。
 */
export function DealDetailModal({
  isOpen,
  deal,
  onClose,
  onEdit,
  onDelete,
  photoEvidence = null,
  expiredPhotoEvidence = null,
}: DealDetailModalProps) {
  const [isDeleting, setIsDeleting] = useState(false);
  const viewportFrame = useVisibleViewportFrame(420);
  const requestClose = () => { if (!isDeleting) onClose(); };

  if (!deal) return null;

  const amount = getDealEventRevenue(deal);
  const paymentMethod = getDealPaymentMethod(deal);
  const items = getDealItems(deal);
  const notes = getDealNotes(deal);

  // 格式化時間顯示
  const time = new Date(deal.timestamp).toLocaleString('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  });

  // 支付方式對應
  const paymentIcons = {
    cash: '💵',
    card: '💳',
    mobile: '📱',
    other: '💰'
  };

  const paymentLabels = {
    cash: '現金',
    card: '信用卡',
    mobile: '行動支付',
    other: '其他'
  };

  // 處理刪除
  const handleDelete = async () => {
    if (!onDelete || !window.confirm('確定要刪除這筆成交記錄嗎？此操作無法恢復。')) {
      return;
    }

    setIsDeleting(true);
    try {
      await onDelete(deal);
      onClose();
    } catch (error) {
      console.error('刪除成交記錄失敗:', error);
      alert('刪除失敗，請稍後再試');
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <Dialog open={isOpen} onClose={requestClose} className="relative z-50">
      {/* 背景遮罩 */}
      <div className="fixed inset-0 bg-black/50" aria-hidden="true" />

      {/* 彈窗容器 */}
      <div ref={isOpen ? viewportFrame : undefined} className="sales-workbench-frame fixed inset-0 overflow-y-auto px-4 sm:p-4">
        <div className="sales-workbench-position flex min-h-full items-center justify-center">
        <DialogPanel className="sales-workbench-panel flex max-h-[90dvh] w-full min-w-0 max-w-md flex-col overflow-hidden rounded-[2rem] bg-white shadow-2xl">
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 p-4 sm:p-6 border-b border-primary/10">
            <DialogTitle className="text-lg font-medium text-foreground flex items-center gap-2">
              <CreditCard className="w-5 h-5 text-primary" />
              成交詳情
            </DialogTitle>
            <button
              type="button"
              aria-label="關閉成交詳情"
              onClick={requestClose}
              disabled={isDeleting}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-background transition-colors"
            >
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
          </div>

          {/* 內容 */}
          <div className="sales-workbench-body min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6 pb-[max(1rem,env(safe-area-inset-bottom))]">
            {/* 基本資訊 */}
            <div className="grid min-w-0 grid-cols-2 gap-2 sm:gap-4">
              <div className="min-w-0 break-words [overflow-wrap:anywhere] bg-background rounded-xl p-3">
                <div className="text-xs text-muted-foreground mb-1 flex items-center gap-1">
                  <Clock className="w-3 h-3" />
                  成交時間
                </div>
                <div className="text-sm font-medium text-foreground">{time}</div>
              </div>
              <div className="min-w-0 break-words [overflow-wrap:anywhere] bg-background rounded-xl p-3">
                <div className="text-xs text-muted-foreground mb-1">支付方式</div>
                <div className="text-sm font-medium text-foreground flex flex-wrap items-center gap-2">
                  <span>{paymentIcons[paymentMethod]}</span>
                  <span>{paymentLabels[paymentMethod]}</span>
                </div>
              </div>
            </div>

            {photoEvidence && (
              <section aria-labelledby="deal-photo-evidence-title">
                <h3
                  id="deal-photo-evidence-title"
                  className="mb-3 flex items-center gap-2 text-sm font-medium text-foreground"
                >
                  <Camera className="h-4 w-4 text-primary" />
                  成交照片
                </h3>
                <div className="aspect-[4/3] overflow-hidden rounded-xl bg-background">
                  <SalesPhotoEvidenceOwnerAlbumImage
                    evidenceId={photoEvidence.evidenceId}
                    canLoad={true}
                    alt="此筆成交的成交照片"
                    previewVariant={photoEvidence.previewVariant}
                    fullVariant={photoEvidence.fullVariant}
                  />
                </div>
              </section>
            )}

            {!photoEvidence && expiredPhotoEvidence && (
              <section
                aria-label="成交照片已過期"
                className="rounded-xl border border-atelier-line bg-atelier-canvas p-4"
              >
                <div className="flex items-start gap-3">
                  <ImageOff className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div>
                    <p className="text-sm font-medium text-foreground">成交照片已過期</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">
                      {expiredPhotoEvidence.cleanupCompleted
                        ? '照片已超過七天保留期限並完成雲端清理；成交紀錄與營收統計仍會保留。'
                        : '照片已超過七天保留期限並停止查看，雲端檔案正在等待清理。'}
                    </p>
                  </div>
                </div>
              </section>
            )}

            {/* 商品明細 */}
            <div>
              <div className="text-sm font-medium text-foreground mb-3 flex items-center gap-2">
                <span>📦</span>
                商品明細
              </div>
              <div className="space-y-2">
                {items.length > 0 ? (
                  items.map((item, index) => (
                    <div key={index} className="flex min-w-0 flex-wrap items-center justify-between gap-2 p-3 bg-background rounded-lg">
                      <div className="flex min-w-0 flex-1 basis-24 items-center gap-2">
                        <span className="min-w-0 break-words [overflow-wrap:anywhere] text-sm font-medium text-foreground">
                          {getDealItemProductName(item)}
                        </span>
                      </div>
                      <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
                        <span className="text-muted-foreground">× {getDealItemQuantity(item)}</span>
                        <span className="min-w-0 break-words [overflow-wrap:anywhere] font-medium text-primary">
                          NT$ {getDealItemRevenue(item).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="text-center py-4 text-muted-foreground text-sm italic bg-background rounded-lg">
                    快速成交（無商品明細）
                  </div>
                )}
              </div>
            </div>

            {/* 總金額 */}
            <div className="pt-4 border-t-2 border-primary/10">
              <div className="flex min-w-0 flex-wrap justify-between items-center gap-2">
                <span className="text-lg font-medium text-foreground">總計</span>
                <span className="min-w-0 break-words [overflow-wrap:anywhere] text-xl font-bold text-primary tabular-nums">
                  NT$ {amount.toLocaleString()}
                </span>
              </div>
            </div>

            {/* 備註 */}
            {notes && (
              <div className="pt-2">
                <div className="text-xs text-muted-foreground mb-2">備註</div>
                <div className="whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm bg-background p-3 rounded-lg border-l-4 border-primary/20">
                  {notes}
                </div>
              </div>
            )}

            {/* 補登標記 */}
            {isBackfillDealEvent(deal) && (
              <div className="bg-soft-yellow border border-secondary/30 rounded-lg p-3">
                <div className="text-xs text-secondary font-medium flex items-center gap-1">
                  <span>📝</span>
                  補登記錄
                </div>
                <div className="text-xs text-muted-foreground mt-1">
                  此筆成交為補登記錄，不影響當日庫存計算
                </div>
              </div>
            )}
          </div>

          {/* 操作按鈕 */}
          {(onDelete || onEdit) && <div className="flex shrink-0 gap-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] border-t border-primary/10 bg-background/50">
            {onDelete && <button
              type="button"
              onClick={handleDelete}
              disabled={isDeleting}
              className="min-h-11 min-w-0 flex-1 py-3 px-4 bg-soft-pink text-danger rounded-xl font-medium hover:bg-soft-pink/80 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              <Trash2 className="w-4 h-4" />
              {isDeleting ? '刪除中...' : '刪除'}
            </button>}
            {onEdit && <button
              type="button"
              disabled={isDeleting}
              onClick={() => onEdit?.(deal)}
              className="min-h-11 min-w-0 flex-1 py-3 px-4 bg-primary text-white rounded-xl font-medium hover:bg-primary/85 transition-colors flex items-center justify-center gap-2"
            >
              <Edit className="w-4 h-4" />
              編輯
            </button>}
          </div>}
        </DialogPanel>
        </div>
      </div>
    </Dialog>
  );
}
