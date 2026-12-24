import { timingForSyncGuard } from './sync-phase-timing';
import { db } from '@/lib/db';
import { supabase } from '@/lib/supabase/client';
import { batchHydrateMarkets } from '@/lib/sync/owner-market-hydration-service';
import { getOwnerAccessibleMarketIds } from '@/lib/sync/owner-market-access-service';
import { collectProjectionMarketId } from '@/lib/sync/projection-reconciliation';
import { getLastSyncTimestamp, bindCursorWriter, type CursorWriteResult } from '@/lib/sync/sync-cursor-service';
import { reconcileSyncedProjectionMarkets } from '@/lib/sync/sync-projection-reconciliation-runner';

export interface OwnerPullDeps {
  reconcileSyncedProjectionMarkets?: typeof reconcileSyncedProjectionMarkets;
  updateCursor?: (timestamp: number) => Promise<CursorWriteResult>;
}
import { createCanonicalSyncedEvent } from '@/lib/sync/synced-event-factory';
import { replayOwnerEvents, sameReplayRecord } from '@/lib/sync/owner-event-replay';
import { classifyMarketProjection, compareMarketProjectionWithEvents } from '@/lib/projections/market-projection-service';
import { rebuildMarketStatsFromEvents } from '@/lib/sync/local-projection-repair';
import { getEventMarketId, getTombstoneTargetEventId } from '@/lib/events/event-read-model';
import type { InfoLevel } from '@/lib/data-sanitization';
import type { Event } from '@/types/db';
import { parseSubscriptionReadScope } from '@/lib/subscription/read-access';
import { readOwnerCountedPages, type CountedCloudPage } from './bounded-cloud-reading';

// Recheck existing histories once: older clients could move the cursor past an
// event discarded for missing market hydration. Keep this marker user/scope bound.
const OWNER_EVENT_PAGE_SIZE = 500;
const REPLAY_REVISION = 'dependency-order-v4-exact-owner-projection';
type CloudCreatedAtRow = { created_at?: unknown };

/** A large history must not exceed the engine's function-argument limit. */
export function getLatestCloudEventTimestamp(events: readonly CloudCreatedAtRow[]): number | null {
  let latest: number | null = null;
  for (const event of events) {
    const timestamp = Date.parse(String(event.created_at ?? ''));
    if (Number.isFinite(timestamp) && (latest === null || timestamp > latest)) latest = timestamp;
  }
  return latest;
}

