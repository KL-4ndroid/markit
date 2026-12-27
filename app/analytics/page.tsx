'use client';

import { MarketFeeReviewNotice } from '@/components/markets/MarketFeeConflictNotice';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  BarChart3,
  CloudOff,
  FileText,
  PackageSearch,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { toast } from 'sonner';

import { WorkspacePageHeader } from '@/components/layout/WorkspacePageHeader';
import { ActionableInsightsCard } from '@/components/analytics/ActionableInsightsCard';
import { AnalyticsConfidencePanel } from '@/components/analytics/AnalyticsConfidencePanel';
import { AnalyticsKpiRow } from '@/components/analytics/AnalyticsKpiRow';
import { AnalyticsMethodologyDisclosure } from '@/components/analytics/AnalyticsMethodologyDisclosure';
import { AnalyticsSummaryHighlights } from '@/components/analytics/AnalyticsSummaryHighlights';
import { AdvancedAnalysisGate } from '@/components/analytics/AdvancedAnalysisGate';
import { BasicProductRankingCard } from '@/components/analytics/BasicProductRankingCard';
import { DateRangeFilter } from '@/components/analytics/DateRangeFilter';
import { consumeAnalyticsFilters, rememberAnalyticsFilters } from '@/components/analytics/report-return-state';
import { MarketRecapCard } from '@/components/analytics/MarketRecapCard';
import { MarketTrendCard } from '@/components/analytics/MarketTrendCard';
import { RecentMarketRevenuePreview } from '@/components/analytics/RecentMarketRevenuePreview';
import { RegionAnalyticsPanel } from '@/components/analytics/RegionAnalyticsPanel';
import { UpgradePrompt } from '@/components/subscription/UpgradePrompt';
import { IconButton } from '@/components/ui/IconButton';
import { StateView } from '@/components/ui/StateView';
import { Tabs, type TabItem } from '@/components/ui/Tabs';
import { useAccountCapabilities } from '@/hooks/useAccountCapabilities';
import { useAnalyticsCache, useAnalyticsCacheInvalidation } from '@/hooks/useAnalyticsCache';
import { useMarketFinancialReadings } from '@/hooks/useMarketFinancialReadings';
import { SyncStatus } from '@/hooks/useSync';
import { useRoleContext } from '@/lib/role-context';
import { db } from '@/lib/db';
import { useMarkets, useProducts } from '@/lib/db/hooks';
import {
  getActiveDealEventsForMarkets,
  getActiveInteractionEventsForMarkets,
} from '@/lib/events/active-event-service';
import { buildActionableAnalytics } from '@/lib/analytics/actionable-insights';
import { buildAnalyticsConfidencePresentation } from '@/lib/analytics/confidence-presentation';
import { analyzeDataCompleteness } from '@/lib/analytics/data-completeness';
import {
  calculateBasicProductRankingFromEvents,
  type BasicProductRankingResult,
} from '@/lib/analytics/basic-product-ranking';
import { buildMarketRecapReport } from '@/lib/analytics/market-recap';
import { buildMarketTrend } from '@/lib/analytics/market-trend';
import {
  clearMetricsCache,
} from '@/lib/analytics/metrics-engine';
import {
  EMPTY_MARKET_METRICS_VIEW_MODEL,
  applyFinancialReadingsToMetrics,
  loadMarketMetricsViewModel,
  type MarketMetricsViewModel,
} from '@/lib/analytics/market-metrics-view-model';
import { buildRecentMarketRevenuePreview } from '@/lib/analytics/recent-market-revenue-preview';
import {
  resolveAnalyticsSubscriptionView,
  type AnalyticsRange,
  type AnalyticsTab,
} from '@/lib/analytics/subscription-view';
import {
  calculateTopProductsFromEvents,
  createEmptyTopProductsResult,
  type TopProductsResult,
} from '@/lib/analytics/top-products';
import { useSyncContext } from '@/lib/sync-context';
import { evaluateAccountCapabilityClientAccess } from '@/lib/subscription/account-capability-access';
import { useAuth } from '@/lib/supabase/auth-context';
import type { DailyStats, Event } from '@/types/db';
import type { ProductPair } from '@/lib/analytics/types';

