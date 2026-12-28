import { receiptDigest } from '@/lib/platform/receipt-digest';
import { canonicalDealJson } from './deal-identity';

export type ReceiptRequest = { eventId: string; brandId: string; marketId: string; digest: string };
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
export function validReceiptRequest(value: unknown): value is ReceiptRequest {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const o = value as Record<string, unknown>;
  return Object.keys(o).length === 4 &&
    [o.eventId, o.brandId, o.marketId].every(id => typeof id === 'string' && uuid.test(id)) &&
    typeof o.digest === 'string' && /^[0-9a-f]{64}$/.test(o.digest);
}

export function isManualBackfill(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') return false;
  const p = payload as Record<string, unknown>;
  return p.isManualEntry === true && p.isBackfill === true && Array.isArray(p.items) &&
    p.items.length === 0 && typeof p.manualCost === 'number' && Number.isFinite(p.manualCost);
}

// Hash the exact cloud representation. Never reconstruct omitted financial fields.
export async function backfillDigest(brandId: string, row: {
  id?: string; actor_id?: string; market_id?: string | null; timestamp: string | number;
  type: string; payload: unknown;
}) {
  const timestamp = typeof row.timestamp === 'string' ? Date.parse(row.timestamp) : row.timestamp;
  if (!Number.isSafeInteger(timestamp)) throw new Error('invalid-receipt-time');
  return receiptDigest(canonicalDealJson({
    version: 1, brandId, id: row.id, actor: row.actor_id, market: row.market_id,
    type: row.type, timestamp, payload: row.payload,
  }));
}