export async function pullOwnerEvents(
  userId: string,
  onProgress: (current: number, total: number, currentItem?: string, phase?: 'incremental' | 'replaying') => void,
  infoLevel: InfoLevel,
  assertActive: () => void = () => undefined,
  deps: OwnerPullDeps = {},
): Promise<void> {
  const timing = timingForSyncGuard(assertActive);
  const updateLastSyncTimestamp = bindCursorWriter(timing);
  assertActive();
  const settingsTiming = timing('owner.local-settings');
  let settings = await db.settings.toCollection().first();
  if (!settings) {
    // The home/login sync path never runs initializeDatabase (only the
    // markets/products pages do), so a fresh profile has no settings row
    // and the replay revision + sync cursor below would silently never
    // persist, forcing a full-history pull on every sync. Create the
    // default row here so both checkpoints have somewhere to land.
    const id = await db.settings.add({
      theme: 'auto',
      language: 'zh-TW',
      defaultCurrency: 'TWD',
      enableNotifications: true,
      autoBackup: false,
      updatedAt: Date.now(),
    });
    settings = await db.settings.get(id);
  }
  settingsTiming();
  const scopeTiming = timing('owner.read-scope');
  const { data: readScopeData, error: readScopeError } = await supabase.rpc('read_subscription_data_scope');
  const readScope = parseSubscriptionReadScope(readScopeData,userId);
  assertActive();
  scopeTiming(undefined, readScopeError || !readScope ? 'error' : 'success');
  if (readScopeError || !readScope) throw new Error('Subscription data scope unavailable');
  const replayRevision = `${userId}:${REPLAY_REVISION}:${readScope.scope}`;
  // Verify complete cloud history once before correcting caches built by the old order.
  let needsHistoryVerification = settings?.ownerReplayRevision !== replayRevision;
  const cursorReadTiming = timing('owner.cursor-read');
  let lastSyncAt = needsHistoryVerification ? null : await getLastSyncTimestamp();
  cursorReadTiming();
  onProgress(0, 0, '正在讀取市集與歷史紀錄', 'incremental');
  // The owner view already enforces authenticated identity and subscription
  // scope. Only a known full restore may overlap its first page with market
  // discovery; an incremental cursor must wait for the local-market check.
  const readEventPage = async (start: number, end: number, cursor: number | null): Promise<CountedCloudPage<Record<string, any>>> => {
    assertActive();
    let query = supabase.from('owner_accessible_events').select('id,type,payload,actor_id,market_id,timestamp,metadata,created_at', start === 0 ? { count: 'exact' } : undefined).order('created_at').order('id').range(start, end);
    // Include the boundary: the cursor has millisecond precision, PostgreSQL can
    // have microseconds. Event IDs make the overlap safe.
    if (cursor) query = query.gte('created_at', new Date(cursor).toISOString());
    const pageTiming = timing('owner.event-page');
    timing('owner.event-page-offset')(start);
    try {
      const { data, error, status, count } = await query;
      pageTiming(data?.length, error ? 'error' : 'success');
      if (Number.isInteger(status) && status >= 0 && status <= 599) timing('owner.event-page-status')(status);
      if (error) throw error;
      return { rows: data ?? [], count: count ?? null };
    } catch (error) {
      pageTiming(undefined, 'error');
      throw error;
    }
  };
  const prefetchedDownloadTiming = lastSyncAt === null ? timing('owner.event-download') : null;
  const accessTiming = timing('owner.market-access');
  const [accessResult, firstPageResult] = await Promise.allSettled([
    getOwnerAccessibleMarketIds(userId, assertActive).then(ids => {
      accessTiming(ids.length);
      return ids;
    }),
    lastSyncAt === null ? readEventPage(0, OWNER_EVENT_PAGE_SIZE - 1, null) : Promise.resolve(undefined),
  ] as const);
  // Drain both reads even on failure. No hydration, replay, cursor update or
  // subsequent page may start if discovery or the first page failed.
  assertActive();
  if (accessResult.status === 'rejected') throw accessResult.reason;
  if (firstPageResult.status === 'rejected') throw firstPageResult.reason;
  const marketIds = accessResult.value;
  const firstPage = firstPageResult.value;
  const localMarketsTiming = timing('owner.local-markets');
  const localMarkets = await db.markets.bulkGet(marketIds);
  localMarketsTiming(localMarkets.length);
  assertActive();
  if (localMarkets.some(market => !market)) {
    // Persist the incomplete full-restore state BEFORE hydration changes local
    // markets. Otherwise a crash/failed replay after partial hydration can make
    // the next attempt look incremental and skip older history.
    if (!needsHistoryVerification) {
      if (settings?.id == null) throw new Error('Owner history checkpoint unavailable');
      assertActive();
      if (await db.settings.update(settings.id, { ownerReplayRevision: undefined }) !== 1) {
        throw new Error('Owner history checkpoint unavailable');
      }
      assertActive();
    }
    needsHistoryVerification = true;
    lastSyncAt = null;
  }

  timing(lastSyncAt === null ? 'owner.full-restore' : 'owner.incremental')();

  timing('owner.verify-required')(Number(needsHistoryVerification));

  // Retain the exact accessible-market intersection locally. Reuse the first
  // full-history page, if prefetched, without a duplicate request.
  const accessibleIds = new Set(marketIds);
  const downloadTiming = prefetchedDownloadTiming ?? timing('owner.event-download');
  const downloadedEvents = await readOwnerCountedPages<Record<string, any>>(async (start, end) => {
    if (start === 0 && firstPage !== undefined) return firstPage;
    return readEventPage(start, end, lastSyncAt);
  }, {
    // Request exact count only on the first page; if unavailable, retain the empty terminal page.
    pageSize: OWNER_EVENT_PAGE_SIZE,
    assertActive,
    onPage: count => onProgress(count, 0, `正在讀取歷史紀錄（已讀取 ${count} 筆）`, 'incremental'),
  });
  downloadTiming(downloadedEvents.length);
  // Observations only: no ordering, deduplication or authorization changes.
  const observedIds = new Set<string>();
  let duplicates = 0, missingIds = 0, orderViolations = 0, invalidTimes = 0;
  let previous: Record<string, any> | undefined;
  for (const row of downloadedEvents) {
    if (typeof row.id !== 'string' || !row.id) missingIds++;
    else if (observedIds.has(row.id)) duplicates++;
    else observedIds.add(row.id);
    const time = Date.parse(String(row.created_at ?? ''));
    if (!Number.isFinite(time)) invalidTimes++;
    if (previous) {
      const priorTime = Date.parse(String(previous.created_at ?? ''));
      // Millisecond inversions are definitive. Only compare IDs for identical
      // timestamp strings, never collapse distinct microsecond timestamps.
      if (time < priorTime || (row.created_at === previous.created_at &&
          typeof row.id === 'string' && typeof previous.id === 'string' && row.id < previous.id)) orderViolations++;
    }
    previous = row;
  }
  timing('owner.event-duplicate')(duplicates);
  timing('owner.event-missing-id')(missingIds);
  timing('owner.event-order-inversion')(orderViolations);
  timing('owner.event-invalid-time')(invalidTimes);
  const newEvents = downloadedEvents.filter(event => event.market_id == null || accessibleIds.has(event.market_id));
  assertActive();
  timing('owner.accepted')(newEvents.length);
  const touchedMarketIds = new Set<string>();
  const hydrationIds = new Set(marketIds);
  for (const event of newEvents) {
    const id = getEventMarketId(event);
    if (id) hydrationIds.add(id);
    collectProjectionMarketId(touchedMarketIds, event);
  }
  timing('owner.touched')(touchedMarketIds.size);
  onProgress(0, 0, '正在補齊市集資料', 'incremental');
  const hydrationTiming = timing('owner.hydration');
  const hydration = await batchHydrateMarkets(hydrationIds, infoLevel, assertActive);
  hydrationTiming(hydration.hydrated.size, hydration.failed.size ? 'error' : 'finished');
  if (hydration.failed.size) throw new Error('Market hydration failed');
  assertActive();
  // A successful cloud response may omit a market (e.g. access changed during
  // the pull). Never silently omit an accepted event and cross its cursor.
  // A future retry must re-read the authorized views; it must not bypass them.
  if (newEvents.some(event => {
    const marketId = getEventMarketId(event);
    return !!marketId && hydration.missing.has(marketId);
  })) {
    timing('owner.hydration-incomplete')(undefined, 'error');
    throw new Error('Owner event market hydration incomplete');
  }
  const canonicalTiming = timing('owner.canonicalize');
  const canonical = newEvents.map(createCanonicalSyncedEvent);
  canonicalTiming(canonical.length);
  onProgress(0, canonical.length, '正在整理歷史紀錄', 'replaying');
  const replayTiming = timing('owner.replay');
  await replayOwnerEvents(canonical, {
    assertActive,
    refreshSyncedPayloads: needsHistoryVerification && readScope.scope === 'paid',
    onProgress: (current, total) => onProgress(current, total, '正在整理歷史紀錄', 'replaying'),
  });
  replayTiming(canonical.length);
  // Newly replayed records are already canonical/synced. Do not acknowledge a
  // pre-existing pending draft solely because the cloud has the same event ID.
  let historyVerified = false;
  if (needsHistoryVerification) {
    const verificationTiming = timing('owner.history-verification');
    historyVerified = await verifyAndRepairOwnerHistory(userId, canonical, assertActive);
    verificationTiming(canonical.length, historyVerified ? 'success' : 'error');
  }
  // A failed full-history verification cannot authorize projection repair or
  // a later cursor. Existing pending events remain untouched.
  if (needsHistoryVerification && !historyVerified) {
    throw new Error('Owner history verification incomplete');
  }
  const reconciliationTiming = timing('owner.reconciliation');
  const reconciliation = await (deps.reconcileSyncedProjectionMarkets ?? reconcileSyncedProjectionMarkets)(touchedMarketIds, 'owner-full');
  reconciliationTiming(touchedMarketIds.size, reconciliation ? (reconciliation.errors.length ? 'error' : 'success') : touchedMarketIds.size ? 'error' : 'finished');
  if (reconciliation) timing('owner.reconciliation-errors')(reconciliation.errors.length);
  assertActive();
  if (needsHistoryVerification && touchedMarketIds.size > 0 &&
      (!reconciliation || reconciliation.errors.length > 0)) {
    throw new Error('Owner full history reconciliation incomplete');
  }
  // Do not extend ordinary auto-repair to a lower projection. A full paid
  // owner read can separately prove the exact authorized history and rebuild
  // only market/daily projections, without replaying already-applied sales.
  const lowerMarkets = reconciliation?.skipped.filter(item => item.reason === 'lower_than_events').map(item => item.marketId) ?? [];
  if (needsHistoryVerification && readScope.scope === 'paid' && lowerMarkets.length > 0) {
    const lowerTiming = timing('owner.lower-repair');
    try {
      // Revalidate authority only on this exceptional path. No added requests in
      // the ordinary incremental or complete/consistent full-history path.
      const { data: repairScopeData, error: repairScopeError } = await supabase.rpc('read_subscription_data_scope');
      assertActive();
      const repairScope = parseSubscriptionReadScope(repairScopeData, userId);
      if (repairScopeError || repairScope?.scope !== 'paid') throw new Error('Owner projection repair scope changed');
      const repairAccess = new Set(await getOwnerAccessibleMarketIds(userId, assertActive));
      assertActive();
      if (lowerMarkets.some(id => !accessibleIds.has(id) || !repairAccess.has(id))) {
        throw new Error('Owner projection repair access changed');
      }
      await repairExactLowerOwnerProjections(userId, canonical, lowerMarkets, assertActive);
      assertActive();
      lowerTiming(lowerMarkets.length, 'success');
    } catch (error) {
      lowerTiming(undefined, 'error');
      throw error;
    }
  }
  const latestCreatedAt = getLatestCloudEventTimestamp(newEvents);
  if (latestCreatedAt !== null) {
    const cursorWriteTiming = timing('owner.cursor-write');
    const cursorResult = await (deps.updateCursor ?? updateLastSyncTimestamp)(latestCreatedAt); if (!cursorResult.persisted) { cursorWriteTiming(undefined, 'error'); throw new Error('OWNER_CURSOR_NOT_PERSISTED'); }
    cursorWriteTiming();
  } else {
    timing('owner.cursor-not-required')();
  }
  assertActive();
  if (needsHistoryVerification && settings?.id != null) {
    const revisionTiming = timing('owner.revision-write');
    const updated = await db.settings.update(settings.id, { ownerReplayRevision: replayRevision }).catch(error => {
      revisionTiming(undefined, 'error');
      throw error;
    });
    revisionTiming(updated, updated === 1 ? 'success' : 'error');
    if (updated !== 1) {
      throw new Error('Owner history checkpoint unavailable');
    }
  }
}

