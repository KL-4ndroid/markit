/**
 * 當日流水帳組件
 * 
 * 顯示當日所有交易記錄的流水帳
 * - 按時間順序顯示
 * - 包含互動記錄和成交記錄
 * - 實時更新
 * - 支援刪除單筆記錄
 */

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { useVisibleViewportFrame } from '@/hooks/useVisibleViewportFrame';
import { Clock, TrendingUp, DollarSign, Package, Trash2, AlertCircle } from 'lucide-react';
import {
  getActiveDealEventsForDate,
  getActiveInteractionEventsForDate,
} from '@/lib/events/active-event-service';
import { formatCurrency } from '@/lib/utils';
import { formatDisplayDate } from '@/lib/presentation/formatters';
import { getInteractionButtons } from '@/lib/interaction-buttons-store';
import { deleteDealEventById, deleteInteractionEventById } from '@/lib/markets/event-deletion-service';
import { canDeleteDailyLogEntry } from '@/lib/markets/daily-log-permissions';
import { summarizeDailyDealEvents } from '@/lib/markets/daily-transaction-log-summary';
import {
  getDealEventCount,
  getDealEventRevenue,
  getDealItems,
  getInteractionType,
  isManualDealEvent,
} from '@/lib/markets/event-view-utils';
import { toast } from 'sonner';

interface DailyTransactionLogProps {
  marketId: string;
  allowDelete?: boolean;
  deleteActorId?: string;
  deleteSameDayOnly?: boolean;
  date?: string; // 可選：指定日期，預設為今天
  limit?: number;
  showSummary?: boolean;
  title?: string;
  onViewAll?: () => void;
  compactEmpty?: boolean;
}

interface LogEntry {
  id: string;
  type: 'interaction' | 'deal';
  timestamp: number;
  time: string;
  description: string;
  amount?: number;
  emoji?: string;
  color: string;
}

