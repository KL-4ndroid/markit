/** Disposable PostgreSQL regression. Reuses the optional PGlite runtime, without any network. */
import assert from 'node:assert/strict';
import { randomUUID as uuid } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const runtime = resolve(process.env.OSQ_PGLITE_RUNTIME
  ?? '.codex-artifacts/region-sql-runtime/node_modules/@electric-sql/pglite/dist/index.js');
const { PGlite } = await import(pathToFileURL(runtime).href);
const pg = new PGlite();
const file = path => readFileSync(path, 'utf8');
const filename = '098_restore_private_market_journal_owner_reads.sql';
const plans = ['free', 'pro', 'team'];
const owners = Object.fromEntries(plans.map(plan => [plan, uuid()]));
const markets = Object.fromEntries(plans.map(plan => [plan, uuid()]));
const staff = Object.fromEntries(['operator', 'manager', 'viewer'].map(role => [role, uuid()]));
const journal = Object.fromEntries(plans.map(plan => [plan, uuid()]));
const deletedMarket = uuid();
const deletedMarketJournal = uuid();
const mismatchedJournal = uuid();
let passed = 0;

async function check(name, fn) {
  await fn();
  passed++;
  console.log(`PASS ${name}`);
}

async function asUser(id, role = 'authenticated') {
  await pg.exec('RESET ROLE');
  await pg.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [id ?? '']);
  await pg.exec(`SET ROLE ${role}`);
}

const rows = async (sql, params = []) => (await pg.query(sql, params)).rows;
const count = async (sql, params) => (await rows(sql, params)).length;
const readJournal = id => rows('SELECT id, body, deleted_at FROM market_journals WHERE id = $1', [id]);
const save = (id, market, revision, mutation, deleted = false) =>
  pg.query('SELECT (save_market_journal($1, $2, NULL, $3, $4, $5, $6)).revision',
    [id, market, 'synthetic journal', revision, mutation, deleted]);