/** Exact cloud/local event sets with no pending writes are required for repair. */
export async function verifyAndRepairOwnerHistory(
  userId: string,
  cloudEvents: readonly Event[],
  assertActive: () => void = () => undefined,
): Promise<boolean> {
  let verified = true;
  const byId = new Map(cloudEvents.map(e => [e.id, e]));
  const affectedMarkets = new Set(cloudEvents.filter(e => {
    if (e.type !== 'deal_deleted' && e.type !== 'interaction_deleted') return false;
    const source = byId.get(getTombstoneTargetEventId(e));
    return source && source.timestamp >= e.timestamp && getEventMarketId(source) === getEventMarketId(e);
  }).map(getEventMarketId));
  if (affectedMarkets.size === 0) return verified;
  const cloudByMarket = new Map<string, Set<string>>();
  for (const event of cloudEvents) {
    const marketId = getEventMarketId(event);
    if (!marketId || !affectedMarkets.has(marketId) || !event.id) continue;
    const ids = cloudByMarket.get(marketId) ?? new Set<string>();
    ids.add(event.id);
    cloudByMarket.set(marketId, ids);
  }
  assertActive();
  await db.transaction('rw', [db.events, db.markets, db.dailyStats], async () => {
    const localByMarket = new Map<string, Event[]>();
    for (const event of await db.events.filter(event => {
      const key = getEventMarketId(event);
      return key !== undefined && cloudByMarket.has(key);
    }).toArray()) {
      const key = getEventMarketId(event);
      if (key === undefined) continue;
      const rows = localByMarket.get(key) ?? [];
      rows.push(event);
      localByMarket.set(key, rows);
    }
    for (const [marketId, ids] of cloudByMarket) {
      assertActive();
      const market = await db.markets.get(marketId);
      if (market?.owner_id !== userId) continue;
      const local = localByMarket.get(marketId) ?? [];
      if (local.length !== ids.size || local.some(e => !ids.has(e.id!) || e.sync_status !== 'synced')) {
        verified = false;
        continue;
      }
      assertActive();
      await rebuildMarketStatsFromEvents(marketId, { dryRun: false, allowEmptyHistory: true });
    }
    assertActive();
  });
  return verified;
}

