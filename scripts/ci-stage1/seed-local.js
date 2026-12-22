// MARKIT Stage 1 isolated seed (D6C semantics). Default dry-run; --apply writes.
const crypto = require('crypto');
const { Client } = require('pg');
function fail(m) { console.error('REFUSED: ' + m); process.exit(2); }
const apply = process.argv.includes('--apply');
if (process.env.MARKIT_ISO_CONFIRM !== 'MARKIT-ISOLATED-LOCAL-V1') fail('MARKIT_ISO_CONFIRM must be MARKIT-ISOLATED-LOCAL-V1');
const db = { host: process.env.MARKIT_ISO_DB_HOST, port: Number(process.env.MARKIT_ISO_DB_PORT), database: process.env.MARKIT_ISO_DB_NAME, user: process.env.MARKIT_ISO_DB_USER, password: process.env.MARKIT_ISO_DB_PASSWORD || undefined };
if (!db.host || !db.port || !db.database || !db.user) fail('MARKIT_ISO_DB_HOST/PORT/NAME/USER required (no defaults)');
if (!['127.0.0.1', 'localhost', 'postgres', 'db'].includes(db.host)) fail('DB host must be isolated: ' + db.host);
const BASE = process.env.MARKIT_ISO_SUPABASE_URL || 'http://127.0.0.1:54321';
if (!/^http:\/\/127\.0\.0\.1(:\d+)?$/.test(BASE)) fail('MARKIT_ISO_SUPABASE_URL must be 127.0.0.1');
const SERVICE = process.env.SERVICE_ROLE_KEY;
const USERS = [
  { key: 'free', email: 'free-owner@local.test', pw: process.env.FREE_OWNER_PW },
  { key: 'paid', email: 'paid-owner@local.test', pw: process.env.PAID_OWNER_PW },
  { key: 'staff', email: 'staff@local.test', pw: process.env.STAFF_PW },
  { key: 'second', email: 'second-owner@local.test', pw: process.env.SECOND_OWNER_PW },
];
for (const u of USERS) if (!u.pw) fail('missing password env for ' + u.email);
if (!SERVICE) fail('SERVICE_ROLE_KEY required');
function uuid(seed) { const h = crypto.createHash('sha256').update('markit-local-seed:' + seed).digest('hex'); return h.slice(0,8)+'-'+h.slice(8,12)+'-4'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32); }
async function columns(client, table) { const r = await client.query("SELECT column_name, data_type FROM information_schema.columns WHERE table_schema='public' AND table_name=$1", [table]); return new Map(r.rows.map(x => [x.column_name, x.data_type])); }
async function insertRows(client, table, rows) {
  if (!rows.length) return;
  const cols = await columns(client, table);
  const keys = Object.keys(rows[0]).filter(k => cols.has(k));
  for (let i = 0; i < rows.length; i += 100) {
    const batch = rows.slice(i, i + 100);
    const vals = []; const params = [];
    batch.forEach((row, ri) => { vals.push('(' + keys.map((k, ki) => '$' + (ri * keys.length + ki + 1)).join(',') + ')'); keys.forEach(k => { const v = row[k]; params.push(v !== null && typeof v === 'object' ? JSON.stringify(v) : v); }); });
    await client.query('INSERT INTO public."' + table + '" (' + keys.map(k => '"' + k + '"').join(',') + ') VALUES ' + vals.join(',') + ' ON CONFLICT DO NOTHING', params);
  }
  console.log('seeded ' + table + ' x' + rows.length);
}
async function ensureUser(u) {
  const headers = { apikey: SERVICE, Authorization: 'Bearer ' + SERVICE, 'Content-Type': 'application/json' };
  let res = await fetch(BASE + '/auth/v1/admin/users', { method: 'POST', headers, body: JSON.stringify({ email: u.email, password: u.pw, email_confirm: true, user_metadata: { source: 'local_seed', seed_key: u.key } }) });
  let body = await res.json().catch(() => ({}));
  if (res.ok && body.id) return body.id;
  res = await fetch(BASE + '/auth/v1/admin/users?per_page=1000', { headers });
  body = await res.json().catch(() => ({}));
  const found = (body.users || []).find(x => x.email === u.email);
  if (found) return found.id;
  throw new Error('create user ' + u.email + ' failed ' + res.status);
}
async function seedOwner(client, owner, marketsN, productsN, eventsN) {
  const markets = [];
  for (let i = 0; i < marketsN; i++) {
    const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
    markets.push({ id: uuid(owner.key + ':market:' + i), owner_id: owner.id, user_id: owner.id, name: owner.key + ' market ' + (i + 1), location: 'local', start_date: d, end_date: d, date: d, status: 'completed', start_time: '11:00', end_time: '18:00', operating_start_time: '11:00', operating_end_time: '18:00' });
  }
  await insertRows(client, 'markets', markets);
  await insertRows(client, 'market_members', markets.map(m => ({ id: uuid(owner.key + ':member:' + m.id), market_id: m.id, user_id: owner.id, role: 'owner' })));
  const products = [];
  for (let i = 0; i < productsN; i++) products.push({ id: uuid(owner.key + ':product:' + i), owner_id: owner.id, user_id: owner.id, market_id: markets[i % markets.length].id, name: owner.key + ' product ' + (i + 1), category: 'accessory', price: 100 + i, stock: 10 });
  await insertRows(client, 'products', products);
  const events = [];
  for (let i = 0; i < eventsN; i++) {
    const market = markets[i % markets.length];
    const type = i % 2 === 0 ? 'deal_closed' : 'interaction_recorded';
    const ts = new Date(Date.UTC(2026, 0, 1, 11, 0, i)).toISOString();
    events.push({ id: uuid(owner.key + ':event:' + i), actor_id: owner.id, user_id: owner.id, owner_id: owner.id, market_id: market.id, type, event_type: type, sync_status: 'synced', created_at: ts, updated_at: ts, payload: { market_id: market.id, totalAmount: 100 + (i % 50), items: [{ product_id: products[i % products.length].id, quantity: 1, price: 100 }], paymentMethod: 'cash' }, metadata: { source: 'local_seed' } });
  }
  await insertRows(client, 'events', events);
}
async function main() {
  const client = new Client(db); await client.connect();
  try {
    const id = (await client.query('SELECT current_database() AS db, current_user AS usr, inet_server_port() AS port')).rows[0];
    if (id.db !== db.database || id.usr !== db.user || Number(id.port) !== db.port) fail('connection identity mismatch ' + JSON.stringify(id));
    const marker = await client.query("SELECT to_regclass('markit_isolation.marker') AS reg");
    if (!marker.rows[0].reg) fail('markit_isolation.marker missing; run init-fresh-db first');
    for (const t of ['profiles', 'markets', 'products', 'events']) {
      const r = await client.query('SELECT to_regclass($1) AS reg', ['public.' + t]);
      if (!r.rows[0].reg) fail('required table missing: public.' + t);
    }
    console.log('guard ok; apply=' + apply + ' plan: users=4 paid=40/20/850 free=5/5/60 second=5/5/60');
    if (!apply) { console.log('dry-run only; pass --apply to write'); return; }
    for (const u of USERS) { u.id = await ensureUser(u); console.log('user ' + u.email + ' ' + u.id); }
    await client.query("UPDATE auth.users SET role='authenticated' WHERE email LIKE '%@local.test'");
    await insertRows(client, 'profiles', USERS.map(u => ({ id: u.id, email: u.email, display_name: u.key, name: u.key, role: u.key === 'staff' ? 'staff' : 'owner' })));
    const paid = USERS.find(u => u.key === 'paid'); const staff = USERS.find(u => u.key === 'staff');
    await client.query("INSERT INTO public.subscription_accounts (owner_id, plan_code, plan_source, billing_status, entitlement_status) VALUES ($1,'team','admin','none','active') ON CONFLICT (owner_id) DO UPDATE SET plan_code='team', plan_source='admin', billing_status='none', entitlement_status='active', entitlement_ends_at=NULL", [paid.id]);
    for (const key of ['free', 'second']) { const u = USERS.find(x => x.key === key); await client.query('INSERT INTO public.subscription_accounts (owner_id) VALUES ($1) ON CONFLICT (owner_id) DO NOTHING', [u.id]); }
    await client.query("SELECT set_config('request.jwt.claims', '{\"role\":\"service_role\"}', false)");
    await client.query("INSERT INTO public.staff_relationships (owner_id, staff_id, staff_email, status, role, permissions, accepted_at) VALUES ($1, $2, 'staff@local.test', 'active', 'manager', '{\"can_view\":true,\"can_edit\":true,\"infoLevel\":2}'::jsonb, now()) ON CONFLICT DO NOTHING", [paid.id, staff.id]);
    await seedOwner(client, paid, 40, 20, 850);
    await seedOwner(client, USERS.find(u => u.key === 'free'), 5, 5, 60);
    await seedOwner(client, USERS.find(u => u.key === 'second'), 5, 5, 60);
    console.log('DONE seed-local');
  } finally { await client.end(); }
}
main().catch(e => { console.error('FAIL seed-local', e.message); process.exit(1); });