// Journal policy, plan helpers and rejection fences run in PostgreSQL. The market
// projection includes the relevant deployed branches and fence on a small schema.
try {
  console.log((await rows('SELECT version()'))[0].version);
  await pg.exec(`
    CREATE ROLE authenticated;
    CREATE ROLE anon;
    CREATE ROLE service_role BYPASSRLS;
    CREATE SCHEMA auth;
    CREATE SCHEMA deletion_engine_private;
    GRANT USAGE ON SCHEMA auth, deletion_engine_private TO authenticated, anon;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE
      AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    CREATE TABLE auth.users(id uuid PRIMARY KEY);
    CREATE TABLE plans(owner_id uuid PRIMARY KEY, code text NOT NULL);
    CREATE TABLE subscription_read_guard_settings(singleton boolean PRIMARY KEY, enforce_all boolean NOT NULL);
    INSERT INTO subscription_read_guard_settings VALUES (true, true);
    CREATE TABLE staff_relationships(owner_id uuid, staff_id uuid, status text, role text, permissions jsonb);
    CREATE TABLE markets(
      id uuid PRIMARY KEY, owner_id uuid NOT NULL, is_deleted boolean, total_revenue numeric,
      start_date date, end_date date, session_origin text, schedule_revision int, schedule_occurrence_state text
    );
    CREATE TABLE products(id uuid PRIMARY KEY, owner_id uuid);
    CREATE TABLE events(id uuid, market_id uuid, actor_id uuid, type text, payload jsonb, timestamp timestamptz);
    CREATE FUNCTION subscription_effective_plan(p_owner uuid) RETURNS text
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
      AS $$ SELECT code FROM plans WHERE owner_id = p_owner $$;
    CREATE FUNCTION has_authoritative_team_entitlement(p_owner uuid) RETURNS boolean
      LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public
      AS $$ SELECT subscription_effective_plan(p_owner) = 'team' $$;
    CREATE TABLE deletion_engine_private.frozen(owner_id uuid PRIMARY KEY);
    CREATE FUNCTION deletion_engine_private.identity_allowed(actor uuid, worker boolean DEFAULT true)
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
      AS $$ SELECT NOT EXISTS (SELECT 1 FROM deletion_engine_private.frozen WHERE owner_id = actor) $$;
    CREATE FUNCTION deletion_engine_private.actor_enabled(actor uuid)
      RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog
      AS $$ SELECT deletion_engine_private.identity_allowed(actor, false) $$;
  `);
  const retention = file('supabase/migrations/092_subscription_retained_data_reads.sql');
  for (const name of ['guard_active', 'paid', 'owner_paid', 'staff']) {
    const start = retention.indexOf(`CREATE OR REPLACE FUNCTION public.subscription_read_${name}(`);
    const end = retention.indexOf('$body$;', start);
    assert.ok(start >= 0 && end > start, name);
    await pg.exec(retention.slice(start, end + '$body$;'.length));
  }
  const fence = file('docs/subscription/drafts/ACCOUNT_DELETION_ACCESS_FENCE_2026_11_02.sql');
  for (const name of ['visible_row', 'record_enabled']) {
    const start = fence.lastIndexOf('CREATE ', fence.indexOf(`FUNCTION deletion_engine_private.${name}(r jsonb)`));
    const end = fence.indexOf('$$;', fence.indexOf('AS $$', start));
    assert.ok(start >= 0 && end > start, name);
    await pg.exec(fence.slice(start, end + '$$;'.length));
  }
  await pg.exec(`
    ALTER TABLE markets ENABLE ROW LEVEL SECURITY;
    CREATE POLICY owner_read ON markets FOR SELECT TO authenticated USING (owner_id = auth.uid());
    CREATE POLICY subscription_retained_paid_read ON markets AS RESTRICTIVE FOR SELECT TO authenticated
      USING (public.subscription_read_owner_paid(owner_id));
    GRANT SELECT ON markets TO authenticated;
    CREATE VIEW public.staff_accessible_markets WITH (security_barrier = true) AS
      SELECT v.id, v.owner_id, v.is_deleted, v.access_type, v.relationship_owner_id,
        CASE WHEN v.access_type = 'owner' AND public.subscription_read_paid(v.owner_id)
          THEN v.total_revenue END AS total_revenue
      FROM (
        SELECT m.*, 'owner'::text AS access_type, m.owner_id AS relationship_owner_id
        FROM public.markets m WHERE m.owner_id = auth.uid() AND NOT COALESCE(m.is_deleted, false)
        UNION ALL
        SELECT m.*, 'staff'::text, sr.owner_id
        FROM public.markets m JOIN public.staff_relationships sr ON sr.owner_id = m.owner_id
        WHERE sr.staff_id = auth.uid() AND sr.status = 'active' AND NOT COALESCE(m.is_deleted, false)
      ) v
      WHERE ((v.access_type = 'owner' AND v.owner_id = auth.uid())
        OR (v.access_type = 'staff' AND public.subscription_read_staff(v.relationship_owner_id)))
        AND deletion_engine_private.visible_row(to_jsonb(v));
    GRANT SELECT ON public.staff_accessible_markets TO authenticated;
  `);
  await pg.exec(file('supabase/migrations/076_add_private_market_journals.sql'));
  await pg.exec(`
    CREATE POLICY deletion_engine_read_fence ON public.market_journals AS RESTRICTIVE FOR ALL TO authenticated
      USING (deletion_engine_private.actor_enabled(auth.uid())
        AND deletion_engine_private.record_enabled(to_jsonb(market_journals.*)))
      WITH CHECK (deletion_engine_private.actor_enabled(auth.uid())
        AND deletion_engine_private.record_enabled(to_jsonb(market_journals.*)));
  `);

  for (const id of [...Object.values(owners), ...Object.values(staff)]) {
    await pg.query('INSERT INTO auth.users VALUES ($1)', [id]);
  }
  for (const plan of plans) {
    await pg.query('INSERT INTO plans VALUES ($1, $2)', [owners[plan], plan]);
    await pg.query('INSERT INTO markets(id, owner_id, is_deleted, total_revenue) VALUES ($1, $2, $3, 123)',
      [markets[plan], owners[plan], plan === 'free' ? null : false]);
    await asUser(owners[plan]);
    await save(journal[plan], markets[plan], 0, uuid());
    await pg.exec('RESET ROLE');
  }
  for (const [role, id] of Object.entries(staff)) {
    await pg.query("INSERT INTO staff_relationships VALUES ($1, $2, 'active', $3, '{\"can_view\":true}')",
      [owners.team, id, role]);
  }
  await pg.query('INSERT INTO markets(id, owner_id, is_deleted) VALUES ($1, $2, true)', [deletedMarket, owners.team]);
  for (const [id, owner, market] of [
    [deletedMarketJournal, owners.team, deletedMarket],
    [mismatchedJournal, owners.team, markets.pro],
  ]) {
    await pg.query(`INSERT INTO market_journals(id, owner_id, market_id, author_id, body, revision, mutation_id)
      VALUES ($1, $2, $3, $2, 'synthetic edge case', 1, $4)`, [id, owner, market, uuid()]);
  }

  const catalog = () => rows(`
    SELECT schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
    FROM pg_policies ORDER BY schemaname, tablename, policyname`);
  const otherCatalog = () => rows(`
    SELECT 'proc' AS kind, oid::text, pg_get_functiondef(oid) AS definition, proacl::text AS acl
    FROM pg_proc WHERE pronamespace IN ('public'::regnamespace, 'deletion_engine_private'::regnamespace)
    UNION ALL
    SELECT 'rel', oid::text, CASE WHEN relkind = 'v' THEN pg_get_viewdef(oid) END, relacl::text
    FROM pg_class WHERE relnamespace = 'public'::regnamespace
    UNION ALL
    SELECT 'trigger', oid::text, pg_get_triggerdef(oid), tgenabled::text FROM pg_trigger WHERE NOT tgisinternal
    ORDER BY kind, oid`);
  const before = await catalog();
  const beforeOther = await otherCatalog();
  const beforeData = await rows('SELECT * FROM market_journals ORDER BY id');
  await check('076 active free owner journal exists but SELECT returns zero with paid RLS', async () => {
    assert.ok(beforeData.find(row => row.id === journal.free));
    await asUser(owners.free);
    assert.equal(await count('SELECT id FROM staff_accessible_markets WHERE id = $1', [markets.free]), 1);
    assert.equal(await count('SELECT id FROM markets WHERE id = $1', [markets.free]), 0);
    assert.equal((await readJournal(journal.free)).length, 0);
  });
  await pg.exec('RESET ROLE');
  await pg.exec(file(`supabase/migrations/${filename}`));
  await pg.exec(file(`supabase/migrations/${filename}`));

  await check('098 changes one USING expression only; rows, view, ACL, triggers and functions are identical', async () => {
    const after = await catalog();
    const policyIndex = before.findIndex(row => row.policyname === 'market_journals_owner_read');
    assert.notEqual(before[policyIndex].qual, after[policyIndex].qual);
    after[policyIndex].qual = before[policyIndex].qual;
    assert.deepEqual(after, before);
    assert.deepEqual(await otherCatalog(), beforeOther);
    assert.deepEqual(await rows('SELECT * FROM market_journals ORDER BY id'), beforeData);
  });
  for (const plan of plans) {
    await check(`098 ${plan} owner reads own journal and retains its markets tier`, async () => {
      await asUser(owners[plan]);
      assert.equal((await readJournal(journal[plan]))[0]?.body, 'synthetic journal');
      assert.equal(await count('SELECT id FROM markets WHERE id = $1', [markets[plan]]), plan === 'free' ? 0 : 1);
      const projection = await rows('SELECT total_revenue FROM staff_accessible_markets WHERE id = $1', [markets[plan]]);
      assert.equal(projection[0].total_revenue, plan === 'free' ? null : '123');
    });
  }
  await check('098 other brand cannot read by ID or through an aggregate', async () => {
    await asUser(owners.pro);
    assert.equal((await readJournal(journal.team)).length, 0);
    assert.equal(await count('SELECT id FROM market_journals'), 1);
  });
  for (const [role, id] of Object.entries(staff)) {
    await check(`098 same-brand ${role} sees staff market but cannot read owner journal`, async () => {
      await asUser(id);
      assert.equal((await rows('SELECT access_type FROM staff_accessible_markets WHERE id = $1', [markets.team]))[0]?.access_type, 'staff');
      assert.equal(await count('SELECT id FROM market_journals'), 0);
    });
  }
  await check('098 anonymous SELECT, view and writer denied', async () => {
    await asUser(null, 'anon');
    for (const rel of ['market_journals', 'staff_accessible_markets']) {
      await assert.rejects(pg.query(`SELECT * FROM ${rel}`), { code: '42501' });
    }
    await assert.rejects(save(uuid(), markets.free, 0, uuid()), { code: '42501' });
  });
  await check('098 excludes deleted markets and journals pointing to a market owned by someone else', async () => {
    await asUser(owners.team);
    assert.equal((await readJournal(deletedMarketJournal)).length, 0);
    assert.equal((await readJournal(mismatchedJournal)).length, 0);
  });
  await check('098 existing account-deletion fence still hides owner and staff view rows', async () => {
    await pg.exec('RESET ROLE');
    await pg.query('INSERT INTO deletion_engine_private.frozen VALUES ($1)', [owners.team]);
    await asUser(owners.team);
    assert.equal((await readJournal(journal.team)).length, 0);
    await asUser(staff.manager);
    assert.equal(await count('SELECT id FROM staff_accessible_markets WHERE id = $1', [markets.team]), 0);
    await pg.exec('RESET ROLE');
    await pg.exec('DELETE FROM deletion_engine_private.frozen');
  });
  await check('098 free owner exact retry, CAS and readable tombstone stay intact', async () => {
    await asUser(owners.free);
    const mutation = uuid();
    assert.equal((await save(journal.free, markets.free, 1, mutation, true)).rows[0].revision, 2);
    assert.equal((await save(journal.free, markets.free, 1, mutation, true)).rows[0].revision, 2);
    assert.ok((await readJournal(journal.free))[0].deleted_at);
    await assert.rejects(save(journal.free, markets.free, 1, uuid()), { code: '40001' });
    await assert.rejects(pg.query('UPDATE market_journals SET body = $1', ['no direct writes']), { code: '42501' });
  });
  await check('098 rollback restores exact original policy and keeps journal rows', async () => {
    await pg.exec('RESET ROLE');
    const data = await rows('SELECT * FROM market_journals ORDER BY id');
    await pg.exec(file(`supabase/rollbacks/${filename}`));
    assert.deepEqual(await catalog(), before);
    assert.deepEqual(await rows('SELECT * FROM market_journals ORDER BY id'), data);
    await asUser(owners.free);
    assert.equal((await readJournal(journal.free)).length, 0);
    await asUser(owners.team);
    assert.equal((await readJournal(journal.team)).length, 1);
    await pg.exec('RESET ROLE');
    await pg.exec(file(`supabase/migrations/${filename}`));
    await asUser(owners.free);
    assert.ok((await readJournal(journal.free))[0].deleted_at);
  });
  console.log(`${passed} isolated PostgreSQL checks passed`);
} finally {
  await pg.close();
}
