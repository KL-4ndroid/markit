import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { installSessionStatePort } from '../lib/platform/session-state-capability';
import { consumeAnalyticsFilters, rememberAnalyticsFilters } from '../components/analytics/report-return-state';

const root = join(__dirname, '..');
const pageSource = readFileSync(join(root, 'app/analytics/page.tsx'), 'utf8');
const viewModelSource = readFileSync(
  join(root, 'lib/analytics/market-metrics-view-model.ts'),
  'utf8',
);
const metricsSource = readFileSync(join(root, 'lib/analytics/metrics-engine.ts'), 'utf8');
const subscriptionViewSource = readFileSync(
  join(root, 'lib/analytics/subscription-view.ts'),
  'utf8',
);
const manifestSource = readFileSync(join(root, 'scripts/test-files.txt'), 'utf8');

assert.match(subscriptionViewSource, /type AnalyticsTab = 'summary' \| 'trends' \| 'products' \| 'regions' \| 'advanced'/);
assert.match(pageSource, /label: '縣市'/);
assert.match(pageSource, /label: '摘要'/);
assert.match(pageSource, /label: '趨勢'/);
assert.match(pageSource, /label: '商品'/);
assert.match(pageSource, /label: '進階'/);

assert.match(
  pageSource,
  /const needsMetrics = analyticsView\.canComputeMarketMetrics\s*&& \(activeTab === 'summary' \|\| activeTab === 'advanced'\)/,
);
assert.match(pageSource, /if \(!analyticsView\.canReadSummaryEvents \|\| activeTab !== 'summary'/);
assert.match(pageSource, /if \(!analyticsView\.canReadDailyRevenue \|\| activeTab !== 'trends'/);
assert.match(pageSource, /if \(!analyticsView\.canReadFullProductRanking \|\| activeTab !== 'products'/);
assert.match(pageSource, /dynamic\([\s\S]*DailyRevenueChart/);
assert.match(pageSource, /dynamic\([\s\S]*AdvancedAnalyticsSection/);

assert.match(viewModelSource, /calculateBatchMetrics/);
assert.match(viewModelSource, /composeMarketMetricsViewModel/);
assert.match(viewModelSource, /composeAdvancedMarketMetricsViewModel/);
assert.doesNotMatch(pageSource, /calculateMarketMetrics/);

assert.match(metricsSource, /\.where\('market_id'\)\s*\.anyOf\(marketIds\)/);
assert.match(metricsSource, /preloadedDealEvents/);
assert.match(metricsSource, /metricsCache = new WeakMap<Market, MarketMetrics>\(\)/);

assert.match(pageSource, /isPotentiallyStale/);
assert.match(pageSource, /目前顯示這台裝置的資料/);
assert.match(pageSource, /摘要暫時無法完成/);
assert.match(pageSource, /尚無商品層級銷售資料/);
assert.match(pageSource, /widthMode="report"/);
assert.match(pageSource, /<AnalyticsKpiRow/);
assert.match(pageSource, /<AnalyticsConfidencePanel/);
assert.match(pageSource, /<AnalyticsMethodologyDisclosure/);
assert.match(pageSource, /canShowFormalConclusions/);
assert.match(manifestSource, /tsx tests\/analytics-information-architecture\.test\.ts/);

const data = new Map<string, string>();
const uninstall = installSessionStatePort({
  read: key => data.get(key) ?? null,
  write: (key, value) => { data.set(key, value); },
});
try {
  const origin = { tab: 'products', range: 'single', marketId: 'A' } as const;
  rememberAnalyticsFilters('owner-A', origin);
  assert.equal(consumeAnalyticsFilters('owner-B'), null);
  assert.deepEqual(consumeAnalyticsFilters('owner-A'), origin);
  assert.equal(consumeAnalyticsFilters('owner-A'), null);
  rememberAnalyticsFilters('owner-A', { ...origin, range: 'recent3' });
  assert.deepEqual(consumeAnalyticsFilters('owner-A'), { ...origin, range: 'recent3', marketId: '' });
  for (const key of data.keys()) data.set(key, JSON.stringify({ ...origin, tab: 'invalid' }));
  assert.equal(consumeAnalyticsFilters('owner-A'), null);
} finally {
  uninstall();
}

console.log('PASS analytics information architecture and query boundaries');
