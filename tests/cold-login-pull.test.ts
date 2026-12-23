import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { db } from '../lib/db';
import { supabase } from '../lib/supabase/client';
import { pullOwnerEvents } from '../lib/sync/owner-pull-service';
import { associateSyncTiming, type SyncPhase } from '../lib/sync/sync-phase-timing';
import { pushEvents } from '../lib/sync/sync-push-service';
import { getUserSettings, saveUserSettings } from '../lib/supabase/settings';
import { acquireSyncLock, releaseSyncLock, getSyncLockGeneration, isSyncLockActive, resetSyncRuntimeState } from '../lib/sync/sync-runtime-state';

async function main() {
  const originalFrom = supabase.from;
  const originalRpc = supabase.rpc;
  try {
    let scope = 'legacy';
    (supabase as any).rpc = async () => ({data:{ownerId:'owner',enforced:scope!=='legacy',scope},error:null});
    await db.settings.put({ id: 1, lastSyncAt: 123 } as any);
    await db.markets.put({ id: 'market', owner_id: 'owner', totalRevenue: 0, totalDeals: 0 } as any);
    const rows = Array.from({ length: 501 }, (_, i) => ({
      id: `event-${i}`, type: 'field_note_created', market_id: 'market', actor_id: 'owner', payload: {},
      timestamp: new Date(1000 + i).toISOString(), created_at: new Date(2000 + i).toISOString(),
    }));
    const requests: { table: string; range?: number[]; gte?: unknown[] }[] = [];
    let fail = true;
    (supabase as any).from = (table: string) => {
      const request: (typeof requests)[number] = { table }; requests.push(request);
      const builder: any = {
        select: () => builder, eq: () => builder, in: () => builder, or: () => builder, is: () => builder, order: () => builder,
        gte: (...args: unknown[]) => { request.gte = args; return builder; },
        range: (a: number, b: number) => { request.range = [a, b]; return builder; },
        then: (resolve: any, reject: any) => {
          if (table === 'market_members') return Promise.resolve({ data: [{ market_id: 'market', user_id: 'owner' }], error: null }).then(resolve, reject);
          if (table === 'owner_accessible_markets') return Promise.resolve({ data: [{ id: 'market' }], error: null }).then(resolve, reject);
          const data = rows.slice(request.range![0], request.range![1] + 1).map(e => fail && e.id === 'event-499'
            ? { ...e, type: 'operation_schedule_updated', payload: { scheduleId: 'missing', updates: {} } } : e);
          return Promise.resolve({ data, error: null, status: 206 }).then(resolve, reject);
        },
      };
      return builder;
    };
    await assert.rejects(pullOwnerEvents('owner', () => {}, 3), /not found/);
    assert.equal((await db.settings.get(1))?.lastSyncAt, 123, 'failure cannot advance cursor');
    assert.equal(await db.events.count(), 450, 'earlier committed batches survive; failed batch rolls back');
    assert.equal(await db.events.get('event-499'), undefined);
    fail = false;
    requests.length = 0;
    const stages: string[] = [];
    const diagnostic: {phase: SyncPhase; count?: number; outcome?: string}[] = [];
    const guard = () => undefined;
    associateSyncTiming(guard, phase => (count, outcome) => { diagnostic.push({phase,count,outcome}); });
    await pullOwnerEvents('owner', (_c, _t, label) => { if (label) stages.push(label); }, 3, guard);
    const counts = (phase: SyncPhase) => diagnostic.filter(x=>x.phase===phase).map(x=>x.count);
    assert.deepEqual(counts('owner.event-page'),[500,1,0]);
    assert.deepEqual(counts('owner.event-page-offset'),[0,500,501]);
    assert.deepEqual(counts('owner.event-page-status'),[206,206,206]);
    assert.deepEqual(counts('owner.event-duplicate'),[0]);
    assert.deepEqual(counts('owner.event-missing-id'),[0]);
    assert.deepEqual(counts('owner.event-order-inversion'),[0]);
    assert.equal(await db.events.count(), 501, 'retry completes remaining events without duplicate IDs');
    assert.equal((await db.settings.get(1))?.lastSyncAt, 2500);
    assert.deepEqual(requests.filter(r => r.table === 'owner_accessible_events').map(r => r.range), [[0,499],[500,999],[501,1000]], 'owner uses bounded 500-row pages and confirms the empty terminal page');
    assert.ok(stages.includes('正在補齊市集資料') && stages.includes('正在整理歷史紀錄'));
    requests.length = 0;
    await pullOwnerEvents('owner', () => {}, 3);
    assert.deepEqual(requests.find(r => r.table === 'owner_accessible_events')?.gte, ['created_at', new Date(2500).toISOString()]);
    scope = 'foundation'; requests.length = 0;
    await pullOwnerEvents('owner', () => {}, 3);
    assert.equal(requests.find(r => r.table === 'owner_accessible_events')?.gte,undefined,'downgrade changes the cursor scope');
    await db.events.update('event-0',{sync_status:'pending',payload:{draft:'keep'}});
    scope = 'paid'; requests.length = 0;
    await pullOwnerEvents('owner', () => {}, 3);
    assert.equal(requests.find(r => r.table === 'owner_accessible_events')?.gte,undefined,'upgrade checks full retained history rather than the restricted cursor');
    assert.equal(await db.events.count(),501,'scope changes do not duplicate or delete event records');
    assert.equal((await db.events.get('event-0'))?.sync_status,'pending','a cloud ID cannot acknowledge a different pending draft');
    assert.deepEqual((await db.events.get('event-0'))?.payload,{draft:'keep'});
    await db.events.update('event-0',{sync_status:'synced'});
    requests.length = 0;
    assert.equal(await pushEvents('owner'), 0);
    assert.equal(requests.length, 0, 'no upload means no profile network lookup');

    let reads = 0;
    const resolvers: ((v: any) => void)[] = [];
    (supabase as any).from = () => {
      const builder: any = { select: () => builder, eq: () => builder,
        single: () => { reads++; return new Promise(resolve => resolvers.push(resolve)); },
        upsert: async () => ({ error: null }),
      }; return builder;
    };
    const first = getUserSettings('one');
    const second = getUserSettings('one');
    const other = getUserSettings('two');
    assert.equal(reads, 2, 'same user shares in-flight settings; other user stays isolated');
    resolvers[0]({ data: { user_id: 'one' }, error: null }); resolvers[1]({ data: { user_id: 'two' }, error: null });
    await Promise.all([first, second, other]);
    const stale = getUserSettings('one');
    await saveUserSettings('one', { brand_name: 'new' });
    const fresh = getUserSettings('one');
    assert.equal(reads, 4, 'saving invalidates an in-flight older read');
    resolvers[2]({ data: null, error: null }); resolvers[3]({ data: { brand_name: 'new' }, error: null });
    await Promise.all([stale, fresh]);
    resetSyncRuntimeState();
    assert.equal(acquireSyncLock(), true);
    const oldGeneration = getSyncLockGeneration();
    resetSyncRuntimeState();
    assert.equal(acquireSyncLock(), true);
    const newGeneration = getSyncLockGeneration();
    releaseSyncLock(oldGeneration);
    assert.equal(isSyncLockActive(), true, 'old identity cannot release the current identity lock');
    releaseSyncLock(newGeneration);
    assert.equal(isSyncLockActive(), false);
    console.log('PASS cold login pull: paginated recovery, failure/cursor boundary, resumable batches, readable stages, no-op push, settings coalescing and invalidation');
  } finally { (supabase as any).from = originalFrom; (supabase as any).rpc = originalRpc; await db.delete(); }
}
void main();