/**
 * Exceptional full paid-owner repair. Caller obtains full authorized history
 * and freshly revalidates paid scope and market access. Do not use for partial
 * incremental, staff, masked, or independently supplied event lists.
 */
export async function repairExactLowerOwnerProjections(
  userId: string,
  cloudEvents: readonly Event[],
  marketIds: readonly string[],
  assertActive: () => void,
): Promise<void> {
  const timing = timingForSyncGuard(assertActive);
  const mark = (phase: Parameters<typeof timing>[0], count: number, failed = false) =>
    timing(phase)(count, failed ? 'error' : 'finished');
  const failHistory = (phase: Parameters<typeof timing>[0], count = 1): never => {
    mark(phase, count, true);
    throw new Error('Owner projection repair history incomplete');
  };
  const byMarket = new Map<string, Map<string, Event>>();
  const requested = new Set(marketIds);
  for (const event of cloudEvents) {
    const marketId = getEventMarketId(event);
    if (!marketId || !requested.has(marketId)) continue;
    const observed = byMarket.get(marketId) ?? new Map<string, Event>();
    if (!event.id) return failHistory('owner.history-cloud-id');
    if (observed.has(event.id)) failHistory('owner.history-cloud-duplicate');
    if (event.sync_status !== 'synced') failHistory('owner.history-cloud-status');
    observed.set(event.id, event);
    byMarket.set(marketId, observed);
  }
  // One protected transaction: either every requested repair passes exact
  // history/ownership/postcheck, or none of these projection writes commit.
  // No product, event, pending queue, or server writes.
  assertActive();
  await db.transaction('rw', [db.events, db.markets, db.dailyStats], async () => {
    const localByMarket = new Map<string, Event[]>();
    for (const event of await db.events.filter(event => {
      const key = getEventMarketId(event);
      return key !== undefined && requested.has(key);
    }).toArray()) {
      const key = getEventMarketId(event);
      if (key === undefined) continue;
      const rows = localByMarket.get(key) ?? [];
      rows.push(event);
      localByMarket.set(key, rows);
    }
    for (const marketId of requested) {
      assertActive();
      const expected = byMarket.get(marketId);
      const market = await db.markets.get(marketId);
      if (!expected?.size) failHistory('owner.history-cloud-empty');
      if (market?.owner_id !== userId) failHistory('owner.history-owner');
      const local = localByMarket.get(marketId) ?? [];
      const cloud = expected!;
      const localIds = new Set(local.map(event => event.id));
      const missing = [...cloud.keys()].filter(id => !localIds.has(id)).length;
      const extra = local.filter(event => !event.id || !cloud.has(event.id)).length;
      const pending = local.filter(event => event.sync_status !== 'synced').length;
      const mismatch = local.filter(event => event.id && cloud.has(event.id) &&
        !sameReplayRecord(event, cloud.get(event.id))).length;
      mark('owner.history-expected', cloud.size);
      mark('owner.history-local', local.length);
      mark('owner.history-missing', missing, missing > 0);
      mark('owner.history-extra', extra, extra > 0);
      mark('owner.history-unsynced', pending, pending > 0);
      mark('owner.history-mismatch', mismatch, mismatch > 0);
      if (mismatch > 0) {
        const pairs = local.filter(event => event.id && cloud.has(event.id) && !sameReplayRecord(event, cloud.get(event.id)));
        const fields = ["id","type","payload","actor_id","market_id","timestamp","sync_status","metadata"] as const;
        for (const field of fields) {
          const count = pairs.filter(event => {
            const other = cloud.get(event.id!)!;
            return Object.prototype.hasOwnProperty.call(event, field) !== Object.prototype.hasOwnProperty.call(other, field) || !sameReplayRecord(event[field], other[field]);
          }).length;
          mark(`owner.history-field-${field}`, count);
        }
      }
      if (local.length !== cloud.size || missing || extra || pending || mismatch) {
        failHistory('owner.history-invariant');
      }
      assertActive();
      let didWrite = false;
      const repaired = await rebuildMarketStatsFromEvents(marketId, { dryRun: false, shouldWrite: plan => {
        assertActive();
        const before = classifyMarketProjection(marketId, plan);
        if (before.status === 'consistent') return false;
        if (before.status !== 'lower_than_events') throw new Error('Owner projection repair state changed');
        didWrite = true;
        return true;
      } });
      assertActive();
      if (!repaired || (didWrite && (await compareMarketProjectionWithEvents(marketId)).status !== 'consistent')) {
        throw new Error('Owner projection repair postcheck failed');
      }
      assertActive();
    }
  });
}
