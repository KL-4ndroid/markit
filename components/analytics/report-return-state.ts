import type { AnalyticsRange, AnalyticsTab } from '@/lib/analytics/subscription-view';
import { getSessionStatePort } from '@/lib/platform/session-state-capability';

export type AnalyticsFilters = {
  tab: AnalyticsTab;
  range: AnalyticsRange;
  marketId: string;
};

const tabs = new Set<AnalyticsTab>(['summary', 'trends', 'products', 'regions', 'advanced']);
const ranges = new Set<AnalyticsRange>(['all', 'recent3', 'recent10', 'single']);
const key = (ownerId: string) => `analytics:report-return:v1:${ownerId}`;

/** Only remember view controls. The page must still resolve role, plan and markets independently. */
export function rememberAnalyticsFilters(ownerId: string, filters: AnalyticsFilters): void {
  if (!ownerId) return;
  try {
    getSessionStatePort().write(key(ownerId), JSON.stringify({
      tab: filters.tab,
      range: filters.range,
      marketId: filters.range === 'single' ? filters.marketId : '',
    }));
  } catch { /* Opening the report does not depend on session storage. */ }
}

export function consumeAnalyticsFilters(ownerId: string): AnalyticsFilters | null {
  if (!ownerId) return null;
  try {
    const port = getSessionStatePort();
    const saved = port.read(key(ownerId));
    if (!saved) return null;
    port.write(key(ownerId), '');
    const value = JSON.parse(saved) as Partial<AnalyticsFilters> | null;
    if (!value?.tab || !tabs.has(value.tab) || !value.range || !ranges.has(value.range)) return null;
    if (typeof value.marketId !== 'string' || value.marketId.length > 256) return null;
    return { tab: value.tab, range: value.range, marketId: value.range === 'single' ? value.marketId : '' };
  } catch {
    return null;
  }
}
