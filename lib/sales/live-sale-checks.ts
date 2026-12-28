import { db } from '@/lib/db';
import { recordDeal } from '@/lib/db/hooks';
import { generateUUID } from '@/lib/db/uuid';
import { buildSalesTransactionSummaryFromEvent } from './sale-summary';
import type { RecordDealForPhotoEvidence } from './photo-evidence-post-sale';
import type { LiveScope } from './transaction-drafts';
import { UnknownResultError } from './submission-controller';

export async function lookupSale(scope: LiveScope, id: string) {
  const event = await db.events.get(id);
  if (!event) return null;
  if (event.type !== 'deal_closed' || event.market_id !== scope.marketId ||
    (event.actor_id !== 'local' && event.actor_id !== scope.userId)) throw new Error('sale-identity-mismatch');
  const summary = buildSalesTransactionSummaryFromEvent(event);
  if (!summary) throw new Error('sale-incomplete');
  return summary;
}

/** Allocate once before entering the writer. A failed local lookup is never proof of absence. */
export function prepareSaleWriter(scope: LiveScope, stillAuthorized: () => boolean) {
  const eventId = generateUUID();
  const writer: RecordDealForPhotoEvidence = async (input, date) => {
    if (!stillAuthorized()) throw new Error('sale-context-changed');
    try {
      return await recordDeal(input, date, { scope, eventId, stillAuthorized });
    } catch (error) {
      if (error instanceof UnknownResultError) throw error;
      let summary;
      try { summary = await lookupSale(scope, eventId); }
      catch { throw new UnknownResultError(eventId); }
      if (!summary) throw error;
      return eventId;
    }
  };
  return { eventId, writer };
}
