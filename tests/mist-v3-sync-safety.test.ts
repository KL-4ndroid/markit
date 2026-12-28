import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { db } from '@/lib/db';
import { supabase } from '@/lib/supabase/client';
import { pushEvents } from '@/lib/sync/sync-push-service';
import type { Event } from '@/types/db';

const owner = '11111111-1111-4111-8111-111111111111';
const make = (id: string, actor = owner): Event => ({
  id, actor_id: actor, type: 'deal_closed', market_id: 'm', sync_status: 'local_only',
  timestamp: Date.parse('2026-12-26T14:03:32.716Z'),
  payload: { market_id: 'm', dealDate: '2026-12-26', totalAmount: 800, paymentMethod: 'cash',
    isManualEntry: true, manualDealCount: 1, manualRevenue: 800, items: [] },
});

async function run() {
  assert.match(indexedDB.constructor.name, /FDBFactory/);
  globalThis.fetch = async () => { throw new Error('network forbidden'); };
  const insertions: string[] = [];
  const reads: string[] = [];
  mock.method(supabase, 'rpc', async (name: string) => {
    assert.equal(name, 'read_subscription_data_scope');
    return { data: { ownerId: owner, scope: 'paid', enforced: true } };
  });
  mock.method(supabase, 'from', (table: string) => ({
    select(fields: string) {
      return { eq(_key: string, id: string) {
        if (table === 'profiles') return { single: async () => ({ data: { id: owner } }) };
        assert.equal(table, 'events');
        reads.push(id);
        return { maybeSingle: async () => {
          if (!fields.includes('payload')) return { data: id.startsWith('existing') ? { id } : null };
          const data = make(id);
          if (id === 'conflict-other-actor') data.actor_id = 'another';
          if (id === 'existing-different') data.payload.totalAmount = 900;
          if (id === 'conflict-hidden') return { data: null, error: { code: '42501' } };
          if (id === 'not-this-key') return { data: null };
          return { data: { ...data, timestamp: new Date(data.timestamp).toISOString() } };
        } };
      } };
    },
    async insert(row: Event) {
      assert.equal(table, 'events');
      assert.equal(row.actor_id, owner);
      insertions.push(row.id!);
      if (row.id === 'accepted') return { error: null };
      if (row.id === 'denied') return { error: { code: '42501' } };
      return { error: { code: '23505' } };
    },
  }));
  await db.open();
  const accepted = ['existing-same', 'race-same', 'accepted'];
  const rejected = ['existing-different', 'conflict-other-actor', 'conflict-hidden', 'not-this-key', 'denied'];
  const rows = [...accepted, ...rejected].map(id => make(id));
  rows.push(make('other-login', 'someone-else'), make('unbound', 'local'));
  await db.events.bulkAdd(rows);
  assert.equal(await pushEvents(owner), 1);
  for (const original of rows) {
    const current = await db.events.get(original.id!);
    assert.deepEqual(current, { ...original, sync_status: accepted.includes(original.id!) ? 'synced' : 'local_only' });
  }
  assert.equal(reads.includes('other-login') || reads.includes('unbound'), false);
  assert.deepEqual(insertions.sort(), ['accepted', 'conflict-hidden', 'conflict-other-actor', 'denied', 'not-this-key', 'race-same']);
  assert.equal(await pushEvents(owner), 0);
  assert.equal(insertions.filter(id => id === 'accepted' || id === 'race-same').length, 2);
  console.log('PASS push with existing IDs, racing inserts, policy denials, isolated owner and explicit migration');
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  db.close();
  mock.restoreAll();
});
