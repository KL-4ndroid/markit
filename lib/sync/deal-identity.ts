import { normalizeEventForCloud } from '@/lib/data-mappers';
import type { Event } from '@/types/db';

// Compare the JSON that Postgres receives, ignoring object key order, never line order.
export function canonicalDealJson(value: unknown): string {
  return JSON.stringify(value, (_, part) =>
    part && typeof part === 'object' && !Array.isArray(part)
      ? Object.fromEntries(Object.keys(part).sort().map(key => [key, part[key]])) : part);
}

export function sameCloudDeal(local: Event, remote: Record<string, unknown> | null) {
  if (!remote || local.type !== 'deal_closed' || !local.id || !local.actor_id || local.actor_id === 'local') return false;
  const expected = normalizeEventForCloud(local);
  const timestamp = typeof remote.timestamp === 'string' ? Date.parse(remote.timestamp) : remote.timestamp;
  return remote.id === local.id && remote.type === local.type && remote.actor_id === local.actor_id &&
    !!expected.market_id && remote.market_id === expected.market_id && timestamp === local.timestamp &&
    !!remote.payload && canonicalDealJson(remote.payload) === canonicalDealJson(expected.payload);
}
