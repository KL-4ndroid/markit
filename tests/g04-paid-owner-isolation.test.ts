import assert from 'node:assert/strict';
const BASE = process.env.MARKIT_ISO_SUPABASE_URL ?? 'http://127.0.0.1:54321';
assert.ok(/^http:\/\/127\.0\.0\.1(:\d+)?$/.test(BASE), 'isolated 127.0.0.1 only');
const ANON = process.env.ANON_KEY!;
assert.ok(ANON && process.env.PAID_OWNER_PW && process.env.SECOND_OWNER_PW && process.env.FREE_OWNER_PW, 'synthetic credentials required');
async function login(email: string, password: string) {
  const res = await fetch(`${BASE}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const body: any = await res.json(); assert.equal(res.status, 200, `login ${email}`);
  return { token: body.access_token as string, id: body.user.id as string };
}
async function rest(token: string | null, path: string, init: RequestInit = {}) {
  const res = await fetch(`${BASE}/rest/v1/${path}`, { ...init, headers: { apikey: ANON, ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json', Prefer: 'return=representation', ...(init.headers ?? {}) } });
  const text = await res.text(); let body: any = null; try { body = JSON.parse(text); } catch {}
  return { status: res.status, body };
}
const rows = (r: { status: number; body: any }) => { assert.ok(r.status >= 200 && r.status < 300, 'expected 2xx got ' + r.status + ' ' + JSON.stringify(r.body)); assert.ok(Array.isArray(r.body), 'expected array body got ' + JSON.stringify(r.body)); return r.body; };
async function main() {
  const paid = await login('paid-owner@local.test', process.env.PAID_OWNER_PW!); console.log('PASS P01 paid login');
  const second = await login('second-owner@local.test', process.env.SECOND_OWNER_PW!);
  const free = await login('free-owner@local.test', process.env.FREE_OWNER_PW!);
  assert.notEqual(paid.id, second.id); assert.notEqual(paid.id, free.id); console.log('PASS P02 distinct identities');
  let r = await rest(paid.token, 'markets?select=id,owner_id');
  assert.equal(rows(r).length, 40); assert.ok(rows(r).every((m:any)=>m.owner_id===paid.id));
  const paidMarketId = rows(r)[0].id; console.log('PASS P03 paid 40 markets');
  r = await rest(paid.token, 'events?select=id&limit=1000'); assert.equal(rows(r).length, 850); console.log('PASS P04 paid 850 events');
  r = await rest(second.token, 'markets?select=id,owner_id'); assert.equal(rows(r).length, 5); console.log('PASS P05 second 5 markets');
  r = await rest(second.token, `markets?select=id&owner_id=eq.${paid.id}`); assert.equal(rows(r).length, 0); console.log('PASS P06 second cannot read paid');
  r = await rest(free.token, `markets?select=id&owner_id=eq.${paid.id}`); assert.equal(rows(r).length, 0);
  r = await rest(free.token, 'events?select=id&limit=1000'); assert.equal(rows(r).length, 60); console.log('PASS P07 free isolation');
  r = await rest(null, 'markets?select=id'); assert.equal(rows(r).length, 0);
  r = await rest(null, 'events?select=id&limit=5'); assert.equal(rows(r).length, 0); console.log('PASS P08 anon 0 rows');
  r = await rest(second.token, 'markets', { method: 'POST', body: JSON.stringify({ id: crypto.randomUUID(), owner_id: paid.id, name: 'G04 cross write', location: 'x', start_date: '2026-12-22', end_date: '2026-12-22', status: 'planned' }) });
  assert.equal(r.status, 403, 'expected RLS 403 got ' + r.status + ' ' + JSON.stringify(r.body)); console.log('PASS P09 cross insert denied ' + r.status);
  r = await rest(second.token, `markets?id=eq.${paidMarketId}`, { method: 'PATCH', body: JSON.stringify({ name: 'G04 hijack' }) });
  assert.equal(rows(r).length, 0); console.log('PASS P10 cross update 0 rows');
  r = await rest(second.token, `markets?id=eq.${paidMarketId}`, { method: 'DELETE' }); assert.equal(rows(r).length, 0);
  r = await rest(paid.token, `markets?select=id,name&id=eq.${paidMarketId}`); assert.equal(rows(r).length, 1); assert.notEqual(rows(r)[0].name, 'G04 hijack'); console.log('PASS P11 cross delete 0 rows intact');
  r = await rest(second.token, 'events', { method: 'POST', body: JSON.stringify({ id: crypto.randomUUID(), type: 'g04_probe', payload: {}, actor_id: paid.id, market_id: paidMarketId, sync_status: 'synced' }) });
  assert.equal(r.status, 403, 'expected RLS 403 got ' + r.status + ' ' + JSON.stringify(r.body)); console.log('PASS P12 cross event insert denied ' + r.status);
  r = await rest(second.token, `user_settings?select=user_id&user_id=eq.${paid.id}`); assert.equal(rows(r).length, 0); console.log('PASS P13 settings isolation');
  r = await rest(second.token, `profiles?id=eq.${paid.id}`, { method: 'PATCH', body: JSON.stringify({ display_name: 'G04 hijack' }) });
  assert.equal(rows(r).length, 0); console.log('PASS P14 profile cross update 0 rows');
  r = await rest(paid.token, 'markets?select=id'); assert.equal(rows(r).length, 40);
  r = await rest(paid.token, 'events?select=id&limit=1000'); assert.equal(rows(r).length, 850); console.log('PASS P15 paid intact');
}
main().then(() => process.exit(0)).catch(e => { console.error('FAIL G04', e.message); process.exit(1); });
