import assert from 'node:assert/strict';
import { POST } from '../app/api/sales/backfill-receipt/route';
import { backfillDigest, validReceiptRequest } from '@/lib/sync/staff-backfill-receipt';

const actor = '11111111-1111-4111-8111-111111111111';
const brandId = '22222222-2222-4222-8222-222222222222';
const marketId = '33333333-3333-4333-8333-333333333333';
const eventId = '44444444-4444-4444-8444-444444444444';
const payload = {
  market_id: marketId, isBackfill: true, isManualEntry: true, dealDate: '2026-01-01',
  manualCost: 70, manualRevenue: 510, manualDealCount: 1, totalAmount: 510, paymentMethod: 'cash', items: [],
};
const row = {
  id: eventId, type: 'deal_closed', market_id: marketId, actor_id: actor,
  timestamp: '2026-12-28T13:42:42.739Z', payload,
};
const endpoint = 'http://127.0.0.1:3000/api/sales/backfill-receipt';
const testBearer = 'synthetic-staff-session';
const secret = 'sb_secret_local_test_receipt_not_a_credential';

async function exercise() {
  const originalFetch = globalThis.fetch;
  const saved = { ...process.env };
  process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:55431';
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'public-test-key';
  process.env.SUPABASE_SECRET_KEY = secret;
  let roleAllowed = true, readable = true, visible = true, extraRedaction = false;
  let protectedReads = 0;
  const badRequests: string[] = [];
  const proof = { eventId, marketId, brandId, digest: await backfillDigest(brandId, row) };
  assert.equal(await backfillDigest(brandId, { ...row, timestamp: Date.parse(row.timestamp),
    payload: Object.fromEntries(Object.entries(payload).reverse()) }), proof.digest);
  for (const change of [{ actor_id: brandId }, { market_id: eventId }, { id: actor },
    { timestamp: Date.parse(row.timestamp) + 1 }, { payload: { ...payload, manualCost: 0 } },
    { payload: { ...payload, paymentMethod: 'card' } }, { payload: { ...payload, dealDate: '2026-01-02' } }]) {
    assert.notEqual(await backfillDigest(brandId, { ...row, ...change }), proof.digest);
  }
  assert.equal(validReceiptRequest({ ...proof, actor }), false);
  assert.equal(validReceiptRequest({ ...proof, digest: 'bad' }), false);

  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    const token = request.headers.get('authorization');
    try {
      assert.equal(url.origin, 'http://127.0.0.1:55431');
      if (url.pathname === '/auth/v1/user') {
        assert.equal(token, 'Bearer ' + testBearer);
        return Response.json({ id: actor });
      }
      if (url.pathname.startsWith('/rest/v1/rpc/')) {
        const write = url.pathname.endsWith('check_subscription_write_for_actor');
        assert.ok(write || url.pathname.endsWith('check_subscription_read_for_actor'));
        assert.equal(request.headers.get('apikey'), secret);
        assert.deepEqual(await request.json(), { p_actor: actor, p_owner: brandId, p_feature: 'sales' });
        const allowed = write ? roleAllowed : readable;
        return Response.json({ allowed, enabled: true, reason: allowed ? 'allowed' : 'role_forbidden' });
      }
      assert.equal(request.method, 'GET');
      for (const [k, value] of Object.entries({ id: eventId, market_id: marketId, actor_id: actor, type: 'deal_closed' })) {
        assert.equal(url.searchParams.get(k), 'eq.' + value);
      }
      if (url.pathname === '/rest/v1/staff_accessible_events') {
        assert.equal(token, 'Bearer ' + testBearer);
        assert.equal(url.searchParams.get('relationship_owner_id'), 'eq.' + brandId);
        assert.equal(url.searchParams.get('access_type'), 'eq.staff');
        return Response.json(visible ? [{ ...row, permissions: { can_view: true, infoLevel: 2 },
          payload: { ...payload, manualCost: undefined, dealDate: extraRedaction ? undefined : payload.dealDate } }] : []);
      }
      assert.equal(url.pathname, '/rest/v1/events');
      assert.equal(request.headers.get('apikey'), secret);
      protectedReads++;
      return Response.json([row]);
    } catch (e) {
      badRequests.push(String(e));
      return Response.json({}, { status: 400 });
    }
  };
  const submit = async (body: unknown, authenticated = true) => {
    const res = await POST(new Request(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json',
        ...(authenticated ? { Authorization: 'Bearer ' + testBearer } : {}) },
      body: JSON.stringify(body),
    }));
    assert.deepEqual(badRequests, []);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    return res.json();
  };
  try {
    const denied = { confirmed: false };
    assert.deepEqual(await submit(proof, false), denied);
    assert.deepEqual(await submit({ ...proof, note: 'x'.repeat(1024) }), denied);
    visible = false;
    assert.deepEqual(await submit(proof), denied);
    visible = true;
    roleAllowed = false;
    assert.deepEqual(await submit(proof), denied);
    roleAllowed = true;
    readable = false;
    assert.deepEqual(await submit(proof), denied);
    assert.equal(protectedReads, 0);
    readable = true;
    assert.deepEqual(await submit(proof), { confirmed: true, eventId });
    extraRedaction = true;
    assert.deepEqual(await submit(proof), denied);
    extraRedaction = false;
    const wrongCost = await backfillDigest(brandId, { ...row, payload: { ...payload, manualCost: 0 } });
    assert.deepEqual(await submit({ ...proof, digest: wrongCost }), denied);
    delete process.env.SUPABASE_SECRET_KEY;
    assert.deepEqual(await submit(proof), denied);
    console.log('PASS staff receipt: verified actor, scoped read/write, exact original, private response, unavailable service');
  } finally {
    globalThis.fetch = originalFetch;
    process.env = saved;
  }
}
exercise().catch(e => { console.error(e); process.exitCode = 1; });