export function DailyTransactionLog({
  marketId,
  date,
  allowDelete,
  deleteActorId,
  deleteSameDayOnly,
  limit,
  showSummary = true,
  title = '當日流水帳',
  onViewAll,
  compactEmpty = false,
}: DailyTransactionLogProps) {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [totalRevenue, setTotalRevenue] = useState(0);
  const [totalDeals, setTotalDeals] = useState(0);
  const [totalInteractions, setTotalInteractions] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [isMounted, setIsMounted] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [selectedLog, setSelectedLog] = useState<LogEntry | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const viewportFrame = useVisibleViewportFrame(420);

  // 確保只在客戶端渲染
  useEffect(() => {
    setIsMounted(true);
  }, []);

  // 獲取今天的日期字串
  const getTargetDate = useCallback(() => {
    if (date) return date;
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }, [date]);

  // 載入當日流水帳
  const loadDailyLog = useCallback(async () => {
    setIsLoading(true);
    try {
      const targetDate = getTargetDate();

      // 獲取互動按鈕配置
      const buttons = getInteractionButtons();
      const buttonMap = new Map(buttons.map(b => [b.id, { label: b.label, emoji: b.emoji }]));

      // 獲取當日互動記錄
      const interactions = await getActiveInteractionEventsForDate(marketId, targetDate);

      // 獲取當日成交記錄
      const deals = await getActiveDealEventsForDate(marketId, targetDate);

      // 轉換為流水帳格式
      const logEntries: LogEntry[] = [];

      // 添加互動記錄
      interactions.forEach(event => {
        const time = new Date(event.timestamp);
        const interactionType = getInteractionType(event) ?? 'unknown';
        const button = buttonMap.get(interactionType);
        
        logEntries.push({
          id: event.id!,
          type: 'interaction',
          timestamp: event.timestamp,
          time: `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`,
          description: button?.label || interactionType,
          emoji: button?.emoji || '📝',
          color: 'text-primary',
        });
      });

      // 添加成交記錄
      const dealSummary = summarizeDailyDealEvents(deals);
      deals.forEach(event => {
        const time = new Date(event.timestamp);
        const amount = getDealEventRevenue(event);
        
        // 獲取商品資訊
        let description = '成交';
        const items = getDealItems(event);
        if (isManualDealEvent(event)) {
          description = `手動輸入 - ${getDealEventCount(event)} 筆`;
        } else if (items.length > 0) {
          const itemCount = items.reduce((sum, item) => sum + (item.quantity || 0), 0);
          description = `${items.length} 項商品，共 ${itemCount} 件`;
        }
        
        logEntries.push({
          id: event.id!,
          type: 'deal',
          timestamp: event.timestamp,
          time: `${String(time.getHours()).padStart(2, '0')}:${String(time.getMinutes()).padStart(2, '0')}`,
          description,
          amount,
          emoji: '💰',
          color: 'text-primary',
        });
      });

      // 按時間排序（最新的在上面）
      logEntries.sort((a, b) => b.timestamp - a.timestamp);

      setLogs(logEntries);
      setTotalRevenue(dealSummary.revenue);
      setTotalDeals(dealSummary.dealCount);
      setTotalInteractions(interactions.length);
    } catch (error) {
      console.error('載入當日流水帳失敗：', error);
    } finally {
      setIsLoading(false);
    }
  }, [getTargetDate, marketId]);

  // 初始載入
  useEffect(() => {
    loadDailyLog();
  }, [loadDailyLog]);

  // 監聽新的交易和互動
  useEffect(() => {
    const handleUpdate = () => {
      loadDailyLog();
    };

    window.addEventListener('interaction-recorded', handleUpdate);
    window.addEventListener('deal-closed', handleUpdate);

    return () => {
      window.removeEventListener('interaction-recorded', handleUpdate);
      window.removeEventListener('deal-closed', handleUpdate);
    };
  }, [loadDailyLog]);

  const handleDeleteLog = async () => {
    if (!canDeleteDailyLogEntry(allowDelete)) return;
    if (!selectedLog) return;

    setIsDeleting(true);

    try {
      if (selectedLog.type === 'deal') {
        await deleteDealEventById(selectedLog.id, {
          allowDelete,
          ownActorId: deleteActorId,
          sameDayOnly: deleteSameDayOnly,
        });
      } else {
        await deleteInteractionEventById(selectedLog.id, {
          allowDelete,
          ownActorId: deleteActorId,
          sameDayOnly: deleteSameDayOnly,
        });
      }
      setShowDeleteConfirm(false);
      setSelectedLog(null);

      await loadDailyLog();

      toast.success('記錄已刪除並同步到雲端');
    } catch (error) {
      console.error('刪除記錄失敗:', error);
      toast.error('刪除失敗，請稍後再試');
    } finally {
      setIsDeleting(false);
    }
  };
  const openDeleteConfirm = (log: LogEntry) => {
    if (!canDeleteDailyLogEntry(allowDelete)) return;
    setSelectedLog(log);
    setShowDeleteConfirm(true);
  };

  const requestCloseDelete = () => {
    if (isDeleting) return;
    setShowDeleteConfirm(false);
    setSelectedLog(null);
  };

  const visibleLogs = typeof limit === 'number' ? logs.slice(0, limit) : logs;

  if (isLoading) {
    return (
      <div className="mb-4 rounded-lg border border-border bg-white p-4">
        <h2 className="mb-4 flex items-center gap-2 text-base font-medium text-foreground">
          <Clock className="w-5 h-5 text-primary" />
          {title}
        </h2>
        <div className="text-center py-8">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="text-sm text-muted-foreground mt-2">載入中...</p>
        </div>
      </div>
    );
  }

  return (
    <section className="mb-4 rounded-lg border border-border bg-white p-4">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="flex items-center gap-2 text-base font-medium text-foreground">
          <Clock className="w-5 h-5 text-primary" />
          {title}
        </h2>
        <div className="text-xs text-muted-foreground">
          {formatDisplayDate(getTargetDate())}
        </div>
      </div>

      {/* 統計摘要 */}
      {showSummary && <div className="mb-4 grid grid-cols-3 divide-x divide-border border-y border-border">
        <div className="p-3 text-center">
          <div className="text-base font-semibold text-primary">{totalDeals}</div>
          <div className="text-xs text-muted-foreground mt-1">成交</div>
        </div>
        <div className="p-3 text-center">
          <div className="text-base font-semibold text-foreground">{totalInteractions}</div>
          <div className="text-xs text-muted-foreground mt-1">互動</div>
        </div>
        <div className="p-3 text-center">
          <div className="break-words [overflow-wrap:anywhere] text-base font-semibold text-foreground">{formatCurrency(totalRevenue)}</div>
          <div className="text-xs text-muted-foreground mt-1">收入</div>
        </div>
      </div>}

      {/* 流水帳列表 */}
      {logs.length === 0 ? (
        <div className={`rounded-lg bg-background ${compactEmpty ? 'flex items-center gap-3 px-3 py-4 text-left' : 'p-8 text-center'}`}>
          <Package className={`${compactEmpty ? 'h-6 w-6 shrink-0' : 'mx-auto mb-3 h-12 w-12'} text-primary opacity-30`} />
          <div>
            <p className="text-sm text-muted-foreground">今日尚無交易記錄</p>
            {compactEmpty && <p className="mt-0.5 text-xs text-muted-foreground">完成第一筆收款或互動後會顯示在這裡。</p>}
          </div>
        </div>
      ) : (
        <div className="max-h-[400px] divide-y divide-border overflow-y-auto">
          {visibleLogs.map((log) => (
            <div
              key={log.id}
              className={`group flex min-w-0 flex-wrap items-center justify-between gap-2 p-3 transition-colors hover:bg-background ${
                log.type === 'deal' ? 'bg-primary/5' : 'bg-white'
              }`}
            >
              <div className="flex min-w-0 items-center gap-3 flex-1 basis-24">
                <div className="shrink-0 text-2xl">{log.emoji}</div>
                <div className="min-w-0 flex-1">
                  <div className={`break-words [overflow-wrap:anywhere] font-medium ${log.color}`}>
                    {log.description}
                  </div>
                  <div className="text-xs text-muted-foreground flex items-center gap-1 mt-0.5">
                    <Clock className="w-3 h-3" />
                    {log.time}
                  </div>
                </div>
              </div>
              <div className="flex min-w-0 max-w-full items-center gap-2">
                {log.amount !== undefined && (
                  <div className="text-right">
                    <div className="break-words [overflow-wrap:anywhere] font-bold text-primary">
                      {formatCurrency(log.amount)}
                    </div>
                  </div>
                )}
                {canDeleteDailyLogEntry(allowDelete) && (
                  <button
                    type="button"
                    onClick={() => openDeleteConfirm(log)}
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-red-500 transition-opacity hover:bg-red-50 focus-visible:opacity-100 [@media(hover:hover)_and_(pointer:fine)]:sm:opacity-0 sm:group-hover:opacity-100"
                    title="刪除記錄"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 底部提示 */}
      {logs.length > 0 && (
        <div className="mt-3 flex min-h-9 items-center justify-between gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
          <span>{visibleLogs.length < logs.length ? `顯示最近 ${visibleLogs.length} 筆` : `共 ${logs.length} 筆記錄`}</span>
          {visibleLogs.length < logs.length && onViewAll ? (
            <button type="button" onClick={onViewAll} className="min-h-11 px-2 font-medium text-primary hover:text-primary/80">
              查看全部
            </button>
          ) : (
            <span>即時更新</span>
          )}
        </div>
      )}

      {/* 刪除確認對話框 */}
      {canDeleteDailyLogEntry(allowDelete) && showDeleteConfirm && isMounted && selectedLog && (
        <Dialog open={showDeleteConfirm} onClose={requestCloseDelete} className="relative z-[1000]">
          <div className="fixed inset-0 bg-black/50 transition-opacity" aria-hidden="true" />
          <div ref={viewportFrame} className="sales-workbench-frame fixed inset-0 overflow-y-auto px-4 sm:p-6">
            <div className="sales-workbench-position flex min-h-full items-center justify-center">
            <DialogPanel className="sales-workbench-panel flex max-h-[90dvh] w-full min-w-0 max-w-sm flex-col overflow-hidden rounded-[1.5rem] bg-white shadow-xl">
              <div className="shrink-0 px-4 pt-4 sm:px-6 sm:pt-6">
                <DialogTitle className="text-lg font-medium text-foreground mb-2 flex items-center gap-2">
                  <AlertCircle className="w-5 h-5 shrink-0 text-red-500" />
                  確認刪除記錄？
                </DialogTitle>
              </div>
              <div className="sales-workbench-body min-h-0 min-w-0 overflow-y-auto px-4 pt-2 sm:px-6">
              <p className="break-words [overflow-wrap:anywhere] text-sm text-muted-foreground mb-4">
                {selectedLog.type === 'deal' ? (
                  <>
                    刪除此成交記錄後，將會：
                    <br />
                    • 扣除收入 {selectedLog.amount ? formatCurrency(selectedLog.amount) : ''}
                    <br />
                    • 更新市集統計
                    <br />
                    • 同步到雲端
                  </>
                ) : (
                  <>
                    刪除此互動記錄後，將會：
                    <br />
                    • 從流水帳中移除
                    <br />
                    • 同步到雲端
                  </>
                )}
              </p>
              
              {/* 記錄詳情 */}
              <div className="bg-background rounded-xl p-3 mb-4">
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xl">{selectedLog.emoji}</span>
                  <span className="min-w-0 break-words [overflow-wrap:anywhere] font-medium text-foreground">{selectedLog.description}</span>
                </div>
                <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-1">
                  <Clock className="w-3 h-3" />
                  {selectedLog.time}
                  {selectedLog.amount && (
                    <>
                      <span className="mx-1">•</span>
                      <span className="font-medium">{formatCurrency(selectedLog.amount)}</span>
                    </>
                  )}
                </div>
              </div>
              
              </div>
              <div className="flex shrink-0 gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6 sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]">
                <button
                  type="button"
                  onClick={requestCloseDelete}
                  className="min-h-11 min-w-0 flex-1 px-4 py-3 rounded-2xl bg-soft-pink text-foreground hover:bg-soft-pink/80 transition-colors"
                  disabled={isDeleting}
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleDeleteLog}
                  disabled={isDeleting}
                  className="min-h-11 min-w-0 flex-1 px-4 py-3 rounded-2xl bg-red-500 text-white hover:bg-red-600 transition-colors disabled:opacity-50"
                >
                  {isDeleting ? '刪除中...' : '確認刪除'}
                </button>
              </div>
            </DialogPanel>
            </div>
          </div>
        </Dialog>
      )}
    </section>
  );
}
