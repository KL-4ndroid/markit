import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { readMemberAccess } from '../contracts/member-access-read';
import { previewMemberEntitlement, type EntitlementIntent } from '../contracts/member-entitlement-intent';
import { openRehearsalDb } from './member-mvp-db.mts';

const accounts = ['00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000102'];
const actor = 'local-fixture';
const maxGrantMs = 30 * 86400000;
const baseCss = readFileSync(new URL('../app/admin.css', import.meta.url), 'utf8');
const localCss = readFileSync(new URL('./member-mvp.css', import.meta.url), 'utf8');
const html = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
const hidden = (name: string, value: unknown) => `<input type="hidden" name="${name}" value="${html(value)}">`;
const formatTime = (input: unknown) => new Intl.DateTimeFormat('zh-TW', {
  dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Taipei',
}).format(new Date(String(input)));
const planName = (plan: unknown) => ({ free: 'Free', pro: 'Pro', team: 'Team' })[String(plan)] ?? '未知';
const reasonName = (reason: string) => reason === 'support_resolution' ? '客服處理' : '核准例外';
type Draft = { owner: string; version: string; intent: EntitlementIntent; reason: string; validUntil: number; key: string };
type Session = { id: string; csrf: string; start: number; expires: number; query: string; hits: number; drafts: Map<string, Draft> };

function page(body: string, message = '') {
  return `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>會員與權益｜拾光日子後台</title><link rel="stylesheet" href="/style.css">
  <a class="skip-link" href="#main">跳至主要內容</a>
  <header class="mvp-header"><span class="brand-mark" aria-hidden="true">拾</span><strong>拾光日子 · 後台</strong><span class="pill">本機合成演練</span></header>
  <main id="main" class="mvp-main" tabindex="-1"><h1>會員與權益</h1>${message ? `<p class="mvp-status" role="status" tabindex="-1" autofocus>${html(message)}</p>` : ''}${body}</main></html>`;
}

async function readForm(req: IncomingMessage) {
  if (req.headers['content-type'] !== 'application/x-www-form-urlencoded') return null;
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > 4096) return null;
    chunks.push(chunk);
  }
  const data = new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
  if (new Set(data.keys()).size !== data.size) return null;
  return data;
}

