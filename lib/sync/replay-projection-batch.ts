import type { MarketPulseDB } from '@/lib/db';
import type { DailyStats, Event, Market, DealClosedPayload } from '@/types/db';
import { getEventMarketId } from '@/lib/events/event-read-model';
import { getDealClosedMode, getDealClosedTransactionDate } from '@/lib/db/deal-closed-projection';
import Dexie from 'dexie';
import { normalizeEventPayloadForLocal } from '@/lib/data-mappers';

const dailyKey = (date: string, marketId: string | undefined) => JSON.stringify([date, marketId]);
const sameValue = (a: unknown, b: unknown) => Object.is(a, b)
  || (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null && JSON.stringify(a) === JSON.stringify(b));
const unchanged = (row: object, changes: object) => Object.entries(changes)
  .every(([key, value]) => sameValue((row as Record<string, unknown>)[key], value));

/**
 * Transaction-local table adapter for the existing manual-sale/interaction handlers.
 * Never caches across batches. Other event types use the original database path.
 *
 * Write amplification: a daily row created and then updated inside one batch
 * is written once, with its final values, by a single bulkAdd at flush time
 * instead of an immediate add followed by a bulkPut rewrite. Updates that
 * change nothing do not dirty a row, so flush does not rewrite it either.
 */
export async function createReplayProjectionBatch(local: MarketPulseDB, events: readonly Event[], assertActive: () => void) {
  const prepared = events.map(event => ({ ...event, payload: normalizeEventPayloadForLocal(event.payload) }));
  if (!prepared.length || prepared.some(event => event.type !== 'interaction_recorded'
    && !(event.type === 'deal_closed' && getDealClosedMode(event as Event<DealClosedPayload>) === 'manual'))) return null;
  const keys: [string, string][] = [];
  for (const event of prepared) {
    const marketId = getEventMarketId(event);
    if (!marketId) return null;
    const timestamp = new Date(event.timestamp);
    const date = event.type === 'deal_closed' ? getDealClosedTransactionDate(event as Event<DealClosedPayload>)
      : `${timestamp.getFullYear()}-${String(timestamp.getMonth() + 1).padStart(2, '0')}-${String(timestamp.getDate()).padStart(2, '0')}`;
    keys.push([date, marketId]);
  }
  assertActive();
  const marketIds = [...new Set(keys.map(([, id]) => id))];
  const uniqueKeys = [...new Map(keys.map(key => [dailyKey(...key), key])).values()];
  const [marketRows, dailyRows] = await Promise.all([
    local.markets.bulkGet(marketIds), local.dailyStats.where('[date+marketId]').anyOf(uniqueKeys).toArray(),
  ]);
  assertActive();
  const markets = new Map(marketRows.filter((row): row is Market => !!row).map(row => [row.id!, row]));
  const days = new Map<string, DailyStats>();
  const daysById = new Map<number, DailyStats>();
  for (const row of dailyRows) {
    const key = dailyKey(row.date, row.marketId);
    // Match Dexie first() on this compound index, including duplicate legacy rows.
    if (!days.has(key)) {
      days.set(key, row);
      if (row.id != null) daysById.set(row.id, row);
    }
  }
  const dirtyMarkets = new Set<string>();
  const dirtyDays = new Set<number>();
  // Pending rows carry a negative batch-local id until flush allocates the
  // real auto-increment id, in creation order, inside the same transaction.
  // Handlers only use the returned id to update the same row within the batch.
  const pendingDays = new Set<number>();
  let nextPendingId = -1;
  const adapter = {
    markets: {
      get: (id: string) => Dexie.Promise.resolve(markets.get(id)),
      update: (id: string, changes: Partial<Market>) => {
        const row = markets.get(id);
        if (!row) return Dexie.Promise.resolve(0);
        if (unchanged(row, changes)) return Dexie.Promise.resolve(1);
        markets.set(id, { ...row, ...changes });
        dirtyMarkets.add(id);
        return Dexie.Promise.resolve(1);
      },
    },
    dailyStats: {
      where: (index: string) => ({
        equals: (key: [string, string]) => ({
          first: () => {
            if (index !== '[date+marketId]') throw new Error('Unsupported replay projection index');
            return Dexie.Promise.resolve(days.get(dailyKey(...key)));
          },
        }),
      }),
      add: async (row: DailyStats) => {
        assertActive();
        if (row.id != null) {
          const id = await local.dailyStats.add(row);
          const created = { ...row, id };
          days.set(dailyKey(row.date, row.marketId), created);
          daysById.set(id, created);
          return id;
        }
        const id = nextPendingId--;
        const created = { ...row, id };
        days.set(dailyKey(row.date, row.marketId), created);
        daysById.set(id, created);
        pendingDays.add(id);
        return id;
      },
      update: (id: number, changes: Partial<DailyStats>) => {
        const row = daysById.get(id);
        if (!row) return Dexie.Promise.resolve(0);
        if (unchanged(row, changes)) return Dexie.Promise.resolve(1);
        const updated = { ...row, ...changes };
        daysById.set(id, updated);
        days.set(dailyKey(updated.date, updated.marketId), updated);
        if (!pendingDays.has(id)) dirtyDays.add(id);
        return Dexie.Promise.resolve(1);
      },
    },
  };
  return {
    database: adapter as unknown as MarketPulseDB,
    async flush() {
      assertActive();
      if (dirtyMarkets.size) await local.markets.bulkPut([...dirtyMarkets].map(id => markets.get(id)!));
      assertActive();
      if (dirtyDays.size) await local.dailyStats.bulkPut([...dirtyDays].map(id => daysById.get(id)!));
      assertActive();
      if (pendingDays.size) {
        await local.dailyStats.bulkAdd([...pendingDays].map(id => {
          const { id: _pendingId, ...row } = daysById.get(id)!;
          return row as DailyStats;
        }));
      }
      assertActive();
    },
  };
}
