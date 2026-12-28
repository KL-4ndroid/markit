import { db } from '@/lib/db';
import type { DealClosedPayload } from '@/types/db';
import { recordDeal } from '@/lib/db/hooks';
import { generateUUID } from '@/lib/db/uuid';
import { buildSalesTransactionSummaryFromEvent } from './sale-summary';
import type { RecordDealForPhotoEvidence } from './photo-evidence-post-sale';
import type { DraftMode, LiveScope } from './transaction-drafts';
import { putPending, readPending, removePending } from '@/lib/platform/pending-sale';
import { assertFreshStaffCapability } from '@/lib/permissions/role-freshness';
import { assertLiveAmount } from './live-sale-amount';
import { UnknownResultError } from './submission-controller';

export async function lookupSale(scope: LiveScope, id: string) {
  const event = await db.events.get(id);
  if (!event) return null;
  const market = await db.markets.get(scope.marketId);
  const payload = event.payload as DealClosedPayload;
  if (event.id !== id || event.type !== 'deal_closed' || event.market_id !== scope.marketId ||
    !market || (market.relationship_owner_id ?? market.owner_id) !== scope.brandId ||
    payload.market_id !== scope.marketId || payload.dealDate !== scope.sessionDate || payload.isBackfill ||
    event.actor_id === 'local' || event.actor_id !== scope.userId) throw new Error('sale-identity-mismatch');
  const summary = buildSalesTransactionSummaryFromEvent(event);
  assertLiveAmount(!!payload.isManualEntry, payload.items, payload.totalAmount);
  if (!summary) throw new Error('sale-incomplete');
  return summary;
}

/** All tabs serialize the marker transition through the same IDB store as the event.
 * Only a still-prepared ID can be cancelled. It can never subsequently commit.
 * A missing event after the commit boundary is inconclusive, even after a reload. */
export async function settlePending(scope: LiveScope, id: string, active: () => boolean,
  action: 'acknowledge' | 'cancel') {
  return db.transaction('rw', [db.events, db.markets], async () => {
    const event = await db.events.get(id);
    const marker = readPending(scope);
    if (!marker || marker.eventId !== id) return false;
    if (!active()) return false;
    if (action === 'cancel') {
      if (event || marker.phase !== 'prepared') return false;
    } else {
      if (!event || marker.phase !== 'committing' ||
          (marker.mode === 'quick') !== !!event.payload.isManualEntry || !await lookupSale(scope, id)) return false;
    }
    if (!active()) return false;
    return removePending(scope, id);
  });
}

export async function verifyPending(scope: LiveScope, id: string, active: () => boolean) {
  const market = await db.markets.get(scope.marketId);
  if (!market || (market.relationship_owner_id ?? market.owner_id) !== scope.brandId || !active()) {
    throw new Error('sale-context-changed');
  }
  assertFreshStaffCapability({ userId: scope.userId, liveBrandId: scope.brandId, eventType: 'deal_closed' });
  const sale = await lookupSale(scope, id);
  if (!active()) throw new Error('sale-context-changed');
  if (sale) {
    const pending = readPending(scope);
    if (pending && (!await settlePending(scope, id, active, 'acknowledge'))) throw new UnknownResultError(id);
  } else if (!await settlePending(scope, id, active, 'cancel')) {
    throw new UnknownResultError(id);
  }
  return sale;
}

/** Allocate once before entering the writer. A failed local lookup is never proof of absence. */
export function prepareSaleWriter(scope: LiveScope, stillAuthorized: () => boolean, recoveryMode?: DraftMode) {
  const eventId = generateUUID();
  const writer: RecordDealForPhotoEvidence = async (input, date) => {
    if (!stillAuthorized()) throw new Error('sale-context-changed');
    if (recoveryMode) {
      await db.transaction('rw', db.events, async () => {
        // The first completed request, not opening a transaction, acquires its turn.
        if (await db.events.get(eventId)) throw new UnknownResultError(eventId);
        if (!stillAuthorized()) throw new Error('sale-context-changed');
        putPending(scope, eventId, recoveryMode, 'prepared');
      });
    }
    try {
      return await recordDeal(input, date, { scope, eventId, stillAuthorized, recoveryMode });
    } catch (error) {
      if (error instanceof UnknownResultError) throw error;
      // The marker was cancelled by an explicit check in another tab. The
      // comparison failed inside the transaction, so its writes rolled back.
      if (error instanceof Error && error.message === 'sale-marker-conflict') throw error;
      let summary;
      try {
        summary = await lookupSale(scope, eventId);
        if (!summary && recoveryMode && !await settlePending(scope, eventId, () => true, 'cancel')) {
          throw new UnknownResultError(eventId);
        }
      }
      catch { throw new UnknownResultError(eventId); }
      if (!summary) throw error;
      return eventId;
    }
  };
  return { eventId, writer };
}