const DailyRevenueChart = dynamic(
  () => import('@/components/analytics/DailyRevenueChart').then(module => module.DailyRevenueChart),
  { ssr: false },
);

const TopProductsCard = dynamic(
  () => import('@/components/analytics/TopProductsCard').then(module => module.TopProductsCard),
  { ssr: false },
);

const ProductAffinityCard = dynamic(
  () => import('@/components/analytics/ProductAffinityCard').then(module => module.ProductAffinityCard),
  { ssr: false },
);

const AdvancedAnalyticsSection = dynamic(
  () => import('@/components/analytics/AdvancedAnalyticsSection').then(module => module.AdvancedAnalyticsSection),
  {
    ssr: false,
    loading: () => <StateView title="正在整理進階指標" description="這些比較只會在開啟進階頁籤時運算。" />,
  },
);

interface QueryResult<T> {
  data: T;
  error: string | null;
}

interface SummaryQueryData {
  events: Event[];
  dailyStats: DailyStats[];
}

const ANALYTICS_ROLE_BLOCKED_OWNER_ID = '__analytics_role_blocked__';

const ANALYTICS_TABS: readonly TabItem<AnalyticsTab>[] = [
  { id: 'summary', label: '摘要' },
  { id: 'trends', label: '趨勢' },
  { id: 'products', label: '商品' },
  { id: 'regions', label: '縣市' },
  { id: 'advanced', label: '進階' },
];

function toErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '資料整理失敗';
}

function hasTopProductData(result: TopProductsResult): boolean {
  return Boolean(result.topByQuantity || result.topByRevenue || result.topByProfit);
}

