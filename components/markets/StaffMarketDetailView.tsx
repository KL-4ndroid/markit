/**
 * 員工模式市集詳情頁面
 *
 * 與老闆模式（市集詳情頁）對齊的員工版，提供員工所需資訊：
 * - 市集基本資訊（名稱、日期、地點）
 * - 營業狀態和時間軸
 * - 每日收入明細（物理隱藏利潤，與老闆的 DailyRevenueStats 結構一致）
 * - 租賃設備資訊（設備提供狀態、保證金）
 * - 員工核心工作功能（互動記錄、快速新增收入、快速交易、流水帳）
 *
 * 隱藏的功能（與老闆差異）：
 * - 編輯按鈕
 * - 承租設備狀態（保留既有員工資料脫敏）
 * - 報名狀態管理
 * - 刪除/取消功能
 * - 顧客行為分析（互動偏好圖表）
 * - 互動次數總計
 * - 4 格總計統計（被 DailyRevenueStats 底部總計取代）
 * - 2 格成交統計（被 DailyRevenueStats 取代）
 * - 補登收入 / 每日成交記錄彈窗（透過 DailyRevenueStats 觸發）
 *
 * 資料來源：
 * - `useMarketStatsFromProjection(market)` 從 `db.dailyStats` 算出總計
 *   （員工路徑下 `db.markets.total*` 已被 C3.4 reset 為 0，不可直接讀）
 * - `useDateRangeStats` 由 DailyRevenueStats 內部呼叫
 *   （同樣從 `db.dailyStats` 查，員工呼叫 OK）
 *
 * 權限脫敏：
 * - UI 層：DailyRevenueStats `hideProfit={true}` 物理隱藏利潤
 * - 資料層：C2.30C/D/31 已實作（PermissionGate 統一閘）
 * - 注意：`db.dailyStats.profit` 仍可由 DevTools 讀到
 *   （這是 UI 層脫敏，與 C2.30C 第 3 層「UI 顯示」一致）
 */

'use client';

import { MarketReturnLink } from '@/components/markets/MarketReturnLink';
import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';
import {
  Calendar,
  MapPin,
  Clock,
  Store,
  Moon,
  Table,
  Armchair,
  Umbrella,
  Target,
  Circle,
  DoorOpen,
  ClipboardCheck,
  AlertCircle,
  TrendingUp,
  DollarSign,
  Edit
} from 'lucide-react';
import { formatCurrency, formatDateRanges } from '@/lib/utils';
import { marketRegionLabel } from '@/lib/markets/market-region';
import { formatClockTime, formatClockTimeRange, formatDisplayDateRange } from '@/lib/presentation/formatters';
import { InteractionButtons } from '@/components/sales/InteractionButtons';
import { TransactionWorkspace } from '@/components/sales/TransactionWorkspace';
import { DailyTransactionLog } from '@/components/markets/DailyTransactionLog';
import { DailyRevenueStats } from '@/components/markets/DailyRevenueStats';
import { AddRevenueDialog } from '@/components/markets/AddRevenueDialog';
import { DailyDealsModal } from '@/components/markets/DailyDealsModal';
import { MarketFieldOpsSection } from '@/components/markets/MarketFieldOpsSection';
import { MarketWorkspaceNavigation } from '@/components/markets/MarketWorkspaceNavigation';
import { MarketWorkspaceSummary } from '@/components/markets/MarketWorkspaceSummary';
import { MarketOperatingSessionControl } from '@/components/markets/MarketOperatingSessionControl';
import { OperatingInteractionPanel } from '@/components/markets/OperatingInteractionPanel';
import { OperatingMarketWorkbench } from '@/components/markets/OperatingMarketWorkbench';
import { SalesPhotoEvidenceFlowDialog } from '@/components/markets/SalesPhotoEvidenceFlowDialog';
import { SyncStatusIndicator } from '@/components/common/SyncStatusIndicator';
import { useRoleContext } from '@/lib/role-context';
import { useSalesPhotoEvidenceFlow } from '@/hooks/useSalesPhotoEvidenceFlow';
import { useAuth } from '@/lib/supabase/auth-context';
import { updateMarket, useMarketStatsFromProjection } from '@/lib/db/hooks';
import { getActiveDealEventsForMarket } from '@/lib/events/active-event-service';
import { countDealRecordsByDate, getDealEventDate } from '@/lib/markets/event-view-utils';
import {
  getDefaultStaffMarketWorkspaceView,
  type StaffMarketWorkspaceView,
} from '@/lib/markets/market-workspace';
import { deriveRoleCapabilities, hasCapability } from '@/lib/permissions/role-capabilities';
import { useMarketOperatingSession } from '@/hooks/useMarketOperatingSession';
import { resolveWorkspace, type WorkspaceTask } from '@/lib/markets/workspace-resolver';
import { MarketSaleReceipt } from './MarketSaleReceipt';
import { formatSalesPaymentMethod } from '@/lib/sales/payment-methods';
import type { SalesTransactionSummary } from '@/lib/sales/sale-summary';
import type { SalesPhotoEvidenceRuntimeResultHandler } from '@/lib/sales/photo-evidence-runtime-enqueue';
import type { LocalPendingSalesPhotoEvidenceCreation } from '@/lib/sales/photo-evidence-pending-creation';
import type { Market, Event, DealClosedPayload } from '@/types/db';

