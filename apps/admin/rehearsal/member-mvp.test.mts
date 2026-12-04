import assert from 'node:assert/strict';
import test from 'node:test';
import { startMemberRehearsal } from './member-mvp.mts';
import { resolveServerAccountCapabilities } from '../../../lib/subscription/account-capability-server';

test('loopback browser forms operate on isolated PostgreSQL and reject unauthorized requests', { timeout: 60000 }, async () => {
  const app = await startMemberRehearsal(3103);
  const accountA = '00000000-0000-4000-8000-000000000101';
  const accountB = '00000000-0000-4000-8000-000000000102';
  const expiredAccount = '00000000-0000-4000-8000-000000000103';
  const productStatus = async (ownerId: string) => {
    const { rows: [row] } = await app.pool.query('SELECT * FROM mvp_rehearsal.read_target($1,$2)', ['local-fixture', ownerId]);
    assert.ok(row);
    const account = row.plan_code === null ? null : {
      ownerId: row.owner_id, planCode: row.plan_code, planSource: row.plan_source,
      billingStatus: row.billing_status, entitlementStatus: row.entitlement_status,
      entitlementEndsAt: row.entitlement_ends_at?.toISOString() ?? null, updatedAt: row.updated_at.toISOString(),
    };
    const result = await resolveServerAccountCapabilities({ ownerId, actorId: ownerId,
      nowMs: Date.now(), repository: { readForActor: async () => ({ access: 'allowed', account }) } });
    assert.equal(result.outcome, 'available');
    return result.response.status;
  };
  try {
    const visitor = await fetch(app.origin);
    assert.match(await visitor.text(), /進入本機後台/);
    const send = (data: Record<string, string>, cookie = '', origin = app.origin) => fetch(app.origin, {
      method: 'POST', body: new URLSearchParams(data),
      redirect: 'manual', headers: { origin, cookie, 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    assert.equal((await send({ action: 'login' }, '', 'http://localhost:3103')).status, 403);
    assert.equal((await send({ action: 'search', csrf: 'invalid', account: accountA })).status, 403);
    const login = await send({ action: 'login' });
    assert.equal(login.status, 303);
    const cookie = login.headers.get('set-cookie')?.split(';')[0] ?? '';
    assert.match(cookie, /^stallight_rehearsal=/);
    const loaded = await fetch(app.origin, { headers: { cookie } });
    const csrf = (await loaded.text()).match(/name="csrf" value="([a-f0-9-]+)"/)?.[1];
    assert.ok(csrf);
    const post = (action: string, fields: Record<string, string> = {}) => send({ action, csrf, ...fields }, cookie);
    const expect = async (response: Response, status: number, match: RegExp) => {
      const body = await response.text();
      assert.equal(response.status, status, body.match(/role="status"[^>]*>([^<]*)/)?.[1]);
      assert.match(body, match);
      return body;
    };
    const preview = async (intent: string) => {
      const body = await expect(await post('preview', { intent, days: '3', reason: 'support_resolution' }), 200, /確認權益變更/);
      const ref = body.match(/name="preview" value="([a-f0-9-]+)"/)?.[1];
      assert.ok(ref);
      return ref;
    };
    await expect(await post('search', { account: accountA }), 200, /id="effective-plan">Free/);
    assert.equal(await productStatus(accountA), 'default_free');
    assert.equal(await productStatus(expiredAccount), 'admin_inactive');
    await expect(await post('preview', { intent: 'pro', days: '31', reason: 'support_resolution' }), 400, /授予期限須為 1 至 30 天/);
    const grant = await preview('pro');
    const [first, second] = await Promise.all([post('confirm', { preview: grant }), post('confirm', { preview: grant })]);
    const granted = await expect(first, 200, /id="effective-plan">Pro/);
    const replay = await expect(second, 200, /id="effective-plan">Pro/);
    assert.equal(await productStatus(accountA), 'admin_enabled');
    const { rows: [stored] } = await app.pool.query('SELECT * FROM mvp_rehearsal.read_target($1,$2)', ['local-fixture', accountA]);
    const remaining = stored.entitlement_ends_at.getTime() - Date.now();
    assert.ok(remaining <= 3 * 86400000 && remaining > 3 * 86400000 - 30_000);
    assert.equal(replay.match(/本次回條 ([a-f0-9-]+)/)?.[1], granted.match(/本次回條 ([a-f0-9-]+)/)?.[1]);
    await expect(await post('confirm', { preview: await preview('revoke') }), 200, /id="effective-plan">Free/);
    assert.equal(await productStatus(accountA), 'admin_inactive');
    const events = await app.pool.query('SELECT * FROM mvp_rehearsal.recent_events($1,$2)', ['local-fixture', accountA]);
    assert.deepEqual(events.rows.map(row => [row.action, row.before_plan, row.after_plan]), [
      ['revoke', 'pro', 'free'], ['grant', 'free', 'pro'],
    ]);
    await expect(await post('search', { account: accountB }), 200, /id="effective-plan">Team/);
    await expect(await post('preview', { intent: 'revoke', days: '3', reason: 'support_resolution' }), 409, /仍有有效員工/);
    await assert.rejects(app.pool.query('SELECT * FROM public.subscription_accounts'), { code: '42501' });
    await assert.rejects(app.pool.query('DELETE FROM mvp_rehearsal.events'), { code: '42501' });
    await assert.rejects(app.pool.query('SET ROLE mvp_executor'), { code: '42501' });
    assert.equal((await post('logout')).status, 303);
    await expect(await fetch(app.origin, { headers: { cookie } }), 200, /進入本機後台/);
  } finally {
    await app.close();
  }
});