export async function startMemberRehearsal(port = 3102) {
  const db = await openRehearsalDb();
  const host = `127.0.0.1:${port}`;
  const origin = `http://${host}`;
  const sessions = new Map<string, Session>();
  const login = '<section class="mvp-card"><h2>開始演練</h2><p>使用預設測試管理員與合成帳號。此頁不接受真實憑證。</p>' +
    '<form method="post"><button type="submit" name="action" value="login">進入本機後台</button></form></section>';
  const send = (res: ServerResponse, status: number, body: string) => {
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(body);
  };
  const cookie = (session: string, maxAge: number) =>
    `stallight_rehearsal=${session}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;
  const lookup = async (owner: string) => {
    const { rows } = await db.pool.query('SELECT * FROM mvp_rehearsal.read_target($1,$2)', [actor, owner]);
    const row = rows[0];
    if (!row) return null;
    const account = row.plan_code === null ? null : {
      ownerId: row.owner_id, planCode: row.plan_code, planSource: row.plan_source, billingStatus: row.billing_status,
      entitlementStatus: row.entitlement_status, entitlementEndsAt: row.entitlement_ends_at?.toISOString() ?? null,
      updatedAt: row.updated_at.toISOString(),
    };
    return { row, account };
  };
  async function view(session: Session, status = '', draft?: { ref: string; data: Draft }, receipt?: string) {
    const form = (action: string, children: string) =>
      `<form method="post">${hidden('csrf', session.csrf)}${hidden('action', action)}${children}</form>`;
    const search = form('search', `<label for="account">測試帳號</label>
      <select id="account" name="account">${accounts.map((id, i) =>
        `<option value="${id}"${session.query === id ? ' selected' : ''}>${i === 0 ? '範例帳號 A' : '範例帳號 B（Team 與有效員工）'}</option>`).join('')}</select>
      <button type="submit">搜尋</button>`);
    let details = '';
    if (session.query) {
      const target = await lookup(session.query);
      const now = Date.now();
      const diagnostic = await readMemberAccess({ accountId: session.query }, {
        now: Date.now,
        currentIdentity: async () => sessions.get(session.id) === session && Date.now() < session.expires ? {
          sessionRef: session.id,
          snapshot: {
            identityKind: 'platform_admin', audience: 'stallight-admin', principalState: 'active', sessionState: 'active',
            assurance: 'aal2', principalId: actor, sessionPrincipalId: actor, issuedAtMs: session.start,
            lastSeenAtMs: now, checkedAtMs: now, expiresAtMs: session.expires, roles: ['ops'],
            grants: accounts.map(id => ({ capability: 'member.read_minimal', scope: { kind: 'account', id } })),
          },
        } : null,
        consumeQuota: async () => 'allowed', // The loopback request cap is enforced before rendering.
        lookup: async id => id === session.query && target ? { accountId: id, ownerId: id, relationship: 'owner' } : null,
        readAccount: async () => target?.account ?? null,
        appendAudit: async () => {}, // The persistent audit in this rehearsal covers mutations.
      });
      if (diagnostic.outcome === 'found') {
        const { member } = diagnostic;
        const { rows } = await db.pool.query('SELECT * FROM mvp_rehearsal.recent_events($1,$2)', [actor, session.query]);
        const buttons = form('preview', `<label for="intent">權益操作</label><select id="intent" name="intent">
          <option value="pro">授予 Pro</option><option value="team">授予 Team</option>
          <option value="revoke">撤銷管理員授予的權益</option></select>
          <label for="days">授予期限（日）</label><input id="days" name="days" type="number" min="1" max="30" step="1" value="7" required>
          <label for="reason">原因</label><select id="reason" name="reason"><option value="support_resolution">客服處理</option>
          <option value="approved_exception">核准例外</option></select><button type="submit">預覽變更</button>`);
        const confirmation = draft ? `<section class="mvp-card"><h2>確認權益變更</h2><p>
          目前 ${planName(member.effectivePlan)} → ${draft.data.intent.action === 'revoke' ? 'Free' : planName(draft.data.intent.plan)}
          · ${reasonName(draft.data.reason)}</p>${draft.data.intent.action === 'grant' ? `<p>到期時間 ${formatTime(new Date(draft.data.intent.expiresAtMs).toISOString())}</p>` : ''}
          <p>適用於 ${html(member.label)}，預覽五分鐘內有效。</p>${
          form('confirm', hidden('preview', draft.ref) + '<button type="submit">確認變更</button>')}</section>` : '';
        details = `<section class="mvp-card"><h2>${html(member.label)}</h2>
          <dl class="mvp-values"><div><dt>設定方案</dt><dd>${member.assignedPlan === null ? '未設定' : planName(member.assignedPlan)}</dd></div>
          <div><dt>有效方案</dt><dd id="effective-plan">${planName(member.effectivePlan)}</dd></div>
          <div><dt>來源</dt><dd>${html(member.source)}</dd></div>
          <div><dt>有效期限</dt><dd>${member.expiresAt ? formatTime(member.expiresAt) : '無'}</dd></div></dl>
          ${buttons}</section>${confirmation}<section class="mvp-card"><h2>操作稽核</h2>${
          receipt ? `<p>本次回條 ${html(receipt)}</p>` : ''}${rows.length ? `<ol>${rows.map(event =>
            `<li><strong>${event.action === 'grant' ? '授予' : '撤銷'}</strong> · ${planName(event.before_plan)} → ${planName(event.after_plan)}
            · ${reasonName(event.reason)} · ${formatTime(event.occurred_at)}</li>`).join('')}</ol>` : '<p>尚無操作紀錄。</p>'}</section>`;
      } else {
        details = '<p>沒有可顯示的權益資料。</p>';
      }
    }
    return page(`<div class="mvp-actions">${form('logout', '<button type="submit" class="mvp-secondary">登出</button>')}</div>
      <section class="mvp-card"><h2>搜尋會員</h2>${search}</section>${details}`, status);
  }

  const server = createServer({ requestTimeout: 8000, headersTimeout: 4000 }, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    try {
      if (req.headers.host !== host) return send(res, 403, page(''));
      if (req.method === 'GET' && req.url === '/style.css') {
        res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
        return res.end(baseCss + localCss);
      }
      if (req.url !== '/') return send(res, 404, page(''));
      const id = (req.headers.cookie ?? '').match(/(?:^|; )stallight_rehearsal=([a-f0-9-]{36})(?:;|$)/)?.[1];
      const now = Date.now();
      for (const [key, value] of sessions) if (value.expires <= now) sessions.delete(key);
      const session = id ? sessions.get(id) : undefined;
      if (req.method === 'GET') return send(res, 200, session ? await view(session) : page(login));
      if (req.method !== 'POST' || req.headers.origin !== origin) return send(res, 403, page('', '請從本機頁面操作。'));
      const form = await readForm(req);
      const action = form?.get('action');
      if (action === 'login' && form?.size === 1 && !session) {
        if (sessions.size >= 10) return send(res, 429, page(login, '演練登入數已達上限。'));
        const next = { id: randomUUID(), csrf: randomUUID(), start: now, expires: now + 30 * 60000, hits: 0, query: '', drafts: new Map() };
        sessions.set(next.id, next);
        res.setHeader('Set-Cookie', cookie(next.id, 1800));
        res.writeHead(303, { Location: '/' });
        return res.end();
      }
      if (!session || !form || form.get('csrf') !== session.csrf) return send(res, 403, page(login, '請重新開始演練。'));
      if (action === 'logout' && form.size === 2) {
        sessions.delete(session.id);
        res.setHeader('Set-Cookie', cookie('', 0));
        res.writeHead(303, { Location: '/' });
        return res.end();
      }
      if (++session.hits > 100) return send(res, 429, page('', '已達本次演練的操作上限。'));
      if (action === 'search' && form.size === 3 && accounts.includes(form.get('account') ?? '')) {
        session.query = form.get('account')!;
        session.drafts.clear();
        return send(res, 200, await view(session, '已更新權益資料。'));
      }
      if (action === 'preview' && form.size === 5 && session.query) {
        const selection = form.get('intent');
        const reason = form.get('reason');
        if ((selection !== 'team' && selection !== 'pro' && selection !== 'revoke') ||
            (reason !== 'support_resolution' && reason !== 'approved_exception')) return send(res, 400, page('', '操作內容不正確。'));
        const owner = session.query;
        const target = await lookup(owner);
        const days = form.get('days') ?? '';
        if (selection !== 'revoke' && !/^(?:[1-9]|[12][0-9]|30)$/.test(days)) return send(res, 400, page('', '授予期限須為 1 至 30 天。'));
        const intent: EntitlementIntent = selection === 'revoke' ? { action: 'revoke' } :
          { action: 'grant', plan: selection, expiresAtMs: now + Number(days) * 86400000 };
        if (!target) return send(res, 409, await view(session, '無法確認帳號。'));
        const planned = await previewMemberEntitlement({
          ownerId: owner, account: target.account, ownership: 'confirmed',
          deletion: target.row.deletion_clear ? 'clear' : 'pending', staff: target.row.active_staff ? 'active' : 'none',
        }, intent, now, maxGrantMs);
        if (planned.outcome !== 'proposed') return send(res, 409, await view(session, planned.outcome === 'staff_dependency' ?
          '此 Team 帳號仍有有效員工，已拒絕降級或撤銷。' : '目前狀態無法執行這項變更。'));
        const ref = randomUUID();
        const data = { owner, version: target.row.version, intent, reason, validUntil: now + 300000, key: randomUUID() };
        session.drafts.clear();
        session.drafts.set(ref, data);
        return send(res, 200, await view(session, '', { ref, data }));
      }
      if (action === 'confirm' && form.size === 3) {
        const ref = form.get('preview') ?? '';
        const draft = session.drafts.get(ref);
        if (!draft || draft.owner !== session.query || draft.validUntil <= now) {
          return send(res, 409, await view(session, '預覽已失效，請重新預覽。'));
        }
        const { intent } = draft;
        const { rows: [result] } = await db.pool.query(
          'SELECT * FROM mvp_rehearsal.apply_change($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
          [actor, draft.owner, intent.action, intent.action === 'grant' ? intent.plan : null,
            intent.action === 'grant' ? new Date(intent.expiresAtMs) : null, draft.version, new Date(draft.validUntil), draft.reason, ref, draft.key],
        );
        if (result.outcome !== 'committed') return send(res, 409, await view(session, '狀態已變更，請重新預覽。'));
        return send(res, 200, await view(session, '權益與稽核已儲存，並重新讀取有效方案。', undefined, result.receipt_ref));
      }
      return send(res, 400, page('', '操作內容不正確。'));
    } catch {
      return send(res, 503, page('', '目前無法確認操作結果。請回到管理頁重新查詢。'));
    }
  });
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
  } catch (error) {
    await db.close();
    throw error;
  }
  return {
    origin,
    pool: db.pool,
    close: async () => {
      await new Promise<void>(resolve => server.close(() => resolve()));
      await db.close();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rehearsal = await startMemberRehearsal();
  console.log(rehearsal.origin);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, async () => {
    await rehearsal.close();
    process.exit(0);
  });
}
