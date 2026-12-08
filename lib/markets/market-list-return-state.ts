import { getSessionStatePort } from '@/lib/platform/session-state-capability';
import type { MarketListStage, MarketPreparationFilter } from './market-list-view-model';

export interface MarketListReturnState {
  view: MarketListStage;
  preparationFilter: MarketPreparationFilter;
  scrollY: number;
  searchQuery: string;
}

// No fallback to v1: an unscoped search has no verifiable actor or owner.
export function marketListStateKey(actorId: string, ownerId: string, role: string): string {
  return 'market-list:return-state:v2:' + JSON.stringify([actorId, ownerId, role]);
}

export function isMarketListStage(value: unknown): value is MarketListStage {
  return value === 'active' || value === 'preparing' || value === 'ended' || value === 'cancelled';
}

export function isMarketPreparationFilter(value: unknown): value is MarketPreparationFilter {
  return value === 'all' || value === 'awaiting_decision' || value === 'payment_due';
}

export function readMarketListState(key: string): MarketListReturnState | null {
  try {
    const raw = getSessionStatePort().read(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<MarketListReturnState> | null;
    if (!parsed || !isMarketListStage(parsed.view)) return null;
    return {
      view: parsed.view,
      preparationFilter: isMarketPreparationFilter(parsed.preparationFilter) ? parsed.preparationFilter : 'all',
      scrollY: typeof parsed.scrollY === 'number' && Number.isFinite(parsed.scrollY) ? Math.max(0, parsed.scrollY) : 0,
      searchQuery: typeof parsed.searchQuery === 'string' ? parsed.searchQuery : '',
    };
  } catch { return null; }
}

export function writeMarketListState(key: string, state: MarketListReturnState): void {
  try { getSessionStatePort().write(key, JSON.stringify(state)); } catch { /* Optional view state. */ }
}

export function clampMarketListScroll(position: number, scrollHeight: number, viewportHeight: number): number {
  if (!Number.isFinite(position) || !Number.isFinite(scrollHeight) || !Number.isFinite(viewportHeight)) return 0;
  return Math.max(0, Math.min(position, scrollHeight - viewportHeight));
}
