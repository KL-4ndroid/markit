import { readLegacyMarketFixedCost } from '@/lib/markets/legacy-market-fixed-cost';
import type { Market } from '@/types/db';

function amount(value: number | null | undefined): number {
  return Number.isFinite(value) ? Number(value) : 0;
}

export function calculateTrackedMarketFixedCost(market: Market): number {
  return readLegacyMarketFixedCost(market,'tracked').fixedCost;
}

export function calculateEstimatedMarketNetProfit(market: Market): number {
  const revenue = amount(market.totalRevenue);
  const grossProfit = market.totalProfit == null ? revenue : amount(market.totalProfit);
  const commission = revenue * (amount(market.commissionRate) / 100);

  return grossProfit - calculateTrackedMarketFixedCost(market) - commission;
}