const EditMarketForm = dynamic(() =>
  import('@/components/markets/EditMarketForm').then(module => module.EditMarketForm)
);

interface StaffMarketDetailViewProps {
  market: Market;
  initialPhotoEvidenceView?: 'pending_list';
  initialTask?: WorkspaceTask | null;
  reportDate?: string | null;
  onInitialModeConsumed?: () => void;
  returnTo?: string | null;
}

export function StaffMarketDetailView({
  market, initialPhotoEvidenceView: requestedPhotoView, initialTask, reportDate, onInitialModeConsumed, returnTo,
}: StaffMarketDetailViewProps) {
  const marketId = market.id!;
  const { user } = useAuth();
  const { userRole, isOwner, isLoading: isRoleLoading, roleRefreshState } = useRoleContext();
  // Disclosure follows the resolved data level, not the role's write abilities.
  const canReadSales = roleRefreshState.isAuthorizationFresh && roleRefreshState.syncInfoLevel >= 2;
  const roleCapabilities = deriveRoleCapabilities({
    isOwner,
    staffRole: userRole.staffRole,
  });
  const canRecordInteraction =
    !isRoleLoading && hasCapability(roleCapabilities, 'canRecordInteraction') && roleRefreshState.isAuthorizationFresh;
  const canEditMarketBasic =
    !isRoleLoading && hasCapability(roleCapabilities, 'canEditMarketBasic');
  const canManageFieldNotes =
    !isRoleLoading && hasCapability(roleCapabilities, 'canManageFieldNotes');
  const canManageChecklist =
    !isRoleLoading && hasCapability(roleCapabilities, 'canManageChecklist');
  const canToggleChecklistItem =
    !isRoleLoading && hasCapability(roleCapabilities, 'canToggleChecklistItem');
  const canEditOwnRecord =
    !isRoleLoading && hasCapability(roleCapabilities, 'canEditOwnSameDayRecord');
  const canDeleteOwnRecord =
    !isRoleLoading && hasCapability(roleCapabilities, 'canDeleteOwnSameDayRecord');
  const canRecordDeal =
    !isRoleLoading && hasCapability(roleCapabilities, 'canRecordDeal') && roleRefreshState.isAuthorizationFresh &&
    !!userRole.ownerId && userRole.ownerId === (market.relationship_owner_id ?? market.owner_id);
  const isManagerRole = userRole.staffRole === 'manager';
  const deleteActorId = canDeleteOwnRecord && !isManagerRole ? user?.id : undefined;
  const [showEditMarketForm, setShowEditMarketForm] = useState(false);
  const [isUpdatingOperationSession, setIsUpdatingOperationSession] = useState(false);
  const operatingSession = useMarketOperatingSession(market);
  const isOperating = operatingSession.canRecordLiveActivity;
  const workspacePhase = operatingSession.workspacePhase;
  const workspace = resolveWorkspace({
    market, session: operatingSession, task: initialTask, viewDate: reportDate, returnTo, isStaff: true,
    staffCanRecordDeal: canRecordDeal, staffCanReadSales: canReadSales, canOpenPhotos: canRecordDeal,
  });
  const initialTransactionMode = workspace.transactionMode;
  const initialPhotoEvidenceView = canRecordDeal ? requestedPhotoView : undefined;
  const transactionScope = {
    userId: user?.id, brandId: market.relationship_owner_id ?? market.owner_id ?? userRole.ownerId ?? undefined,
    sessionDate: workspace.sessionDate ?? undefined,
  };
  const operatingStatus = {
    status: isOperating
      ? 'operating'
      : operatingSession.workspacePhase === 'ended'
        ? 'closed'
        : 'not_started',
    label: operatingSession.label,
    color: isOperating
      ? 'bg-primary text-white'
      : operatingSession.workspacePhase === 'ended'
        ? 'bg-gray-100 text-muted-foreground'
        : 'bg-soft-yellow text-secondary',
  } as const;
  const [workspaceView, setWorkspaceView] = useState<StaffMarketWorkspaceView>(() =>
    workspace.zone === 'records' || workspace.zone === 'tasks' || workspace.zone === 'live'
      ? workspace.zone : getDefaultStaffMarketWorkspaceView(workspacePhase)
  );
  useEffect(() => {
    if (!initialTask || !workspace.taskAllowed) return;
    if (workspace.zone === 'records' || workspace.zone === 'tasks' || workspace.zone === 'live') {
      setWorkspaceView(workspace.zone);
    }
  }, [initialTask, reportDate, workspace.taskAllowed, workspace.zone]);

  const handleStartEarlyOperation = useCallback(async () => {
    if (
      !canEditMarketBasic ||
      !operatingSession.canStartEarly ||
      !operatingSession.sessionDate ||
      isUpdatingOperationSession
    ) return;

    setIsUpdatingOperationSession(true);
    try {
      await updateMarket(marketId, {
        operationPhase: 'operating',
        operationSessionDate: operatingSession.sessionDate,
      });
      setWorkspaceView('live');
      toast.success('已提前開始今日營業');
    } catch (error) {
      console.error('提前開始營業失敗：', error);
      toast.error('無法提前開始營業，請稍後再試');
    } finally {
      setIsUpdatingOperationSession(false);
    }
  }, [canEditMarketBasic, isUpdatingOperationSession, marketId, operatingSession]);

  const salesPhotoEvidenceRequired = Boolean(market.salesPhotoEvidenceRequired);
  const addRevenueSalesPhotoEvidenceContext = {
    ownerId: market.relationship_owner_id ?? market.owner_id ?? userRole.ownerId ?? null,
    marketRequiresEvidence: salesPhotoEvidenceRequired,
    capturedByStaffId: isOwner ? null : user?.id ?? null,
  };

  // ✅ 員工核心工作功能：補登收入 / 每日成交記錄彈窗
  const [showAddRevenueDialog, setShowAddRevenueDialog] = useState(false);
  const [showDailyDealsModal, setShowDailyDealsModal] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [dealEvents, setDealEvents] = useState<Event<DealClosedPayload>[]>([]);
  const dealRecordCountByDate = useMemo(() => countDealRecordsByDate(dealEvents), [dealEvents]);

  const photoEvidenceActorId = user?.id;
  const isLocalSalesPhotoEvidenceCaptureAllowed = useCallback(
    (item: LocalPendingSalesPhotoEvidenceCreation) => {
      return Boolean(
        photoEvidenceActorId &&
        item.marketId === marketId &&
        item.ownerId === addRevenueSalesPhotoEvidenceContext.ownerId &&
        (isOwner ? item.ownerId === photoEvidenceActorId : item.capturedByStaffId === photoEvidenceActorId)
      );
    },
    [addRevenueSalesPhotoEvidenceContext.ownerId, isOwner, marketId, photoEvidenceActorId]
  );

  const salesPhotoEvidenceFlow = useSalesPhotoEvidenceFlow({
    marketId,
    actorId: user?.id,
    canHandleItem: isLocalSalesPhotoEvidenceCaptureAllowed,
    initialView: initialPhotoEvidenceView,
  });
  const [receipt, setReceipt] = useState<{ session: string | null; sale: SalesTransactionSummary } | null>(null);
  const handleSalesPhotoEvidenceResult = salesPhotoEvidenceFlow.handleSalesPhotoEvidenceResult;
  const handleLiveSaleResult: SalesPhotoEvidenceRuntimeResultHandler = result => {
    if (canReadSales && canRecordDeal) setReceipt({ session: workspace.sessionDate, sale: result.transaction });
    return handleSalesPhotoEvidenceResult(result);
  };
  const handleOpenPendingSalesPhotoEvidence = salesPhotoEvidenceFlow.openPendingList;

  // ✅ 載入成交事件（從 db.events 讀取，員工呼叫 OK）
  useEffect(() => {
    let cancelled = false;
    if (!canReadSales) {
      setDealEvents([]);
      return;
    }
    (async () => {
      try {
        const allDeals = await getActiveDealEventsForMarket(marketId);
        // 篩選在市集日期範圍內的 deals
        const marketDates = market.dates && market.dates.length > 0
          ? market.dates
          : (() => {
              const dates: string[] = [];
              const start = new Date(market.startDate);
              const end = new Date(market.endDate);
              for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
                const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                dates.push(dateStr);
              }
              return dates;
            })();
        if (!cancelled) {
          const filtered = allDeals.filter(e => marketDates.includes(getDealEventDate(e)));
          setDealEvents(filtered);
        }
      } catch (error) {
        console.error('員工詳情頁載入成交事件失敗:', error);
      }
    })();
    return () => { cancelled = true; };
  }, [canReadSales, marketId, market.dates, market.startDate, market.endDate]);

  const getDealsByDate = (date: string) => {
    return dealEvents.filter(deal => getDealEventDate(deal) === date);
  };

  const handleOpenAddRevenue = (date: string) => {
    if (!canRecordDeal) return;
    setSelectedDate(date);
    setShowAddRevenueDialog(true);
  };
  const handleCloseAddRevenue = () => {
    setShowAddRevenueDialog(false);
    setSelectedDate('');
  };
  const handleDateClick = (date: string) => {
    if (!canReadSales) return;
    setSelectedDate(date);
    setShowDailyDealsModal(true);
  };
  const handleCloseDailyDeals = () => {
    setShowDailyDealsModal(false);
    setSelectedDate('');
  };

  // ✅ 員工端總計改用 dailyStats 算出（C3.4 reset 過的 market.total* 為 0）
  // useMarketStatsFromProjection 從 db.dailyStats 加總，與老闆頁同來源
  const stats = useMarketStatsFromProjection(market);

  return (
    <div className="min-h-screen bg-mist-canvas pb-20 text-atelier-ink">
      <header className="japanese-gradient-header japanese-gradient-header-staff rounded-b-card px-4 pb-4 pt-[calc(.5rem+env(safe-area-inset-top))] text-white">
        <div className="mx-auto max-w-5xl">
          <div className="relative sm:flex sm:items-start sm:justify-between sm:gap-3">
            <div className="flex min-w-0 flex-1 flex-col items-start gap-3 sm:flex-row">
              <MarketReturnLink returnTo={returnTo} />
              <div className="min-w-0 flex-1">
                <h1 className="break-words text-xl font-semibold leading-snug text-white sm:text-2xl">{market.name}</h1>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-white">
                  {/* 日期 */}
                  <div className="flex items-start gap-1.5">
                    <Calendar className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                    <span className="flex-1">
                      {market.dates && market.dates.length > 0 
                        ? formatDateRanges(market.dates)
                        : formatDisplayDateRange(market.startDate, market.endDate)
                      }
                    </span>
                  </div>
                  {/* 地點 */}
                  <div className="flex min-w-0 items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 flex-shrink-0" />
                    <span className="shrink-0 rounded-md bg-transparent px-1.5 text-xs">{marketRegionLabel(market.regionCode)}</span>
                    <span className="truncate">{market.location}</span>
                  </div>
                </div>
              </div>
            </div>
            
            <div className="absolute right-0 top-0 flex shrink-0 items-center gap-1 sm:static">
              {/* ✅ 同步狀態指示器 */}
              <SyncStatusIndicator tone="default" />
              {canEditMarketBasic && (
                <button
                  onClick={() => setShowEditMarketForm(true)}
                  className="flex min-h-11 items-center gap-1.5 rounded-control bg-atelier-paper px-3 text-sm font-medium text-atelier-ink shadow-sm transition-colors hover:bg-atelier-blue-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <Edit className="w-4 h-4" />
                  編輯
                </button>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Content */}
      <div className="mx-auto max-w-5xl px-4 pb-6">
        <MarketWorkspaceNavigation
          value={workspaceView}
          onChange={setWorkspaceView}
          ariaLabel="員工市集工作台"
          panelId="staff-market-workspace-panel"
          items={[
            { id: 'live', label: '現場', icon: Store, badge: salesPhotoEvidenceFlow.pendingCount },
            { id: 'records', label: '紀錄', icon: Clock },
            { id: 'tasks', label: '任務', icon: ClipboardCheck },
          ]}
        />

        <div id="staff-market-workspace-panel" role="tabpanel" aria-labelledby={`staff-market-workspace-panel-tab-${workspaceView}`}>
        {workspace.disabledReason && <p className="mb-3 rounded-control bg-mist-soft p-3 text-sm" role="status">{workspace.disabledReason}</p>}
        <MarketWorkspaceSummary
          disclosure={isOperating && workspaceView === 'live' && canReadSales ? '本場小計' : undefined}
          phase={workspacePhase}
          phaseLabel={isOperating && workspace.sessionDate ? `${operatingSession.label} · ${workspace.sessionDate.slice(5).replace('-', '/')} 營業日` : operatingSession.label}
          operatingTime={formatClockTimeRange(market.operatingStartTime, market.operatingEndTime) || null}
          compactOnMobile={workspacePhase === 'operating' && workspaceView === 'live'}
          items={!canReadSales
            ? [
                { label: '開始', value: formatClockTime(market.operatingStartTime) || '--' },
                { label: '結束', value: formatClockTime(market.operatingEndTime) || '--' },
              ]
            : workspaceView === 'tasks'
            ? [
                { label: '開始', value: formatClockTime(market.operatingStartTime) || '--' },
                { label: '結束', value: formatClockTime(market.operatingEndTime) || '--' },
                { label: '待補照片', value: salesPhotoEvidenceFlow.pendingCount },
              ]
            : [
                { label: '整場收入', value: formatCurrency(stats?.totalRevenue ?? 0), emphasis: true },
                { label: '成交', value: stats?.totalDeals ?? 0 },
                {
                  label: '待補照片',
                  value: salesPhotoEvidenceFlow.pendingCount > 0
                    ? `${salesPhotoEvidenceFlow.pendingCount} 筆`
                    : '照片已齊',
                  onClick: canRecordDeal && workspaceView === 'live' && salesPhotoEvidenceFlow.pendingCount > 0
                    ? handleOpenPendingSalesPhotoEvidence
                    : undefined,
                  actionLabel: `處理 ${salesPhotoEvidenceFlow.pendingCount} 筆待補照片`,
                },
              ]}
        />

        {workspaceView === 'live' && ['early-window', 'closed'].includes(operatingSession.phase) && (
          <MarketOperatingSessionControl
            session={operatingSession}
            canManage={canEditMarketBasic}
            isUpdating={isUpdatingOperationSession}
            onStartEarly={handleStartEarlyOperation}
          />
        )}

        {workspaceView === 'live' && !isOperating && ![
          'early-window',
          'closed',
        ].includes(operatingSession.phase) && (
          <div className="mb-4 flex items-start gap-3 rounded-lg border border-border bg-white px-4 py-3 text-sm text-muted-foreground">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-secondary" />
            <span>{operatingSession.message}</span>
          </div>
        )}

        {/* ✅ 營業中時的操作區 - 員工核心工作功能 */}
        {workspaceView === 'live' && isOperating && (
          <>
            {canRecordDeal && canReadSales && receipt && receipt.session === workspace.sessionDate && (
              <MarketSaleReceipt
                dealEventId={receipt.sale.dealEventId}
                amount={receipt.sale.totalAmount}
                paymentLabel={formatSalesPaymentMethod(receipt.sale.paymentMethod)}
                totalRevenue={stats?.totalRevenue ?? market.totalRevenue ?? 0}
                onReview={() => setWorkspaceView('records')}
              />
            )}
            {canRecordInteraction && (
              <OperatingInteractionPanel
                marketId={marketId}
                onInteractionRecorded={() => {
                  window.dispatchEvent(new Event('interaction-recorded'));
                }}
              />
            )}

            <OperatingMarketWorkbench
              marketId={marketId}
              marketName={market.name}
              marketReturnTo={returnTo}
              initialMode={initialTransactionMode}
              scope={transactionScope}
              onInitialModeConsumed={onInitialModeConsumed}
              canRecordDeal={canRecordDeal}
              salesPhotoEvidenceRequired={salesPhotoEvidenceRequired}
              pendingPhotoCount={salesPhotoEvidenceFlow.pendingCount}
              onOpenPendingPhotos={handleOpenPendingSalesPhotoEvidence}
              salesPhotoEvidenceContext={addRevenueSalesPhotoEvidenceContext}
              onSalesPhotoEvidenceResult={handleLiveSaleResult}
              hideProfit
            />

            <div className="lg:hidden">
              {canReadSales && <DailyTransactionLog
                marketId={marketId}
                allowDelete={canDeleteOwnRecord}
                deleteActorId={deleteActorId}
                deleteSameDayOnly={canDeleteOwnRecord}
                limit={5}
                showSummary={false}
                compactEmpty
                title="最近紀錄"
                onViewAll={() => setWorkspaceView('records')}
              />}

              <MarketFieldOpsSection
                marketId={marketId}
                referenceNote={market.notes}
                canManageFieldNotes={canManageFieldNotes}
                canManageChecklist={canManageChecklist}
                canToggleChecklistItem={canToggleChecklistItem}
                collapsibleOnMobile
              />
            </div>

          <div className="hidden items-start gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem]">
            {canRecordDeal && (
              <div className="lg:col-start-1 lg:row-start-1 lg:row-span-2">
              <TransactionWorkspace
                marketId={marketId}
                marketReturnTo={returnTo}
                initialMode={initialTransactionMode}
                scope={transactionScope}
                onInitialModeConsumed={onInitialModeConsumed}
                salesPhotoEvidenceRequired={salesPhotoEvidenceRequired}
                pendingPhotoCount={salesPhotoEvidenceFlow.pendingCount}
                onOpenPendingPhotos={handleOpenPendingSalesPhotoEvidence}
                salesPhotoEvidenceContext={addRevenueSalesPhotoEvidenceContext}
                onSalesPhotoEvidenceResult={handleLiveSaleResult}
                hideProfit
              />
              </div>
            )}

            {canRecordInteraction && (
              <section className="rounded-card border border-atelier-line bg-atelier-paper p-4 shadow-atelier lg:col-start-2 lg:row-start-1">
                <h2 className="mb-3 flex items-center gap-2 text-base font-semibold text-atelier-ink">
                  <TrendingUp className="w-5 h-5 text-primary" />
                  記錄互動
                </h2>
                <InteractionButtons
                  marketId={marketId}
                  onInteractionRecorded={() => {
                    // 重新載入互動數據
                    window.dispatchEvent(new Event('interaction-recorded'));
                  }}
                />
              </section>
            )}

            {canReadSales && <div className="lg:col-start-2 lg:row-start-2">
              <DailyTransactionLog
                marketId={marketId}
                allowDelete={canDeleteOwnRecord}
                deleteActorId={deleteActorId}
                deleteSameDayOnly={canDeleteOwnRecord}
                limit={5}
                showSummary={false}
                compactEmpty
                title="最近紀錄"
                onViewAll={() => setWorkspaceView('records')}
              />
            </div>}
          </div>
          </>
        )}
        
        {/* ✅ 當日流水帳 - 營業中或已結束時顯示 */}
        {workspaceView === 'records' && canReadSales && (
          <div className="mx-auto max-w-3xl">
          <DailyTransactionLog
            marketId={marketId}
            allowDelete={canDeleteOwnRecord}
            deleteActorId={deleteActorId}
            deleteSameDayOnly={canDeleteOwnRecord}
            showSummary
            title="交易紀錄"
          />
          </div>
        )}

        {workspaceView === 'records' && !canReadSales && (
          <p className="mx-auto mb-4 max-w-3xl rounded-card bg-atelier-paper p-4 text-sm text-muted-foreground" role="status">
            {roleRefreshState.isAuthorizationFresh ? '目前權限不提供交易紀錄。' : '正在確認可查看的紀錄。'}
          </p>
        )}

        {(workspaceView === 'records' || workspaceView === 'tasks') && (
          <div className="mx-auto max-w-3xl">
          <MarketFieldOpsSection
            marketId={marketId}
            referenceNote={market.notes}
            canManageFieldNotes={canManageFieldNotes}
            canManageChecklist={canManageChecklist}
            canToggleChecklistItem={canToggleChecklistItem}
          />
          </div>
        )}
        
        {/* 營業狀態卡片 */}
        {workspaceView === 'tasks' && (
        <section className="mx-auto mb-4 max-w-3xl rounded-lg border border-border bg-white p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-medium text-foreground">營業狀態</h2>
            <div className={`px-4 py-2 rounded-full flex items-center gap-2 font-medium text-sm ${operatingStatus.color}`}>
              {operatingStatus.status === 'operating' ? (
                <Store className="w-5 h-5" />
              ) : operatingStatus.status === 'closed' ? (
                <Moon className="w-5 h-5" />
              ) : (
                <Clock className="w-5 h-5" />
              )}
              <span>{operatingStatus.label}</span>
            </div>
          </div>

          {/* 時間軸 */}
          {(market.checkInTime || market.operatingStartTime || market.operatingEndTime || (market.earlyEntryEnabled && market.earlyEntryTime)) ? (
            <div className="space-y-3">
              {/* 提前進場 */}
              {market.earlyEntryEnabled && market.earlyEntryTime && (
                <div className="flex items-center gap-3">
                  <Circle className="w-6 h-6 text-gray-300 flex-shrink-0" />
                  <div className="flex-1 flex items-center justify-between px-4 py-3 rounded-xl bg-primary/10/30 border border-primary/10">
                    <div className="flex items-center gap-3">
                      <DoorOpen className="w-5 h-5 text-primary" />
                      <div>
                        <div className="font-medium text-foreground">提前進場</div>
                        <div className="text-sm text-muted-foreground">{market.earlyEntryTime}</div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 報到 */}
              {market.checkInTime && (
                <div className="flex items-center gap-3">
                  <Circle className="w-6 h-6 text-gray-300 flex-shrink-0" />
                  <div className="flex-1 flex items-center justify-between px-4 py-3 rounded-xl bg-primary/10/30 border border-primary/10">
                    <div className="flex items-center gap-3">
                      <ClipboardCheck className="w-5 h-5 text-primary" />
                      <div>
                        <div className="font-medium text-foreground">報到</div>
                        <div className="text-sm text-muted-foreground">{market.checkInTime}</div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 營業中 */}
              {market.operatingStartTime && market.operatingEndTime && (
                <div className="flex items-center gap-3">
                  <Circle className="w-6 h-6 text-gray-300 flex-shrink-0" />
                  <div className="flex-1 flex items-center justify-between px-4 py-3 rounded-xl bg-primary/10/30 border border-primary/10">
                    <div className="flex items-center gap-3">
                      <Store className="w-5 h-5 text-primary" />
                      <div>
                        <div className="font-medium text-foreground">營業中</div>
                        <div className="text-sm text-muted-foreground">
                          {formatClockTimeRange(market.operatingStartTime, market.operatingEndTime)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 營業結束 */}
              {market.operatingEndTime && (
                <div className="flex items-center gap-3">
                  <Circle className="w-6 h-6 text-gray-300 flex-shrink-0" />
                  <div className="flex-1 flex items-center justify-between px-4 py-3 rounded-xl bg-primary/10/30 border border-primary/10">
                    <div className="flex items-center gap-3">
                      <Moon className="w-5 h-5 text-primary" />
                      <div>
                        <div className="font-medium text-foreground">營業結束</div>
                        <div className="text-sm text-muted-foreground">{formatClockTime(market.operatingEndTime)}</div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-primary/10 border border-primary/20 rounded-xl p-4 text-center">
              <Clock className="w-8 h-8 text-primary mx-auto mb-2 opacity-50" />
              <p className="text-sm text-foreground font-medium mb-1">
                尚未設定時間資訊
              </p>
              <p className="text-xs text-muted-foreground">
                請聯繫老闆設定市集時間
              </p>
            </div>
          )}
        </section>
        )}

        {/* 每日收入明細 - 與老闆頁 DailyRevenueStats 同結構，物理隱藏利潤 */}
        {workspaceView === 'records' && canReadSales && (
        <div className="mx-auto max-w-3xl">
        <DailyRevenueStats
          market={market}
          dealRecordCountByDate={dealRecordCountByDate}
          hideProfit={true}
          focusDate={workspace.viewDate ?? undefined}
          onAddRevenue={handleOpenAddRevenue}
          onDateClick={handleDateClick}
          canAddRevenue={canRecordDeal}
          showTotals={false}
        />
        </div>
        )}

        {/* 承租設備 */}
        {workspaceView === 'tasks' && (
        <section className="mx-auto mb-4 max-w-3xl rounded-lg border border-border bg-white p-4">
          <h2 className="mb-4 text-base font-medium text-foreground">承租設備</h2>
          <div className="space-y-3">
            {/* 保證金 */}
            {market.deposit && market.deposit > 0 && (
              <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-soft-yellow">
                <div className="flex items-center gap-2">
                  <DollarSign className="w-5 h-5 text-secondary" />
                  <div>
                    <span className="text-foreground">保證金</span>
                    <span className="text-xs text-secondary ml-2">(需退款)</span>
                  </div>
                </div>
                <span className="text-sm font-medium text-secondary">
                  {formatCurrency(market.deposit)}
                </span>
              </div>
            )}

            {/* 桌子 */}
            <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-background">
              <div className="flex items-center gap-2">
                <Table className="w-5 h-5 text-primary" />
                <span className="text-foreground">桌子</span>
              </div>
              <span className="text-sm font-medium">
                {market.tableFree ? (
                  <span className="text-primary">免費提供</span>
                ) : market.tableRental && market.tableRental > 0 ? (
                  <span className="text-primary">已承租</span>
                ) : (
                  <span className="text-muted-foreground">自備</span>
                )}
              </span>
            </div>

            {/* 椅子 */}
            <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-background">
              <div className="flex items-center gap-2">
                <Armchair className="w-5 h-5 text-primary" />
                <span className="text-foreground">椅子</span>
              </div>
              <span className="text-sm font-medium">
                {market.chairFree ? (
                  <span className="text-primary">免費提供</span>
                ) : market.chairRental && market.chairRental > 0 ? (
                  <span className="text-primary">已承租</span>
                ) : (
                  <span className="text-muted-foreground">自備</span>
                )}
              </span>
            </div>

            {/* 傘架 */}
            <div className="flex items-center justify-between px-4 py-3 rounded-xl bg-background">
              <div className="flex items-center gap-2">
                <Umbrella className="w-5 h-5 text-primary" />
                <span className="text-foreground">傘架</span>
              </div>
              <span className="text-sm font-medium">
                {market.umbrellaFree ? (
                  <span className="text-primary">免費提供</span>
                ) : market.umbrellaRental && market.umbrellaRental > 0 ? (
                  <span className="text-primary">已承租</span>
                ) : (
                  <span className="text-muted-foreground">自備</span>
                )}
              </span>
            </div>
          </div>
        </section>
        )}
        </div>
      </div>

      {/* 補登收入對話框（透過 DailyRevenueStats 觸發） */}
      <AddRevenueDialog
        key={JSON.stringify([user?.id, transactionScope.brandId, marketId, selectedDate])}
        actorId={user?.id}
        brandId={transactionScope.brandId}
        canRecordDeal={canRecordDeal}
        isOpen={showAddRevenueDialog}
        onClose={handleCloseAddRevenue}
        marketId={marketId}
        selectedDate={selectedDate}
        salesPhotoEvidenceContext={addRevenueSalesPhotoEvidenceContext}
        onSalesPhotoEvidenceResult={handleSalesPhotoEvidenceResult}
      />

      <SalesPhotoEvidenceFlowDialog
        state={salesPhotoEvidenceFlow.state}
        pendingItems={salesPhotoEvidenceFlow.pendingItems}
        isLoadingPendingItems={salesPhotoEvidenceFlow.isLoadingPendingItems}
        pendingItemsError={salesPhotoEvidenceFlow.pendingItemsError}
        pendingScopeMessage={salesPhotoEvidenceFlow.pendingScopeMessage}
        payloadRefreshByQueueId={salesPhotoEvidenceFlow.payloadRefreshByQueueId}
        canHandleItem={isLocalSalesPhotoEvidenceCaptureAllowed}
        onCapture={(item, source) => void salesPhotoEvidenceFlow.capture(item, source)}
        onPreview={salesPhotoEvidenceFlow.openPreview}
        onUpload={(item, payload) => void salesPhotoEvidenceFlow.upload(item, payload)}
        onRefresh={() => void salesPhotoEvidenceFlow.loadPendingItems()}
        onBack={salesPhotoEvidenceFlow.back}
        onClose={salesPhotoEvidenceFlow.close}
      />

      {/* 每日成交記錄彈窗（透過 DailyRevenueStats 觸發） */}
      <DailyDealsModal
        isOpen={showDailyDealsModal && canReadSales}
        onClose={handleCloseDailyDeals}
        date={selectedDate}
        deals={getDealsByDate(selectedDate)}
        onDealClick={() => {
          // 員工不開 DealDetailModal（刪除入口已被 C2.24A 封鎖）
          // 如未來需要顯示詳情，可在這裡實作唯讀 modal
        }}
      />

      {showEditMarketForm && (
        <EditMarketForm
          isOpen
          onClose={() => setShowEditMarketForm(false)}
          market={market}
          mode="manager"
          onSuccess={() => setShowEditMarketForm(false)}
        />
      )}
    </div>
  );
}
