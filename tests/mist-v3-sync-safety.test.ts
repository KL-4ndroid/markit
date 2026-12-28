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
  const receiptIds = ['1','2','3','4','5'].map(x => 'dddddddd-dddd-4ddd-8ddd-ddddddddddd' + x);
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
          if (receiptIds.includes(id)) return { data: null, error: null };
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
  const brand = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const market = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  await db.markets.add({ id: market, owner_id: brand, status: 'completed',
    name: 'Test', location: 'Local', dates: ['2026-12-26'], startDate: '2026-12-26', endDate: '2026-12-26',
    registrationFee: 0, boothCost: 0, createdAt: 1, updatedAt: 1 });
  for (const id of receiptIds) {
    const base = make(id);
    await db.events.add({ ...base, market_id: market,
      payload: { ...base.payload, market_id: market, isBackfill: true, manualCost: 70 } });
  }
  mock.method(supabase.auth, 'getSession', async () => ({
    data: { session: { user: { id: owner }, access_token: 'synthetic-token' } }, error: null,
  }));
  const requests: string[] = [];
  globalThis.fetch = async (url, init) => {
    assert.ok(String(url).endsWith('/api/sales/backfill-receipt'));
    const body = JSON.parse(String(init?.body));
    assert.deepEqual(Object.keys(body).sort(), ['brandId','digest','eventId','marketId']);
    assert.equal(body.brandId, brand);
    assert.match(body.digest, /^[a-f0-9]{64}$/);
    const id = body.eventId;
    requests.push(id);
    if (id === receiptIds[1]) return Response.json({ confirmed: true, eventId: receiptIds[0] });
    if (id === receiptIds[2]) {
      await db.events.update(id, { sync_status: 'synced' });
      throw new Error('late transport failure');
    }
    if (id === receiptIds[3]) {
      const current = await db.events.get(id);
      await db.events.put({ ...current!, payload: { ...current!.payload, manualCost: 99 } });
    }
    if (id === receiptIds[4]) return Response.json({ confirmed: false });
    return Response.json({ confirmed: true, eventId: id });
  };
  assert.equal(await pushEvents(owner), 0);
  assert.deepEqual(requests.sort(), [...receiptIds].sort());
  const final = await db.events.bulkGet(receiptIds);
  assert.deepEqual(final.map(e => e?.sync_status), ['synced','local_only','synced','local_only','local_only']);
  assert.equal(final[3]?.payload.manualCost, 99);
  console.log('PASS staff receipt event binding, changed local order, and late response from a sibling tab');
  console.log('PASS push with existing IDs, racing inserts, policy denials, isolated owner and explicit migration');
}
run().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => {
  db.close();
  mock.restoreAll();
});
