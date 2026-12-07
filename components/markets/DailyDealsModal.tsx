'use client';

import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { X } from 'lucide-react';
import { useVisibleViewportFrame } from '@/hooks/useVisibleViewportFrame';
import { DealItem } from './DealItem';
import { getDealEventRevenue } from '@/lib/markets/event-view-utils';
import type { Event, DealClosedPayload } from '@/types/db';

interface DailyDealsModalProps {
  isOpen: boolean;
  onClose: () => void;
  date: string;
  deals: Event<DealClosedPayload>[];
  highlightedDealId?: string;
  onDealClick: (deal: Event<DealClosedPayload>) => void;
}

/**
 * 日期成交記錄彈窗
 * 
 * 顯示指定日期的所有成交記錄
 */
export function DailyDealsModal({
  isOpen,
  onClose,
  date,
  deals,
  highlightedDealId,
  onDealClick,
}: DailyDealsModalProps) {
  const viewportFrame = useVisibleViewportFrame(420);
  // 格式化日期顯示
  const formatDate = (dateStr: string) => {
    const d = new Date(dateStr);
    const month = d.getMonth() + 1;
    const day = d.getDate();
    const weekdays = ['日', '一', '二', '三', '四', '五', '六'];
    const weekday = weekdays[d.getDay()];
    return `${month}/${day} (${weekday})`;
  };

  // 計算總收入
  const totalRevenue = deals.reduce((sum, deal) => sum + getDealEventRevenue(deal), 0);
  const sortedDeals = [...deals].sort((left, right) => {
    const isHighlighted = (deal: Event<DealClosedPayload>) => Number(Boolean(highlightedDealId && deal.id === highlightedDealId));
    return isHighlighted(right) - isHighlighted(left) || right.timestamp - left.timestamp;
  });

  return (
    <Dialog open={isOpen} onClose={onClose} className="relative z-50">
      {/* 背景遮罩 */}
      <div className="fixed inset-0 bg-black/50" aria-hidden="true" />

      {/* 彈窗容器 */}
      <div ref={isOpen ? viewportFrame : undefined} className="sales-workbench-frame fixed inset-0 overflow-y-auto sm:p-6">
        <div className="sales-workbench-position flex min-h-full items-end sm:items-center justify-center">
        <DialogPanel className="sales-workbench-panel bg-white rounded-t-[2rem] sm:rounded-[1.5rem] w-full min-w-0 sm:max-w-lg max-h-[85dvh] sm:max-h-[80dvh] overflow-hidden flex flex-col shadow-2xl">
          {/* Header */}
          <div className="flex shrink-0 items-center justify-between gap-2 p-4 sm:p-6 border-b border-gray-100">
            <div className="min-w-0 break-words [overflow-wrap:anywhere]">
              <DialogTitle className="text-xl font-medium text-foreground flex items-center gap-2">
                <span>🧾</span>
                {formatDate(date)} 成交記錄
              </DialogTitle>
              <p className="text-sm text-muted-foreground mt-1">
                共 {deals.length} 筆 · 總收入 NT$ {totalRevenue.toLocaleString()}
              </p>
            </div>
            <button
              type="button"
              aria-label="關閉成交記錄"
              onClick={onClose}
              className="w-11 h-11 shrink-0 rounded-full bg-neutral-alt hover:bg-border-hairline transition-colors flex items-center justify-center"
            >
              <X className="w-5 h-5 text-muted-foreground" />
            </button>
          </div>

          {/* Content */}
          <div className="sales-workbench-body min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-6">
            {deals.length === 0 ? (
              <div className="text-center py-12">
                <span className="text-4xl">📭</span>
                <p className="mt-4 text-muted-foreground">此日期尚無成交記錄</p>
                <p className="mt-2 text-sm text-muted-foreground">
                  可以使用「補登」功能新增記錄
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {sortedDeals.map(deal => (
                  <div key={deal.id}>
                    {highlightedDealId && deal.id === highlightedDealId && <p className="mb-1 text-xs font-medium text-primary">剛新增</p>}
                    <DealItem deal={deal} onClick={() => onDealClick(deal)} />
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="shrink-0 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 sm:pb-[max(1.5rem,env(safe-area-inset-bottom))] border-t border-gray-100">
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 w-full bg-primary text-white py-3 rounded-2xl hover:bg-primary/85 transition-colors font-medium"
            >
              關閉
            </button>
          </div>
        </DialogPanel>
        </div>
      </div>
    </Dialog>
  );
}