export default function AnalyticsPage() {
  const router = useRouter();
  const { user, session, loading: isAuthLoading } = useAuth();
  const { isStaff, isLoading: isRoleLoading, roleError } = useRoleContext();
  const { status: syncStatus, pendingCount } = useSyncContext();
  const { clearAllCache } = useAnalyticsCache();
  const [dateRange, setDateRange] = useState<AnalyticsRange>('all');
  const [selectedMarketId, setSelectedMarketId] = useState('');
  const [activeTab, setActiveTab] = useState<AnalyticsTab>('summary');
  const [refreshRevision, setRefreshRevision] = useState(0);
  const [isRecalculating, setIsRecalculating] = useState(false);

  useAnalyticsCacheInvalidation();

  const todayString = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  }, []);

  const currentOwnerId = !isRoleLoading && !roleError && !isStaff ? user?.id : undefined;
  useEffect(() => {
    if (!currentOwnerId) return;
    const saved = consumeAnalyticsFilters(currentOwnerId);
    if (!saved) return;
    setActiveTab(saved.tab);
    setDateRange(saved.range);
    setSelectedMarketId(saved.marketId);
  }, [currentOwnerId]);
  const shouldLoadAnalyticsCapability = !isRoleLoading
    && !roleError
    && !isStaff;
  const capabilityQuery = useAccountCapabilities({ traceSource: 'capability.analytics',
    accessToken: session?.access_token,
    enabled: shouldLoadAnalyticsCapability,
  });
  const basicAnalyticsAccess = useMemo(() => (
    evaluateAccountCapabilityClientAccess({
      capabilityResult: capabilityQuery.result,
      authenticated: Boolean(user && session?.access_token),
      ownerWorkspaceAvailable: Boolean(currentOwnerId),
      workspaceOwnerId: currentOwnerId,
      requestedOwnerId: currentOwnerId,
      actorRole: 'owner',
      rolePermission: true,
      feature: 'basicAnalytics',
      operation: 'execute',
      runtimeEnabled: true,
      dataReady: true,
      nowMs: Date.now(),
      network: capabilityQuery.network,
    })
  ), [
    capabilityQuery.network,
    capabilityQuery.result,
    currentOwnerId,
    session?.access_token,
    user,
  ]);
  const advancedAnalyticsAccess = useMemo(() => (
    evaluateAccountCapabilityClientAccess({
      capabilityResult: capabilityQuery.result,
      authenticated: Boolean(user && session?.access_token),
      ownerWorkspaceAvailable: Boolean(currentOwnerId),
      workspaceOwnerId: currentOwnerId,
      requestedOwnerId: currentOwnerId,
      actorRole: 'owner',
      rolePermission: true,
      feature: 'advancedAnalytics',
      operation: 'execute',
      runtimeEnabled: true,
      dataReady: true,
      nowMs: Date.now(),
      network: capabilityQuery.network,
    })
  ), [
    capabilityQuery.network,
    capabilityQuery.result,
    currentOwnerId,
    session?.access_token,
    user,
  ]);
  const analyticsView = useMemo(() => resolveAnalyticsSubscriptionView({
    range: dateRange,
    tab: activeTab,
    basicAccess: basicAnalyticsAccess,
    advancedAccess: advancedAnalyticsAccess,
  }), [
    activeTab,
    advancedAnalyticsAccess,
    basicAnalyticsAccess,
    dateRange,
  ]);
  const isAnalyticsCapabilityLoading = shouldLoadAnalyticsCapability
    && (isAuthLoading || capabilityQuery.isLoading || capabilityQuery.result === null);
  const scopedOwnerId = currentOwnerId ?? ANALYTICS_ROLE_BLOCKED_OWNER_ID;
  const allMarkets = useMarkets({ ownerId: scopedOwnerId });
  const products = useProducts({ ownerId: scopedOwnerId });

  const selectableMarkets = useMemo(() => allMarkets
    .filter(market => {
      if (market.status === 'cancelled' || market.isDeleted) return false;
      const dates = market.dates?.length ? market.dates : [market.startDate];
      return dates.some(date => date <= todayString);
    })
    .sort((left, right) => right.startDate.localeCompare(left.startDate)), [allMarkets, todayString]);

  const markets = useMemo(() => {
    if (dateRange === 'recent3') return selectableMarkets.slice(0, 3);
    if (dateRange === 'recent10') return selectableMarkets.slice(0, 10);
    if (dateRange === 'single') return selectableMarkets.filter(market => market.id === selectedMarketId);
    return selectableMarkets;
  }, [dateRange, selectableMarkets, selectedMarketId]);

  useEffect(() => {
    if (dateRange !== 'single' || !selectableMarkets.length) return;
    if (selectedMarketId && selectableMarkets.some(market => market.id === selectedMarketId)) return;
    setSelectedMarketId(selectableMarkets[0]?.id ?? '');
  }, [dateRange, selectableMarkets, selectedMarketId]);

  const { startDate, endDate } = useMemo(() => {
    const dates = markets.flatMap(market => market.dates?.length
      ? market.dates
      : [market.startDate, market.endDate]);
    if (dates.length === 0) return { startDate: todayString, endDate: todayString };
    return {
      startDate: dates.reduce((earliest, date) => date < earliest ? date : earliest, dates[0]),
      endDate: dates.reduce((latest, date) => date > latest ? date : latest, dates[0]),
    };
  }, [markets, todayString]);

  const marketIds = useMemo(
    () => markets.flatMap(market => market.id ? [market.id] : []),
    [markets],
  );
  const marketIdsKey = marketIds.join('|');
  const productNameKey = products.map(product => `${product.id}:${product.name}`).join('|');
  const validMarketCount = useMemo(
    () => markets.filter(market => (market.totalRevenue ?? 0) > 0).length,
    [markets],
  );
  const recentMarketPreview = useMemo(
    () => analyticsView.canBuildRecentMarketPreview
      ? buildRecentMarketRevenuePreview(markets)
      : null,
    [analyticsView.canBuildRecentMarketPreview, markets],
  );
  const needsMetrics = analyticsView.canComputeMarketMetrics
    && (activeTab === 'summary' || activeTab === 'advanced');

  const metricsResult = useLiveQuery<QueryResult<MarketMetricsViewModel>>(async () => {
    if (!needsMetrics || markets.length === 0) {
      return { data: EMPTY_MARKET_METRICS_VIEW_MODEL, error: null };
    }
    try {
      return { data: await loadMarketMetricsViewModel(markets, db), error: null };
    } catch (error) {
      console.error('分析核心指標失敗:', error);
      return { data: EMPTY_MARKET_METRICS_VIEW_MODEL, error: toErrorMessage(error) };
    }
  }, [needsMetrics, marketIdsKey, refreshRevision]);

  const summaryResult = useLiveQuery<QueryResult<SummaryQueryData>>(async () => {
    if (!analyticsView.canReadSummaryEvents || activeTab !== 'summary' || marketIds.length === 0) {
      return { data: { events: [], dailyStats: [] }, error: null };
    }
    try {
      const marketIdSet = new Set(marketIds);
      const [deals, interactions, stats] = await Promise.all([
        getActiveDealEventsForMarkets(marketIdSet),
        getActiveInteractionEventsForMarkets(marketIdSet),
        db.dailyStats.where('date').between(startDate, endDate, true, true).toArray(),
      ]);
      return {
        data: {
          events: [...deals, ...interactions] as Event[],
          dailyStats: stats.filter(stat => stat.marketId && marketIdSet.has(stat.marketId)),
        },
        error: null,
      };
    } catch (error) {
      console.error('分析摘要資料失敗:', error);
      return { data: { events: [], dailyStats: [] }, error: toErrorMessage(error) };
    }
  }, [activeTab, analyticsView.canReadSummaryEvents, marketIdsKey, startDate, endDate, refreshRevision]);

  const dailyRevenueResult = useLiveQuery<QueryResult<Map<string, number>>>(async () => {
    if (!analyticsView.canReadDailyRevenue || activeTab !== 'trends' || markets.length === 0) {
      return { data: new Map(), error: null };
    }
    try {
      const { calculateDailyRevenue } = await import('@/lib/analytics/product-affinity-engine');
      return { data: await calculateDailyRevenue(markets, db, startDate, endDate), error: null };
    } catch (error) {
      console.error('每日收入趨勢失敗:', error);
      return { data: new Map(), error: toErrorMessage(error) };
    }
  }, [activeTab, analyticsView.canReadDailyRevenue, marketIdsKey, startDate, endDate, refreshRevision]);

  const basicProductRankingResult = useLiveQuery<QueryResult<BasicProductRankingResult | null>>(async () => {
    if (!analyticsView.canReadBasicProductRanking || activeTab !== 'products' || marketIds.length === 0) {
      return { data: null, error: null };
    }
    try {
      const marketIdSet = new Set(marketIds);
      const activeDeals = await getActiveDealEventsForMarkets(marketIdSet);
      const productNames = new Map<string, string>(products.flatMap(product => (
        product.id ? [[product.id, product.name] as [string, string]] : []
      )));
      return {
        data: await calculateBasicProductRankingFromEvents(
          activeDeals,
          marketIdSet,
          async productId => productNames.get(productId),
        ),
        error: null,
      };
    } catch (error) {
      console.error('基本商品排行失敗:', error);
      return { data: null, error: toErrorMessage(error) };
    }
  }, [
    activeTab,
    analyticsView.canReadBasicProductRanking,
    marketIdsKey,
    productNameKey,
    refreshRevision,
  ]);

  const topProductsResult = useLiveQuery<QueryResult<TopProductsResult>>(async () => {
    if (!analyticsView.canReadFullProductRanking || activeTab !== 'products' || marketIds.length === 0) {
      return { data: createEmptyTopProductsResult(), error: null };
    }
    try {
      const marketIdSet = new Set(marketIds);
      const activeDeals = await getActiveDealEventsForMarkets(marketIdSet);
      const productNames = new Map<string, string>(products.flatMap(product => (
        product.id ? [[product.id, product.name] as [string, string]] : []
      )));
      return {
        data: await calculateTopProductsFromEvents(
          activeDeals,
          marketIdSet,
          async productId => productNames.get(productId),
        ),
        error: null,
      };
    } catch (error) {
      console.error('商品排行分析失敗:', error);
      return { data: createEmptyTopProductsResult(), error: toErrorMessage(error) };
    }
  }, [activeTab, analyticsView.canReadFullProductRanking, marketIdsKey, productNameKey, refreshRevision]);

  const affinityResult = useLiveQuery<QueryResult<ProductPair[]>>(async () => {
    if (!analyticsView.canReadProductAffinity || activeTab !== 'products' || validMarketCount < 15) {
      return { data: [], error: null };
    }
    try {
      const { calculateProductAffinity } = await import('@/lib/analytics/product-affinity-engine');
      return { data: await calculateProductAffinity(markets, db), error: null };
    } catch (error) {
      console.error('商品關聯分析失敗:', error);
      return { data: [], error: toErrorMessage(error) };
    }
  }, [activeTab, analyticsView.canReadProductAffinity, marketIdsKey, validMarketCount, refreshRevision]);

  const finance = useMarketFinancialReadings(currentOwnerId ?? '', markets,
    Boolean(currentOwnerId) && (analyticsView.canComputeMarketMetrics || analyticsView.canComputeFullMarketTrend), todayString);
  const reviewedMetrics = useMemo(() => applyFinancialReadingsToMetrics(metricsResult?.data ?? EMPTY_MARKET_METRICS_VIEW_MODEL, finance.readings), [metricsResult, finance.readings]);
  const financeComplete = markets.length > 0 && markets.every(market => finance.readings.get(market.id ?? '')?.status === 'ready');
  const analyticsInput = useMemo(() => ({
    markets: analyticsView.canReadSummaryEvents ? markets : [],
    events: analyticsView.canReadSummaryEvents ? summaryResult?.data.events ?? [] : [],
    dailyStats: analyticsView.canReadSummaryEvents ? summaryResult?.data.dailyStats ?? [] : [],
    products: analyticsView.canReadSummaryEvents ? products : [],
    financialReadings: finance.readings,
    asOfDate: todayString,
  }), [analyticsView.canReadSummaryEvents, markets, products, summaryResult, finance.readings, todayString]);
  const dataCompleteness = useMemo(
    () => analyzeDataCompleteness(analyticsInput),
    [analyticsInput],
  );
  const confidencePresentation = useMemo(
    () => buildAnalyticsConfidencePresentation({
      validMarketCount,
      dataCompleteness,
      hasPendingSync: pendingCount > 0 || syncStatus === SyncStatus.ERROR,
    }),
    [dataCompleteness, pendingCount, syncStatus, validMarketCount],
  );
  const summaryKpis = useMemo(() => ({
    totalRevenue: markets.reduce((sum, market) => sum + (market.totalRevenue ?? 0), 0),
    totalDeals: markets.reduce((sum, market) => sum + (market.totalDeals ?? 0), 0),
  }), [markets]);
  const actionableAnalytics = useMemo(
    () => analyticsView.canComputeActionableInsights ? buildActionableAnalytics(analyticsInput) : null,
    [analyticsInput, analyticsView.canComputeActionableInsights],
  );
  const marketRecap = useMemo(
    () => analyticsView.canComputeMarketRecap ? buildMarketRecapReport(analyticsInput) : null,
    [analyticsInput, analyticsView.canComputeMarketRecap],
  );
  const marketTrend = useMemo(
    () => analyticsView.canComputeFullMarketTrend ? buildMarketTrend(markets, finance.readings) : null,
    [analyticsView.canComputeFullMarketTrend, markets, finance.readings],
  );

  const handleRecalculate = async () => {
    setIsRecalculating(true);
    try {
      clearAllCache();
      clearMetricsCache();
      setRefreshRevision(revision => revision + 1);
      toast.success('分析資料已重新整理');
    } catch (error) {
      console.error('重新整理分析失敗:', error);
      toast.error('重新整理失敗，請稍後再試');
    } finally {
      setIsRecalculating(false);
    }
  };

  if (isRoleLoading) {
    return <div className="mx-auto mt-10 max-w-xl space-y-4 px-4" aria-busy="true" aria-label="正在確認分析權限"><div className="h-8 w-40 animate-pulse rounded-control bg-muted" /><div className="grid grid-cols-2 gap-3">{[1,2,3,4].map(i=><div key={i} className="h-24 animate-pulse rounded-card bg-muted" />)}</div><div className="h-48 animate-pulse rounded-card bg-muted" /></div>;
  }

  if (roleError || isStaff) {
    return (
      <div className="mx-auto flex min-h-screen max-w-xl items-center px-4 py-10">
        <StateView
          className="w-full"
          icon={<ShieldAlert className="h-5 w-5" aria-hidden="true" />}
          title="分析功能僅限老闆使用"
          description="分析包含營收、成本與利潤資料，員工帳號不會載入這些內容。"
        />
      </div>
    );
  }

  const isPotentiallyStale = pendingCount > 0
    || syncStatus === SyncStatus.ERROR
    || syncStatus === SyncStatus.OFFLINE;

  return (
    <div className="min-h-screen bg-mist-canvas text-mist-ink">
      <WorkspacePageHeader
        title="分析"
        eyebrow="市集回顧"
        icon={BarChart3}
        widthMode="report"
        action={(
          <IconButton
            label="重新整理分析"
            tooltip="重新整理"
            tone="inverse"
            disabled={isRecalculating}
            icon={<RefreshCw className={`h-5 w-5 ${isRecalculating ? 'animate-spin' : ''}`} aria-hidden="true" />}
            onClick={() => void handleRecalculate()}
          />
        )}
      />

      <div className="mx-auto max-w-7xl px-4 pb-10 pt-3 sm:px-6">
        <section className="space-y-3 lg:sticky lg:top-3 lg:z-20 lg:rounded-card lg:border lg:border-atelier-line lg:bg-atelier-paper lg:p-3" aria-label="分析範圍與內容">
          <Tabs
            items={ANALYTICS_TABS}
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel="分析內容"
            className="max-sm:[&>button]:px-2"
          />
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            {activeTab !== 'regions' && <DateRangeFilter
              value={dateRange}
              onChange={setDateRange}
              markets={selectableMarkets}
              selectedMarketId={selectedMarketId}
              onMarketChange={setSelectedMarketId}
            />}
            {!isStaff && !isRoleLoading && !roleError && (
              <Link
                href="/reports/settlement"
                onClick={event => {
                  if (!currentOwnerId || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                  rememberAnalyticsFilters(currentOwnerId, { tab: activeTab, range: dateRange, marketId: selectedMarketId });
                }}
                className="ml-auto inline-flex min-h-11 items-center gap-2 rounded-control px-2 text-sm font-medium text-primary hover:bg-primary/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
              >
                <FileText className="h-4 w-4 shrink-0" aria-hidden="true" />查看完整報告
              </Link>
            )}
          </div>
        </section>

        {isPotentiallyStale && (
          <section className="mt-4 flex items-start gap-3 rounded-card border border-status-warn-border bg-status-warn-bg px-4 py-3 text-sm">
            <CloudOff className="mt-0.5 h-5 w-5 shrink-0 text-status-warn-text" aria-hidden="true" />
            <div>
              <p className="font-medium text-foreground">目前顯示這台裝置的資料</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">
                {pendingCount > 0 ? `${pendingCount} 筆變更仍在等待同步，` : ''}連線恢復後數字可能更新。
              </p>
            </div>
          </section>
        )}

        {(activeTab === 'regions' ? allMarkets.length === 0 : markets.length === 0) ? (
          <StateView
            className="mt-5"
            icon={<BarChart3 className="h-5 w-5" aria-hidden="true" />}
            title="目前範圍沒有可分析的市集"
            description="調整分析範圍，或完成第一場市集的營運紀錄。"
          />
        ) : isAnalyticsCapabilityLoading ? (
          <StateView
            className="mt-5"
            title="正在確認分析權限"
            description="完成後會依方案載入可使用的分析範圍。"
          />
        ) : analyticsView.blockDecision ? (
          <div className="mt-5">
            <UpgradePrompt
              reason={analyticsView.blockDecision.reason}
              requiredPlan={analyticsView.blockDecision.requiredPlan}
              showClose={false}
              onRetry={capabilityQuery.result?.ok === false && capabilityQuery.result.retryable
                ? capabilityQuery.refresh
                : undefined}
              isRetrying={capabilityQuery.isLoading}
            />
          </div>
        ) : (
          <div className="mt-3 space-y-4 lg:mt-5 lg:space-y-5">
            <MarketFeeReviewNotice markets={markets} />
            {finance.error && <div role="status" className="rounded-control border border-border bg-atelier-paper p-4 text-sm text-muted-foreground">
              <p>{finance.error}</p>
              <button type="button" onClick={() => void finance.refresh()} className="mt-2 min-h-11 font-medium text-primary underline">重新讀取成本核對</button>
            </div>}
            {activeTab !== 'regions' && <AnalyticsKpiRow
              marketCount={validMarketCount}
              totalRevenue={summaryKpis.totalRevenue}
              totalDeals={summaryKpis.totalDeals}
              confidenceLabel={confidencePresentation.label}
            />}
            {activeTab === 'regions' && currentOwnerId && advancedAnalyticsAccess.allowed && (
              <RegionAnalyticsPanel key={currentOwnerId} ownerId={currentOwnerId} markets={allMarkets} today={todayString}
                productNames={new Map(products.flatMap(p=>p.id?[[p.id,p.name] as [string,string]]:[]))} refreshRevision={refreshRevision}/>
            )}
            {activeTab === 'summary' && (
              analyticsView.mode === 'free_preview' && recentMarketPreview ? (
                <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(280px,0.65fr)] lg:items-start">
                  <div><RecentMarketRevenuePreview preview={recentMarketPreview} /></div>
                  <div className="space-y-5"><AnalyticsConfidencePanel presentation={confidencePresentation} /></div>
                  {analyticsView.previewUpgradeDecision && (
                    <div className="lg:col-span-2"><UpgradePrompt
                        reason={analyticsView.previewUpgradeDecision.reason}
                        requiredPlan={analyticsView.previewUpgradeDecision.requiredPlan}
                        showClose={false}
                      /></div>
                  )}
                </div>
              ) : summaryResult === undefined || metricsResult === undefined || finance.loading ? (
                <StateView title="正在整理摘要" description="只會讀取目前範圍內的成交、互動與統計資料。" />
              ) : summaryResult.error || metricsResult.error ? (
                <StateView
                  icon={<AlertCircle className="h-5 w-5" aria-hidden="true" />}
                  title="摘要暫時無法完成"
                  description={summaryResult.error ?? metricsResult.error ?? undefined}
                />
              ) : (
                <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)] lg:items-start">
                  <div className="min-w-0">
                    {dateRange === 'single'
                      ? marketRecap && <MarketRecapCard report={marketRecap} />
                      : actionableAnalytics && (
                        <ActionableInsightsCard
                          result={actionableAnalytics}
                          isPreliminary={confidencePresentation.isPreliminary}
                          preliminaryAction={confidencePresentation.missingDataAction}
                        />
                      )}
                  </div>
                  <div className="min-w-0 space-y-5">
                    <details className="rounded-card border border-border bg-atelier-paper p-4">
                      <summary className="min-h-11 cursor-pointer text-sm font-semibold">資料可靠度與計算說明</summary>
                      <AnalyticsConfidencePanel presentation={confidencePresentation} />
                    </details>
                    {confidencePresentation.canShowFormalConclusions ? (
                      <AnalyticsSummaryHighlights viewModel={reviewedMetrics} />
                    ) : null}
                  </div>
                </div>
              )
            )}

            {activeTab === 'trends' && (
              analyticsView.mode === 'free_preview' && recentMarketPreview ? (
                <div className="space-y-5">
                  <RecentMarketRevenuePreview preview={recentMarketPreview} />
                  {analyticsView.previewUpgradeDecision && (
                    <UpgradePrompt
                      reason={analyticsView.previewUpgradeDecision.reason}
                      requiredPlan={analyticsView.previewUpgradeDecision.requiredPlan}
                      showClose={false}
                    />
                  )}
                </div>
              ) : (
                <div className="space-y-5">
                  {marketTrend && confidencePresentation.canShowFormalConclusions && <MarketTrendCard trend={marketTrend} />}
                  {dailyRevenueResult === undefined ? (
                    <StateView title="正在整理每日趨勢" />
                  ) : dailyRevenueResult.error ? (
                    <StateView title="每日趨勢暫時無法完成" description={dailyRevenueResult.error} />
                  ) : (
                    <DailyRevenueChart revenueMap={dailyRevenueResult.data} startDate={startDate} endDate={endDate} />
                  )}
                </div>
              )
            )}

            {activeTab === 'products' && (
              analyticsView.canReadBasicProductRanking ? (
                <div className="space-y-5">
                  {basicProductRankingResult === undefined ? (
                    <StateView title="正在整理基本商品排行" />
                  ) : basicProductRankingResult.error ? (
                    <StateView title="商品分析暫時無法完成" description={basicProductRankingResult.error} />
                  ) : basicProductRankingResult.data === null ? (
                    <StateView
                      icon={<PackageSearch className="h-5 w-5" aria-hidden="true" />}
                      title="尚無商品層級銷售資料"
                      description="成交時選擇售出商品後，這裡會顯示銷量第一的商品。"
                    />
                  ) : confidencePresentation.canShowRankings ? (
                    <BasicProductRankingCard ranking={basicProductRankingResult.data} />
                  ) : (
                    <StateView title="商品排行仍在累積" description={confidencePresentation.missingDataAction} />
                  )}
                  {analyticsView.previewUpgradeDecision && (
                    <UpgradePrompt
                      reason={analyticsView.previewUpgradeDecision.reason}
                      requiredPlan={analyticsView.previewUpgradeDecision.requiredPlan}
                      showClose={false}
                    />
                  )}
                </div>
              ) : topProductsResult === undefined ? (
                <StateView title="正在整理商品表現" />
              ) : topProductsResult.error ? (
                <StateView title="商品分析暫時無法完成" description={topProductsResult.error} />
              ) : !hasTopProductData(topProductsResult.data) ? (
                <StateView
                  icon={<PackageSearch className="h-5 w-5" aria-hidden="true" />}
                  title="尚無商品層級銷售資料"
                  description="成交時選擇售出商品後，這裡會顯示銷量、營收與利潤排行。"
                />
              ) : confidencePresentation.canShowRankings ? (
                <div className="space-y-5">
                  <TopProductsCard
                    topByQuantity={topProductsResult.data.topByQuantity}
                    topByRevenue={topProductsResult.data.topByRevenue}
                    topByProfit={topProductsResult.data.topByProfit}
                  />
                  {validMarketCount < 15 ? (
                    <AdvancedAnalysisGate
                      title="商品關聯需要更多場次"
                      description="商品關聯需要更多場次，才能比較一起售出的商品搭配。"
                      requirement={`目前 ${validMarketCount} 場，累積 15 場後開放商品關聯。`}
                    />
                  ) : affinityResult === undefined ? (
                    <StateView title="正在整理商品關聯" />
                  ) : affinityResult.error ? (
                    <StateView title="商品關聯暫時無法完成" description={affinityResult.error} />
                  ) : (
                    <ProductAffinityCard pairs={affinityResult.data} isLoading={false} />
                  )}
                </div>
              ) : (
                <StateView title="商品排行仍在累積" description={confidencePresentation.missingDataAction} />
              )
            )}

            {activeTab === 'advanced' && (
              metricsResult === undefined || finance.loading ? (
                <StateView title="正在整理進階指標" description="核心指標只會計算一次，再供評分與象限共用。" />
              ) : metricsResult.error ? (
                <StateView title="進階分析暫時無法完成" description={metricsResult.error} />
              ) : (
                <AdvancedAnalyticsSection
                  viewModel={reviewedMetrics}
                  validMarketCount={validMarketCount}
                  canShowFormalConclusions={confidencePresentation.canShowFormalConclusions && financeComplete}
                  missingDataAction={!financeComplete ? '部分場次的收入或成本待確認，請先在場次回顧核對，再查看綜合評分與象限。' : confidencePresentation.missingDataAction}
                />
              )
            )}

            <AnalyticsMethodologyDisclosure />
          </div>
        )}
      </div>
    </div>
  );
}
