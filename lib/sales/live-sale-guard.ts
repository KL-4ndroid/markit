import { resolveMarketOperatingSession } from '@/lib/markets/market-operating-session';
import { assertFreshStaffCapability } from '@/lib/permissions/role-freshness';
import type { DealClosedPayload, Product } from '@/types/db';
import type { db } from '@/lib/db';
import type { DraftMode, LiveScope } from './transaction-drafts';
import { assertLiveAmount } from './live-sale-amount';
import { isSalesPaymentMethod } from './payment-methods';

/** Local callbacks never become part of an event or sync payload. */
export interface LiveSaleGuard {
  kind?: 'live';
  scope: LiveScope;
  eventId: string;
  recoveryMode?: DraftMode;
  stillAuthorized: () => boolean;
}

export type BackfillAuthorization = {
  scope: LiveScope;
  stillAuthorized: () => boolean;
};
type BackfillGuard = BackfillAuthorization & { kind: 'backfill'; eventId: string };
export type SaleWriteGuard = LiveSaleGuard | BackfillGuard;

// The selected historical day is intentional. Do not apply the live opening
// hours, current price or remaining-stock rules to a backfill.
export async function assertBackfillSale(
  guard: BackfillGuard, payload: DealClosedPayload, actor: string | null, store: typeof db
) {
  const { userId, brandId, marketId, sessionDate } = guard.scope;
  if (!userId || userId === 'local' || !brandId || !marketId || !sessionDate || actor !== userId ||
      payload.market_id !== marketId || payload.isBackfill !== true || payload.dealDate !== sessionDate) {
    throw new Error('sale-context-changed');
  }
  const market = await store.markets.get(marketId);
  if (!market || (market.relationship_owner_id ?? market.owner_id) !== brandId) throw new Error('sale-context-changed');
  for (const item of payload.items) {
    const product = await store.products.get(item.productId);
    if (!product || (product.relationship_owner_id ?? product.owner_id) !== brandId ||
        product.permissions?.can_view === false) throw new Error('sale-products-changed');
  }
  if (!guard.stillAuthorized()) throw new Error('sale-context-changed');
  assertFreshStaffCapability({ userId, liveBrandId: brandId, eventType: 'deal_closed', payload });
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
      !actor || actor === 'local' || actor !== scope.userId || payload.market_id !== scope.marketId ||
      payload.isBackfill || payload.dealDate !== scope.sessionDate) throw new Error('sale-context-changed');
  assertLiveAmount(payload.isManualEntry === true, payload.items, payload.totalAmount);
  if (guard.recoveryMode && (guard.recoveryMode === 'quick') !== !!payload.isManualEntry) {
    throw new Error('sale-context-changed');
  }
  if (!isSalesPaymentMethod(payload.paymentMethod) || (payload.isManualEntry &&
      (payload.manualRevenue !== payload.totalAmount || payload.manualDealCount !== 1 ||
      (payload.manualCost ?? 0) !== 0))) throw new Error('sale-invalid-amount');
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
  assertFreshStaffCapability({ userId: scope.userId, liveBrandId: scope.brandId, eventType: 'deal_closed', payload });
}
