import { resolveMarketOperatingSession } from '@/lib/markets/market-operating-session';
import { assertFreshStaffCapability } from '@/lib/permissions/role-freshness';
import type { DealClosedPayload, Product } from '@/types/db';
import type { db } from '@/lib/db';
import type { LiveScope } from './transaction-drafts';

/** Local callbacks never become part of an event or sync payload. */
export interface LiveSaleGuard {
  scope: LiveScope;
  eventId: string;
  stillAuthorized: () => boolean;
}

export function saleProductAvailable(product: Product, brandId: string) {
  return product.isActive && product.permissions?.can_view !== false &&
    (product.relationship_owner_id ?? product.owner_id) === brandId;
}

export async function assertLiveSale(
  guard: LiveSaleGuard, payload: DealClosedPayload, actor: string | null, store: typeof db
) {
  const { scope } = guard;
  const market = await store.markets.get(scope.marketId);
  if (!market || (market.relationship_owner_id ?? market.owner_id) !== scope.brandId ||
      (actor && actor !== scope.userId) || payload.market_id !== scope.marketId ||
      payload.isBackfill || payload.dealDate !== scope.sessionDate) throw new Error('sale-context-changed');
  const counts = new Map<string, number>();
  for (const item of payload.items) {
    const product = await store.products.get(item.productId);
    const count = (counts.get(item.productId) ?? 0) + item.quantity;
    if (!product || !saleProductAvailable(product, scope.brandId) ||
      product.price !== item.price || !Number.isSafeInteger(count) || item.quantity <= 0 ||
      (!product.unlimitedStock && (product.stock ?? 0) < count)) throw new Error('sale-products-changed');
    counts.set(item.productId, count);
  }
  const session = resolveMarketOperatingSession(market, new Date());
  if (!guard.stillAuthorized() || !session.canRecordLiveActivity ||
    session.sessionDate !== scope.sessionDate) throw new Error('sale-context-changed');
  assertFreshStaffCapability({ userId: scope.userId, eventType: 'deal_closed', payload });
}
