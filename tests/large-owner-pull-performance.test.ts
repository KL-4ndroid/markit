import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { db } from '../lib/db';
import { supabase } from '../lib/supabase/client';
import { readCloudPages, readCloudIdBatches } from '../lib/sync/bounded-cloud-reading';
import { getOwnerAccessibleMarketIds } from '../lib/sync/owner-market-access-service';
import { batchHydrateMarkets } from '../lib/sync/owner-market-hydration-service';
import { pullOwnerEvents, getLatestCloudEventTimestamp } from '../lib/sync/owner-pull-service';
import { replayOwnerEvents } from '../lib/sync/owner-event-replay';
import { rebuildMarketStatsFromEvents } from '../lib/sync/local-projection-repair';
import { loginConsoleTrace, createTraceAttempt } from '../lib/sync/login-console-trace';
import { associateSyncTiming, bindSyncTiming, startSyncPhase } from '../lib/sync/sync-phase-timing';
import type { Event } from '../types/db';

async function main() {
  const originalFrom = supabase.from, originalRpc = supabase.rpc;
  try {
    let active = 0, peak = 0, calls = 0;
    const rows = Array.from({ length: 2501 }, (_, i) => i);
    const collected = await readCloudPages(async (start, end) => {
      active++; peak = Math.max(peak, active); calls++;
      await new Promise(resolve => setTimeout(resolve, start === 500 ? 8 : 1)); active--;
      return rows.slice(start, end + 1);
    });
    assert.deepEqual(collected, rows, 'out-of-order responses preserve page order');
    assert.equal(peak, 2); assert.equal(calls, 7, 'at most one empty lookahead request');
    calls = 0;
    assert.deepEqual(await readCloudPages(async () => { calls++; return [1]; }), [1]);
    assert.equal(calls, 1, 'small accounts do not pay for speculative requests');
    await assert.rejects(readCloudPages(async start => { if (start === 1000) throw new Error('offline'); return rows.slice(start, start + 500); }), /offline/);
    // DBR SYNC-02: full history uses only the pages actually needed. The
    // observed 782-row trace used 500/282/0 with speculative lookahead.
    for (const [size, expectedOffsets] of [
      [0, [0]], [499, [0]], [500, [0, 500]], [782, [0, 500]],
      [1000, [0, 500, 1000]], [1502, [0, 500, 1000, 1500]],
      [2501, [0, 500, 1000, 1500, 2000, 2500]],
    ] as const) {
      const historyRows = Array.from({ length: size }, (_, i) => i);
      const offsets: number[] = [];
      let inFlight = 0, maxInFlight = 0;
      const result = await readCloudPages(async (start, end) => {
        offsets.push(start);
        maxInFlight = Math.max(maxInFlight, ++inFlight);
        await Promise.resolve();
        inFlight--;
        return historyRows.slice(start, end + 1);
      }, { concurrency: 1 });
      assert.deepEqual(result, historyRows);
      assert.deepEqual(offsets, [...expectedOffsets]);
      assert.equal(maxInFlight, 1);
    }
    const failedFullOffsets: number[] = [];
    await assert.rejects(readCloudPages(async start => {
      failedFullOffsets.push(start);
      if (start === 500) throw new Error('required page failed');
      return rows.slice(start, start + 500);
    }, { concurrency: 1 }), /required page failed/);
    assert.deepEqual(failedFullOffsets, [0, 500]);
    let cancelled = false;
    await assert.rejects(readCloudPages(async start => { cancelled = true; return rows.slice(start, start + 500); }, {
      assertActive: () => { if (cancelled) throw new Error('SYNC_CONTEXT_CHANGED'); },
    }), /SYNC_CONTEXT_CHANGED/);
    let maxIds = 0;
    const ids = Array.from({ length: 1201 }, (_, i) => `m-${String(i).padStart(4, '0')}`);
    assert.deepEqual(await readCloudIdBatches(ids, async group => { maxIds = Math.max(maxIds, group.length); return group; }, () => {}), ids);
    assert.equal(maxIds, 100);
    assert.equal(getLatestCloudEventTimestamp(Array.from({ length: 200001 }, (_, i) => ({ created_at: new Date(i).toISOString() }))), 200000);
    assert.equal(getLatestCloudEventTimestamp([{ created_at: 'invalid' }, {}]), null);
    console.log('PASS bounded ordered reads, small-account budget, lookahead failure, cancellation and bounded ID filters');

    let hydrateFailure = false, foreignHydration = false, eventFailure = false, contextActive = true;
    let missingHydrationId: string | undefined;
    let scopeReads = 0, declineRepairScope = false;
    let accessFailure = false, memberReadInFlight = false, firstPageOverlapped = false;
    const seenEventQueries: { or: boolean; ranges: number[]; cursor: boolean }[] = [];
    const history = Array.from({ length: 1501 }, (_, i) => ({ id: `cloud-${i}`, type: 'field_note_created',
      market_id: ids[i % ids.length], actor_id: 'owner', payload: {}, timestamp: new Date(1000 + i).toISOString(), created_at: new Date(2000 + i).toISOString() }));
    (supabase as any).rpc = async () => ({ data: { ownerId: 'owner', enforced: true,
      scope: declineRepairScope && ++scopeReads > 1 ? 'foundation' : 'paid' }, error: null });
    (supabase as any).from = (table: string) => {
      let selected = '*', range = [0, 999], group: string[] | undefined, cursorAt: string | undefined;
      const query = { or: false, ranges: range, cursor: false };
      if (table === 'owner_accessible_events') seenEventQueries.push(query);
      const builder: any = {
        select: (value: string, options?: { count?: string }) => { if (table === 'owner_accessible_events') assert.ok(options?.count === undefined || options.count === 'exact', 'only exact count may authorize early termination'); selected = value; return builder; }, eq: () => builder, order: () => builder, gte: (_field: string, value: string) => { query.cursor = true; cursorAt = value; return builder; },
        or: () => { query.or = true; return builder; }, is: () => builder,
        in: (_field: string, value: string[]) => { group = value; assert.ok(value.length <= 100); return builder; },
        range: (start: number, end: number) => { if (table === 'owner_accessible_events') assert.ok(end - start + 1 <= 500, 'owner page must be bounded to 500'); range = [start, end]; query.ranges = range; return builder; },
        then: (resolve: any, reject: any) => {
          if (table === 'market_members') {
            memberReadInFlight = true;
            return new Promise(resolveRead => setTimeout(() => {
              memberReadInFlight = false;
              resolveRead(accessFailure ? { data: null, error: new Error('access failed') } : { data: [{ market_id: ids[0] }], error: null });
            }, 10)).then(resolve, reject);
          }
          if (table === 'owner_accessible_events' && range[0] === 0 && memberReadInFlight) firstPageOverlapped = true;
          if (eventFailure && table === 'owner_accessible_events' && range[0] === 1000) return Promise.resolve({ data: null, error: new Error('page failed') }).then(resolve, reject);
          if (hydrateFailure && group?.includes(ids[150])) return Promise.resolve({ data: null, error: new Error('hydrate failed') }).then(resolve, reject);
          let data: any[] = table === 'market_members' ? [{ market_id: ids[0] }]
            : table === 'owner_accessible_events' ? [...history, { ...history[0], id: 'foreign-event', market_id: 'outside-access', created_at: new Date(999999).toISOString() }]
            : (group ?? ids).map(id => selected === 'id' ? { id } : { id, owner_id: 'owner', name: id, start_date: '2026-10-30', end_date: '2026-10-30', total_revenue: 999 });
          if (group && missingHydrationId) data = data.filter(row => 'id' in row && row.id !== missingHydrationId);
          if (table === 'owner_accessible_events' && cursorAt) {
            data = data.filter(row => 'created_at' in row && Date.parse(String(row.created_at)) >= Date.parse(cursorAt!));
          }
          if (foreignHydration && group) data = [...data, { id: 'not-requested', owner_id: 'other' }] as any;
          return Promise.resolve({ data: data.slice(range[0], range[1] + 1), error: null }).then(resolve, reject);
        },
      }; return builder;
    };
    await db.open(); await db.settings.put({ id: 1, lastSyncAt: 123 } as any);
    assert.equal((await getOwnerAccessibleMarketIds('owner')).length, 1201, 'market IDs cross the API row cap without truncation');
    hydrateFailure = true;
    const failed = await batchHydrateMarkets(new Set(ids.slice(0, 250)), 3);
    assert.equal(failed.failed.size, 250); assert.equal(failed.missing.size, 0); assert.equal(await db.markets.count(), 0, 'failed reads do not write partial market metadata');
    hydrateFailure = false; foreignHydration = true;
    assert.equal((await batchHydrateMarkets(new Set(ids.slice(0, 2)), 3)).failed.size, 2);
    assert.equal(await db.markets.count(), 0);
    foreignHydration = false;
    const hydrated = await batchHydrateMarkets(new Set(ids), 3);
    assert.equal(hydrated.hydrated.size, 1201); assert.equal(hydrated.missing.size, 0);
    assert.equal((await db.markets.get(ids[0]))?.totalRevenue, 0, 'hydration retains projection reset');
    accessFailure = true;
    await assert.rejects(pullOwnerEvents('owner', () => {}, 3), /access failed/);
    assert.equal(await db.events.count(), 0, 'discovery failure cannot apply prefetched events');
    assert.equal((await db.settings.get(1))?.lastSyncAt, 123);
    accessFailure = false;
    firstPageOverlapped = false;
    eventFailure = true;
    await assert.rejects(pullOwnerEvents('owner', () => {}, 3), /page failed/);
    assert.equal(await db.events.count(), 0); assert.equal((await db.settings.get(1))?.lastSyncAt, 123);
    assert.equal((await db.settings.get(1))?.ownerReplayRevision, undefined);
    eventFailure = false;
    firstPageOverlapped = false;
    seenEventQueries.length = 0;
    const progress: string[] = [];
    await pullOwnerEvents('owner', (_current, _total, text) => { if (text) progress.push(text); }, 3, () => { if (!contextActive) throw new Error('SYNC_CONTEXT_CHANGED'); });
    assert.equal(await db.events.count(), 1501);
    assert.equal(await db.events.get('foreign-event'), undefined, 'the local market intersection still rejects out-of-scope rows');
    assert.equal((await db.settings.get(1))?.lastSyncAt, 3500);
    assert.ok(progress.some(label => label.includes('已讀取 1502 筆')));
    assert.ok(seenEventQueries.every(query => !query.or), 'the owner-scoped view avoids a URL proportional to all market IDs');
    assert.equal(firstPageOverlapped, true, 'known full restore overlaps the first history page with discovery');
    assert.equal(seenEventQueries.filter(query => query.ranges[0] === 0).length, 1, 'prefetch does not duplicate the first page');
    assert.deepEqual(seenEventQueries.map(query => query.ranges[0]), [0, 500, 1000, 1500, 1502],
      'full owner history confirms an empty terminal page without exact count');
    firstPageOverlapped = false;
    seenEventQueries.length = 0;
    await pullOwnerEvents('owner', () => {}, 3);
    assert.equal(firstPageOverlapped, false, 'incremental read waits for local-market verification');
    assert.ok(seenEventQueries.length > 0 && seenEventQueries.every(query => query.cursor), 'incremental cursor still filters all pages');
    assert.equal(await db.events.count(), 1501, 'incremental retry remains idempotent');
    await db.markets.delete(ids[0]);
    firstPageOverlapped = false;
    seenEventQueries.length = 0;
    await pullOwnerEvents('owner', () => {}, 3);
    assert.equal(firstPageOverlapped, false, 'a missing market discovered after cursor selection does not prefetch an incremental page');
    assert.ok(seenEventQueries.length > 0 && seenEventQueries.every(query => !query.cursor), 'missing market still forces full history');
    assert.deepEqual(seenEventQueries.map(query => query.ranges[0]), [0, 500, 1000, 1500, 1502], 'fallback full restore confirms empty terminal page');
    assert.ok(await db.markets.get(ids[0]), 'missing market is hydrated');
    assert.equal(await db.events.count(), 1501);
    // Legacy payload-only event can be visible in the event view before its
    // market is returned. A newer healthy event must not move past the gap.
    const oldRevision = (await db.settings.get(1))?.ownerReplayRevision;
    assert.ok(oldRevision);
    const legacyMarket = 'legacy-hydration-gap';
    const gap = { ...history[0], id: 'legacy-gap', market_id: null as any,
      payload: { marketId: legacyMarket }, created_at: new Date(4000).toISOString() };
    const later = { ...history[0], id: 'later-event', created_at: new Date(4500).toISOString() };
    const pending = { id: 'pending-preservation', type: 'field_note_created', timestamp: 2,
      market_id: ids[1], payload: { draft: 'preserve' }, sync_status: 'pending' } as Event;
    history.push(gap, later);
    await db.events.put(pending);
    missingHydrationId = legacyMarket;
    seenEventQueries.length = 0;
    await assert.rejects(pullOwnerEvents('owner', () => {}, 3), /Owner event market hydration incomplete/);
    assert.ok(seenEventQueries.every(query => query.cursor));
    assert.equal(await db.events.get(gap.id), undefined);
    assert.equal(await db.events.get(later.id), undefined);
    assert.equal((await db.settings.get(1))?.lastSyncAt, 3500);
    assert.equal((await db.settings.get(1))?.ownerReplayRevision, oldRevision);
    assert.deepEqual(await db.events.get(pending.id!), pending);
    // Missing local accessible market forces full fallback. That market can
    // hydrate successfully while a different legacy market stays unresolved.
    await db.markets.delete(ids[0]);
    seenEventQueries.length = 0;
    await assert.rejects(pullOwnerEvents('owner', () => {}, 3), /Owner event market hydration incomplete/);
    assert.ok(seenEventQueries.every(query => !query.cursor));
    assert.ok(await db.markets.get(ids[0]));
    assert.equal((await db.settings.get(1))?.ownerReplayRevision, undefined);
    assert.equal((await db.settings.get(1))?.lastSyncAt, 3500);
    // After partial hydration, the durable marker still forces a full replay.
    missingHydrationId = undefined;
    seenEventQueries.length = 0;
    await pullOwnerEvents('owner', () => {}, 3);
    assert.ok(seenEventQueries.every(query => !query.cursor));
    assert.ok(await db.events.get(gap.id));
    assert.ok(await db.events.get(later.id));
    assert.equal((await db.settings.get(1))?.lastSyncAt, 4500);
    assert.equal((await db.settings.get(1))?.ownerReplayRevision, oldRevision);
    assert.deepEqual(await db.events.get(pending.id!), pending);
    await pullOwnerEvents('owner', () => {}, 3);
    assert.deepEqual(await db.events.get(pending.id!), pending);
    assert.equal(await db.events.count(), 1504, 'gap retry conserves previous events, two new events and pending draft');
    console.log('PASS SYNC-01 hydration gap, durable full fallback, cursor and pending preservation, retry idempotence');
    // A cached sale must not be applied twice when its market metadata is
    // missing. The full authorized history allows an exact projection repair.
    const repairMarket = ids[2];
    const sale = { ...history[0], id: 'repair-sale', type: 'deal_closed', market_id: repairMarket,
      timestamp: new Date(1793318400000).toISOString(), created_at: new Date(5000).toISOString(),
      payload: { market_id: repairMarket, items: [], totalAmount: 100, manualRevenue: 100, manualCost: 30,
        manualDealCount: 1, isManualEntry: true, isBackfill: true, dealDate: '2026-10-30' } };
    history.push(sale);
    await pullOwnerEvents('owner', () => {}, 3);
    const saleEvent = await db.events.get(sale.id);
    assert.ok(saleEvent);
    assert.equal((await db.markets.get(repairMarket))?.totalRevenue, 100);
    assert.equal((await db.markets.get(repairMarket))?.totalProfit, 70);
    const productsBeforeRepair = await db.products.toArray();
    const countBeforeRepair = await db.events.count();
    const sameMarketDraft = { ...pending, id: 'same-market-pending', market_id: repairMarket,
      payload: { draft: 'keep same-market' } } as Event;
    await db.events.put(sameMarketDraft);
    await db.markets.delete(repairMarket);
    await assert.rejects(pullOwnerEvents('owner', () => {}, 3), /Owner projection repair history incomplete/);
    assert.equal((await db.settings.get(1))?.ownerReplayRevision, undefined);
    assert.equal((await db.settings.get(1))?.lastSyncAt, 5000);
    assert.deepEqual(await db.events.get(sameMarketDraft.id!), sameMarketDraft);
    assert.deepEqual(await db.events.get(sale.id), saleEvent);
    assert.deepEqual(await db.events.get(pending.id!), pending);
    // Test-only removal of synthetic pending row allows exact parity on retry.
    await db.events.delete(sameMarketDraft.id!);
    scopeReads = 0; declineRepairScope = true;
    loginConsoleTrace.start();
    try {
      startSyncPhase('auth.submit')(undefined, 'success');
      const timing = bindSyncTiming(createTraceAttempt(99));
      const guard = () => {};
      associateSyncTiming(guard, timing);
      const pull = timing('sync.pull');
      await assert.rejects(pullOwnerEvents('owner', () => {}, 3, guard), /Owner projection repair scope changed/);
      pull(undefined, 'error');
      const phases = loginConsoleTrace.snapshot().phases!;
      assert.ok(phases.some(p => p.phase === 'owner.lower-repair' && p.outcome === 'error' && 'attempt' in p && p.attempt === 1));
      assert.ok(!phases.some(p => p.phase === 'owner.cursor-write' || p.phase === 'owner.revision-write'));
    } finally { loginConsoleTrace.stop(); }

    assert.equal((await db.settings.get(1))?.ownerReplayRevision, undefined);
    assert.equal((await db.markets.get(repairMarket))?.totalRevenue, 0);
    declineRepairScope = false;
    await pullOwnerEvents('owner', () => {}, 3);
    const repairedMarket = await db.markets.get(repairMarket);
    assert.equal(repairedMarket?.totalRevenue, 100);
    assert.equal(repairedMarket?.totalProfit, 70);
    assert.equal(repairedMarket?.totalDeals, 1);
    assert.equal((await db.dailyStats.where('marketId').equals(repairMarket).toArray()).reduce((sum, stat) => sum + stat.revenue, 0), 100);
    assert.deepEqual(await db.events.get(sale.id), saleEvent);
    assert.deepEqual(await db.events.get(pending.id!), pending);
    assert.deepEqual(await db.products.toArray(), productsBeforeRepair);
    assert.equal(await db.events.count(), countBeforeRepair);
    assert.equal((await db.settings.get(1))?.ownerReplayRevision, oldRevision);
    await pullOwnerEvents('owner', () => {}, 3);
    assert.equal((await db.markets.get(repairMarket))?.totalRevenue, 100, 'repair retry cannot double count');
    console.log('PASS SYNC-01 exact lower owner projection, pending/scope rejection, retry, totals and product/event conservation');
    // Synthetic continuous failure: cursor rejection throws, revision stays valid,
    // then a full read with verify=false can return despite reconciliation errors.
    await db.settings.update(1, { lastSyncAt: undefined });
    const originalUpdate = db.settings.update;
    
    const beforeEvents = await db.events.toArray();
    loginConsoleTrace.start();
    startSyncPhase('auth.submit')(undefined, 'success');
    try {
      db.settings.update = ((id: any, changes: any) => {
        if ('lastSyncAt' in changes) return Promise.reject(new Error('synthetic cursor rejection'));
        return originalUpdate.call(db.settings, id, changes);
      }) as typeof db.settings.update;
      const first = bindSyncTiming(createTraceAttempt(101));
      const firstPull = first('sync.pull');
      const firstGuard = () => {};
      associateSyncTiming(firstGuard, first);
      await assert.rejects(pullOwnerEvents('owner', () => {}, 3, firstGuard), /OWNER_CURSOR_NOT_PERSISTED/);
      firstPull(undefined, 'error');
      assert.equal((await db.settings.get(1))?.lastSyncAt, undefined);
      assert.equal((await db.settings.get(1))?.ownerReplayRevision, oldRevision);
      db.settings.update = originalUpdate;
      const second = bindSyncTiming(createTraceAttempt(102));
      const secondPull = second('sync.pull');
      const secondGuard = () => {};
      associateSyncTiming(secondGuard, second);
      await pullOwnerEvents('owner', () => {}, 3, secondGuard, { reconcileSyncedProjectionMarkets: async () => ({ errors: [{}], skipped: [] }) as never });
      secondPull();
      const phases = JSON.parse(loginConsoleTrace.report()).phases;
      const a = phases.filter((p: any) => 'attempt' in p && p.attempt === 1);
      const b = phases.filter((p: any) => p.attempt === 2);
      assert.ok(a.some((p: any) => p.phase === 'cursor.write-rejected'));
      assert.ok(b.some((p: any) => p.phase === 'owner.full-restore'));
      assert.ok(b.some((p: any) => p.phase === 'owner.verify-required' && p.rowCount === 0));
      assert.ok(b.some((p: any) => p.phase === 'owner.reconciliation' && p.outcome === 'error'));
      assert.ok(b.some((p: any) => p.phase === 'sync.pull' && p.outcome === 'finished'));
      assert.deepEqual(await db.events.toArray(), beforeEvents);
      assert.deepEqual(await db.events.get(pending.id!), pending);
      assert.equal((await db.markets.get(repairMarket))?.totalRevenue, 100);
    } finally {
      db.settings.update = originalUpdate;
      loginConsoleTrace.stop();
    }
    console.log('PASS continuous cursor rejection / full verify=false / reconciliation errors');
    // Same synthetic history and starting database for every trace mode.
    const tables = db.tables.map(table => (db as any)[table.name] as typeof table);
    const seed = await Promise.all(tables.map(table => table.toArray()));
    const originalPerformance = Object.getOwnPropertyDescriptor(globalThis, 'performance')!;
    const from = supabase.from, rpc = supabase.rpc;
    let expected: unknown;
    for (const fault of ['none', 'page', 'cursor', 'revision', 'identity', 'missing-market', 'reconcile', 'cursor-zero'] as const) {
      expected = undefined;
      for (const mode of ['off', 'on', 'missing', 'full', 'throwing', 'stopped'] as const) {
        for (let i = 0; i < tables.length; i++) {
          await tables[i].clear();
          if (seed[i].length) await tables[i].bulkPut(seed[i]);
        }
        await db.settings.update(1, { lastSyncAt: undefined, ownerReplayRevision: undefined });
        const requests: string[] = [], writes: string[] = [];
        const restore: (() => void)[] = [];
        const log = console.log, info = console.info;
        let outcome = 'returned', stoppedEarly = false, injected = 0;
        try {
          console.log = () => {}; console.info = () => {};
          if (mode !== 'off') {
            loginConsoleTrace.start();
            startSyncPhase('auth.submit')(undefined, 'success');
          }
          if (mode === 'full') for (let i = 0; i < 600; i++) startSyncPhase('owner.event-page')();
          if (mode === 'missing' || mode === 'throwing') Object.defineProperty(globalThis, 'performance', {
            configurable: true, value: mode === 'missing' ? undefined : { now() { throw new Error('clock unavailable'); }, measure() {} },
          });
          (supabase as any).from = (name: string) => { requests.push(name); return from.call(supabase, name as any); };
          (supabase as any).rpc = (...args: any[]) => { requests.push('rpc'); return (rpc as any).apply(supabase, args); };
          for (const table of tables) for (const method of ['add','put','bulkAdd','bulkPut','update','delete','bulkDelete','clear'] as const) {
            const target = table as any, original = target[method];
            target[method] = function (...args: any[]) {
              writes.push(`${table.name}:${method}`);
              if (table.name === 'settings' && method === 'update' && fault === 'cursor-zero' && 'lastSyncAt' in args[1]) { injected++; return Promise.resolve(0); }
              if (table.name === 'settings' && method === 'update' && ((fault === 'cursor' && 'lastSyncAt' in args[1]) || (fault === 'revision' && 'ownerReplayRevision' in args[1]))) { injected++; return Promise.reject(new Error('synthetic checkpoint rejection')); }
              return original.apply(this, args);
            };
            restore.push(() => { target[method] = original; });
          }
          eventFailure = fault === 'page';
          if (fault === 'missing-market') { await db.markets.delete(legacyMarket); missingHydrationId = legacyMarket; }
          const reconcileDeps = fault === 'reconcile'
            ? { reconcileSyncedProjectionMarkets: async () => ({ errors: [{}], skipped: [] }) as never }
            : {};
          let guards = 0;
          const guard = () => { if (fault === 'identity' && ++guards >= 4) throw new Error('SYNC_CONTEXT_CHANGED'); };
          const timing = bindSyncTiming(createTraceAttempt(200));
          associateSyncTiming(guard, timing);
          const finish = timing('sync.pull');
          try {
            await pullOwnerEvents('owner', () => { if (mode === 'stopped' && !stoppedEarly) { stoppedEarly = true; loginConsoleTrace.stop(); } }, 3, guard, reconcileDeps);
            finish();
          } catch (error) { outcome = (error as Error).message; finish(undefined, 'error'); }
        } finally {
          Object.defineProperty(globalThis, 'performance', originalPerformance);
          loginConsoleTrace.stop();
          console.log = log; console.info = info;
          (supabase as any).from = from; (supabase as any).rpc = rpc;
          restore.reverse().forEach(fn => fn()); eventFailure = false; missingHydrationId = undefined;
        }
        if (fault === 'cursor' || fault === 'cursor-zero' || fault === 'revision') assert.equal(injected, 1);
        if (mode === 'full') assert.ok(loginConsoleTrace.snapshot().droppedPhases! > 0);
        if (mode === 'stopped') assert.ok(stoppedEarly || fault === 'identity');
        const result = { outcome, requests, writes, data: await Promise.all(tables.map(table => table.toArray())) };
        if (mode === 'off') {
          expected = result;
          if (fault === 'none') assert.equal(outcome, 'returned');
          else if (fault === 'cursor' || fault === 'cursor-zero') assert.equal(outcome, 'OWNER_CURSOR_NOT_PERSISTED');
          else assert.notEqual(outcome, 'returned', `fault must actually occur: ${fault}`);
        }
        else assert.deepEqual(result, expected, `trace parity ${fault}/${mode}`);
      }
      console.log(`PASS trace parity ${fault}: off/on/missing/full/throwing/stopped`);
    }
    // Force the real verification false path with a later source and earlier
    // tombstone plus a pending local event in the same owned market.
    const verifyMarket = ids[1];
    const verifySource = { ...sale, id: 'verify-source', market_id: verifyMarket,
      payload: { ...sale.payload, market_id: verifyMarket } };
    const verifyDelete = { ...verifySource, id: 'verify-delete', type: 'deal_deleted',
      timestamp: new Date(1793318399000).toISOString(), payload: { eventId: verifySource.id, market_id: verifyMarket, totalAmount: 100, totalCost: 30, dealCount: 1, productsSold: [], dealDate: '2026-10-30' } };
    history.push(verifySource, verifyDelete);
    await db.settings.update(1, { lastSyncAt: undefined, ownerReplayRevision: undefined });
    loginConsoleTrace.start();
    try {
      startSyncPhase('auth.submit')(undefined, 'success');
      const timing = bindSyncTiming(createTraceAttempt(299));
      const guard = () => {};
      associateSyncTiming(guard, timing);
      const pull = timing('sync.pull');
      await assert.rejects(pullOwnerEvents('owner', () => {}, 3, guard), /Owner history verification incomplete/);
      pull(undefined, 'error');
      const phases = loginConsoleTrace.snapshot().phases!;
      assert.ok(phases.some(p => p.phase === 'owner.history-verification' && p.outcome === 'error'));
      assert.ok(!phases.some(p => p.phase === 'owner.cursor-write' || p.phase === 'owner.revision-write'));
      assert.deepEqual(await db.events.get(pending.id!), pending);
      console.log('PASS real history verification false diagnostic');
    } finally { loginConsoleTrace.stop(); history.splice(-2); }
    // Empty cloud history: no cursor required, revision must still succeed.
    const savedHistory = history.splice(0);
    const savedFrom = supabase.from;
    try {
      (supabase as any).from = (table: string) => table === 'owner_accessible_events'
        ? { select() { return this; }, order() { return this; }, range() { return this; }, then(resolve: any) { return Promise.resolve({ data: [], error: null }).then(resolve); } }
        : savedFrom.call(supabase, table as any);
      await db.settings.update(1, { lastSyncAt: undefined, ownerReplayRevision: undefined });
      loginConsoleTrace.start();
      startSyncPhase('auth.submit')(undefined, 'success');
      const timing = bindSyncTiming(createTraceAttempt(300));
      const guard = () => {};
      associateSyncTiming(guard, timing);
      const pull = timing('sync.pull');
      await pullOwnerEvents('owner', () => {}, 3, guard);
      pull();
      const phases = loginConsoleTrace.snapshot().phases!;
      assert.ok(phases.some(p => p.phase === 'owner.accepted' && p.rowCount === 0));
      assert.ok(phases.some(p => p.phase === 'owner.cursor-not-required'));
      assert.ok(phases.some(p => p.phase === 'owner.revision-write' && p.outcome === 'success'));
      assert.equal((await db.settings.get(1))?.lastSyncAt, undefined);
      assert.deepEqual(await db.events.get(pending.id!), pending);
      console.log('PASS empty cloud history diagnostic / cursor not required');
    } finally { loginConsoleTrace.stop(); (supabase as any).from = savedFrom; history.push(...savedHistory); }
    contextActive = false;
    await assert.rejects(pullOwnerEvents('owner', () => {}, 3, () => { throw new Error('SYNC_CONTEXT_CHANGED'); }), /SYNC_CONTEXT_CHANGED/);
    console.log('PASS 1201 markets and 1501 events, hydration all-or-fail, no foreign rows, cursor failure boundary and progress');

    await db.events.clear();
    const unchanged = { id: 'same', type: 'field_note_created', timestamp: 1, market_id: ids[0], payload: {}, sync_status: 'synced' } as Event;
    await db.events.put(unchanged);
    const neighbor = { ...unchanged, id: 'unchanged-neighbor' };
    await db.events.put(neighbor);
    await db.events.bulkPut(Array.from({ length: 2000 }, (_, i) => ({ ...unchanged, id: `unrelated-${i}`, market_id: 'unrelated' })));
    let writes = 0;
    const countWrite = () => { writes++; };
    db.events.hook('updating', countWrite);
    const originalToArray = db.events.toArray;
    db.events.toArray = () => { throw new Error('Full event table read forbidden'); };
    try {
      await replayOwnerEvents([unchanged], { refreshSyncedPayloads: true });
      assert.equal(writes, 0, 'unchanged retained history is not rewritten');
      await replayOwnerEvents([{ ...unchanged, payload: { text: 'new cloud metadata' } }, neighbor], { refreshSyncedPayloads: true });
      assert.equal(writes, 1, 'changed synced payloads refresh without rewriting unchanged neighbors');
      await db.events.update('same', { payload: { value: NaN } });
      await replayOwnerEvents([{ ...unchanged, payload: { value: null } }], { refreshSyncedPayloads: true });
      assert.deepEqual((await db.events.get('same'))?.payload, { value: null }, 'lossy JSON equality must not skip repair of different values');
      await db.events.update('same', { sync_status: 'pending', payload: { draft: 'keep' } });
      await replayOwnerEvents([unchanged], { refreshSyncedPayloads: true });
      assert.deepEqual((await db.events.get('same'))?.payload, { draft: 'keep' });
    } finally { db.events.toArray = originalToArray; db.events.hook('updating').unsubscribe(countWrite); }
    console.log('PASS indexed replay reads, unchanged-history write elimination and changed/pending payload preservation');
    const originalLog = console.log; let replayLogs = 0;
    try {
      console.log = () => { replayLogs++; };
      await replayOwnerEvents(Array.from({ length: 100 }, (_, i) => ({ id: `quiet-${i}`, type: 'deal_closed', market_id: ids[0],
        actor_id: 'owner', timestamp: 1793318400000 + i, sync_status: 'synced', payload: { market_id: ids[0], items: [], totalAmount: 10,
          manualRevenue: 10, manualCost: 3, manualDealCount: 1, isManualEntry: true, isBackfill: true, dealDate: '2026-10-30' } } as Event)));
    } finally { console.log = originalLog; }
    assert.equal(replayLogs, 0, 'sales replay does not print hundreds of per-event messages');
    assert.equal((await db.markets.get(ids[0]))?.totalRevenue, 1000);
    assert.equal((await db.markets.get(ids[0]))?.totalProfit, 700);
    console.log('PASS quiet replay keeps revenue/profit calculations and atomic batches unchanged');
    // Real fake-indexeddb/Dexie index path, not the mocked query in unit tests.
    await db.events.bulkPut([
      { ...unchanged, id: 'combined-deal-delete', type: 'deal_deleted', payload: { event_id: 'quiet-0', market_id: ids[0] } },
      { ...unchanged, id: 'combined-interaction', type: 'interaction_recorded', payload: { type: 'touch', market_id: ids[0] } },
      { ...unchanged, id: 'combined-interaction-delete', type: 'interaction_deleted', market_id: undefined, payload: { eventId: 'combined-interaction', market_id: ids[0] } },
      { ...unchanged, id: 'combined-foreign-delete', type: 'deal_deleted', market_id: ids[1], payload: { eventId: 'quiet-1', market_id: ids[0] } },
    ] as Event[]);
    const beforeCount = await db.events.count();
    const beforeMarket = await db.markets.get(ids[0]);
    const preview = await rebuildMarketStatsFromEvents(ids[0], { dryRun: true });
    assert.equal(preview?.after.eventCount, 99);
    assert.equal(preview?.after.eventRevenue, 990);
    assert.equal(preview?.after.eventInteractionCount, 0);
    assert.equal(await db.events.count(), beforeCount);
    assert.deepEqual(await db.markets.get(ids[0]), beforeMarket);
    assert.deepEqual((await db.events.get('same'))?.payload, { draft: 'keep' });
    console.log('PASS combined tombstone index read preserves legacy payload scope, foreign exclusion and pending draft');

  } finally { (supabase as any).from = originalFrom; (supabase as any).rpc = originalRpc; await db.delete(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; db.close(); });
