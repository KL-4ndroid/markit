import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { createServer as createHttpsServer, type ServerOptions } from 'node:https';
import { pathToFileURL } from 'node:url';
import { evaluateReadPolicy } from '../contracts/read-policy.mjs';
import type { createPermissionMvpStorage } from '../contracts/permission-mvp-storage.mjs';
import { hasRecentAdminWriteMfa } from '../contracts/admin-session-policy.mjs';
import { readAdminAuthForm, renderAdminAuthForm } from './member-auth-form.mts';
import { readMemberAccess } from '../contracts/member-access-read';
import { previewMemberEntitlement, type EntitlementIntent } from '../contracts/member-entitlement-intent';
import { openRehearsalDb } from './member-mvp-db.mts';

const accounts = ['00000000-0000-4000-8000-000000000101', '00000000-0000-4000-8000-000000000102'];
const actor = 'local-fixture';
const accountPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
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
type LiveActor = {
  platformMemberManagement?: boolean;
  snapshot: Parameters<typeof evaluateReadPolicy>[0];
  identity: Parameters<typeof hasRecentAdminWriteMfa>[0];
};
type AuthRehearsal = {
  tls: ServerOptions;
  authenticate(handle: string): Promise<LiveActor | null>;
  auth(request: Request): Promise<Response>;
  candidate?: ReturnType<typeof createPermissionMvpStorage>;
};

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

export async function startMemberRehearsal(port = 3102, integrated?: AuthRehearsal) {
  const candidate = integrated?.candidate;
  const db = candidate ? null : await openRehearsalDb();
  const host = `127.0.0.1:${port}`;
  const origin = `${integrated ? 'https' : 'http'}://${host}`;
  const entry = integrated ? '/admin' : '/';
  const sessions = new Map<string, Session>();
  const login = '<section class="mvp-card"><h2>開始演練</h2><p>使用預設測試管理員與合成帳號。此頁不接受真實憑證。</p>' +
    '<form method="post"><button type="submit" name="action" value="login">進入本機後台</button></form></section>';
  const send = (res: ServerResponse, status: number, body: string) => {
    res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(body);
  };
  const cookie = (session: string, maxAge: number) =>
    `stallight_rehearsal=${session}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}`;
  const lookup = async (owner: string, session: Session) => {
    let row;
    if (candidate) {
      const result = await candidate.read(session.id, owner);
      if (!result || 'limited' in result) throw new Error('Member read unavailable');
      if (!result.found) return null;
      row = {...result,owner_id:owner};
    } else {
      row = (await db!.pool.query('SELECT * FROM mvp_rehearsal.read_target($1,$2)', [actor, owner])).rows[0];
    }
    if (!row) return null;
    const account = row.plan_code === null ? null : {
      ownerId: row.owner_id, planCode: row.plan_code, planSource: row.plan_source, billingStatus: row.billing_status,
      entitlementStatus: row.entitlement_status, entitlementEndsAt: row.entitlement_ends_at?.toISOString() ?? null,
      updatedAt: row.updated_at.toISOString(),
    };
    return { row, account };
  };
  const memberSnapshot = (current: LiveActor, account: string) => current.platformMemberManagement
    ? {...current.snapshot, grants:[{capability:'member.read_minimal',scope:{kind:'account',id:account}}]}
    : current.snapshot;

  async function view(session: Session, status = '', draft?: { ref: string; data: Draft }, receipt?: string) {
    const form = (action: string, children: string) =>
      `<form method="post">${hidden('csrf', session.csrf)}${hidden('action', action)}${children}</form>`;
    const accountControl = integrated
      ? `<label for="account">會員帳號 UUID</label>
      <input id="account" name="account" maxlength="36" autocomplete="off" value="${html(session.query)}" required>`
      : `<label for="account">測試帳號</label><select id="account" name="account">${accounts.map((id, i) =>
        `<option value="${id}"${session.query === id ? ' selected' : ''}>${i === 0 ? '範例帳號 A' : '範例帳號 B（Team 與有效員工）'}</option>`).join('')}</select>`;
    const search = form('search', accountControl + '<button type="submit">搜尋</button>');
    let details = '';
    const accountId = session.query;
    if (accountId) {
      let target: Awaited<ReturnType<typeof lookup>> = null;
      const now = Date.now();
      const diagnostic = await readMemberAccess({ accountId }, {
        now: Date.now,
        currentIdentity: async () => integrated
          ? await integrated.authenticate(session.id).then(current => current &&
              ({sessionRef: current.snapshot.sessionBinding, snapshot: memberSnapshot(current, accountId)}))
          : sessions.get(session.id) === session && Date.now() < session.expires ? {
          sessionRef: session.id,
          snapshot: {
            identityKind: 'platform_admin', audience: 'stallight-admin', principalState: 'active', sessionState: 'active',
            assurance: 'aal2', principalId: actor, sessionPrincipalId: actor, issuedAtMs: session.start,
            lastSeenAtMs: now, checkedAtMs: now, expiresAtMs: session.expires, roles: ['ops'],
            grants: accounts.map(id => ({ capability: 'member.read_minimal', scope: { kind: 'account', id } })),
          },
        } : null,
        consumeQuota: async () => 'allowed', // The loopback request cap is enforced before rendering.
        lookup: async id => {
          if (id !== accountId) return null;
          target = await lookup(id, session);
          return target ? {accountId:id, ownerId:id, relationship:'owner'} : null;
        },
        readAccount: async () => target?.account ?? null,
        appendAudit: async event => {
          if (integrated && db) {
            await db.pool.query('SELECT mvp_rehearsal.record_lookup($1,$2,$3)', [actor, event.accountId, event.outcome]);
          }
        },
      });
      if (diagnostic.outcome === 'found') {
        const { member } = diagnostic;
        const rows = candidate ? await candidate.audit(session.id, accountId)
          : (await db!.pool.query('SELECT * FROM mvp_rehearsal.recent_events($1,$2)', [actor, accountId])).rows;
        if (!Array.isArray(rows)) return page('', '無法讀取操作稽核。');
        const writable = !candidate || (member.assignedPlan !== 'team' && member.effectivePlan !== 'team');
        const buttons = writable ? form('preview', `<label for="intent">權益操作</label><select id="intent" name="intent">
          <option value="pro">授予 Pro</option>${candidate ? '' : '<option value="team">授予 Team</option>'}
          <option value="revoke">撤銷管理員授予的權益</option></select>
          <label for="days">授予期限（日）</label><input id="days" name="days" type="number" min="1" max="30" step="1" value="7" required>
          <label for="reason">原因</label><select id="reason" name="reason"><option value="support_resolution">客服處理</option>
          <option value="approved_exception">核准例外</option></select><button type="submit">預覽變更</button>`) : '<p>Team 權益僅供查詢。</p>';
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

  const options = { requestTimeout: 15_000, headersTimeout: 4000 };
  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    try {
      if (req.headers.host !== host) return send(res, 403, page(''));
      if (req.method === 'GET' && req.url === '/style.css') {
        res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
        return res.end(baseCss + localCss);
      }
      if (req.url !== entry) return send(res, 404, page(''));
      const rawCookie = req.headers.cookie ?? '';
      if (rawCookie.length > 8192) return send(res, 403, page(''));
      const candidateHandles = rawCookie.split(';').map(value => value.trim())
        .filter(value => value.startsWith('__Host-stallight-admin-session='));
      const presentedHandle = candidateHandles.length === 1
        ? candidateHandles[0].slice('__Host-stallight-admin-session='.length) : '';
      const id = integrated ? (/^[A-Za-z0-9_-]{43}$/.test(presentedHandle) ? presentedHandle : undefined)
        : rawCookie.match(/(?:^|; )stallight_rehearsal=([a-f0-9-]{36})(?:;|$)/)?.[1];
      const now = Date.now();
      for (const [key, value] of sessions) if (value.expires <= now) sessions.delete(key);
      const active = integrated && id ? await integrated.authenticate(id) : null;
      if (integrated && id && active && !sessions.has(id) && sessions.size < 10) {
        sessions.set(id, { id, csrf: randomUUID(), start: active.snapshot.issuedAtMs,
          expires: active.snapshot.expiresAtMs, hits: 0, query: '', drafts: new Map() });
      }
      const session = id && (!integrated || active) ? sessions.get(id) : undefined;
      const signIn = integrated ? renderAdminAuthForm('password') +
        (candidateHandles.length ? '<form method="post"><button name="action" value="discard">清除舊工作階段</button></form>' : '')
        : login;
      if (req.method === 'GET') return send(res, 200, session ? await view(session) : page(signIn));
      if (req.method !== 'POST' || req.headers.origin !== origin ||
          (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin')) {
        return send(res, 403, page('', '請從本機頁面操作。'));
      }
      const form = await readForm(req);
      const action = form?.get('action');
      if (integrated && form) {
        const input = readAdminAuthForm(form);
        if (input) {
          const reply = await integrated.auth(new Request(origin + '/api/admin/v1/auth', {
            method: 'POST', headers: {origin, cookie: rawCookie, 'content-type': 'application/json',
              'x-stallight-admin-request': '1'}, body: JSON.stringify(input),
          }));
          res.setHeader('Set-Cookie', reply.headers.getSetCookie());
          const result = await reply.json();
          if (result.status === 'signed_in' || result.status === 'signed_out') {
            if (result.status === 'signed_out' && id) sessions.delete(id);
            res.writeHead(303, { Location: entry });
            return res.end();
          }
          const next = reply.ok ? result.status : 'password';
          return send(res, reply.status, page(renderAdminAuthForm(next, result.enrollmentSecret),
            reply.ok ? '' : '無法完成驗證，請重新登入。'));
        }
      }
      if (!integrated && action === 'login' && form?.size === 1 && !session) {
        if (sessions.size >= 10) return send(res, 429, page(login, '演練登入數已達上限。'));
        const next = { id: randomUUID(), csrf: randomUUID(), start: now, expires: now + 30 * 60000, hits: 0, query: '', drafts: new Map() };
        sessions.set(next.id, next);
        res.setHeader('Set-Cookie', cookie(next.id, 1800));
        res.writeHead(303, { Location: '/' });
        return res.end();
      }
      if (!session || !form || form.get('csrf') !== session.csrf) return send(res, 403, page(signIn, '請重新開始演練。'));
      if (action === 'logout' && form.size === 2) {
        if (integrated) {
          const reply = await integrated.auth(new Request(origin + '/api/admin/v1/auth', {
            method: 'POST', headers: {origin, cookie: rawCookie, 'content-type': 'application/json',
              'x-stallight-admin-request': '1'}, body: JSON.stringify({action:'logout'}),
          }));
          if (!reply.ok) return send(res, reply.status, page('', '無法完成登出。'));
          res.setHeader('Set-Cookie', reply.headers.getSetCookie());
        } else {
          res.setHeader('Set-Cookie', cookie('', 0));
        }
        sessions.delete(session.id);
        res.writeHead(303, { Location: entry });
        return res.end();
      }
      const canRead = (current: LiveActor | null, account: string) => !!current &&
        evaluateReadPolicy(memberSnapshot(current, account), {capability:'member.read_minimal', scope:{kind:'account', id:account}}, Date.now()).allowed;
      if (++session.hits > 100) return send(res, 429, page('', '已達本次演練的操作上限。'));
      if (action === 'search' && form.size === 3) {
        const target = form.get('account') ?? '';
        if (!accountPattern.test(target) || (!integrated && !accounts.includes(target))) {
          return send(res, 400, page('', '請輸入有效的會員帳號 UUID。'));
        }
        if (integrated && !canRead(active, target)) return send(res, 403, page('', '無法查詢此帳號。'));
        session.query = target;
        session.drafts.clear();
        return send(res, 200, await view(session, '已更新權益資料。'));
      }
      if (action === 'preview' && form.size === 5 && session.query) {
        const selection = form.get('intent');
        const reason = form.get('reason');
        if ((selection !== 'team' && selection !== 'pro' && selection !== 'revoke') ||
            (reason !== 'support_resolution' && reason !== 'approved_exception')) return send(res, 400, page('', '操作內容不正確。'));
        const owner = session.query;
        if (integrated && !canRead(active, owner)) return send(res, 403, page('', '無法查詢此帳號。'));
        const days = form.get('days') ?? '';
        if (selection !== 'revoke' && !/^(?:[1-9]|[12][0-9]|30)$/.test(days)) return send(res, 400, page('', '授予期限須為 1 至 30 天。'));
        const intent: EntitlementIntent = selection === 'revoke' ? { action: 'revoke' } :
          { action: 'grant', plan: selection, expiresAtMs: now + Number(days) * 86400000 };
        if (candidate) {
          if (selection === 'team') return send(res, 409, await view(session, 'Team 權益目前僅供查詢。'));
          const saved = await candidate.preview(session.id, {owner, action:intent.action,
            expiresAt:intent.action === 'grant' ? new Date(intent.expiresAtMs) : null, reason});
          if (!saved || 'limited' in saved) return send(res, saved ? 429 : 409, await view(session, '目前無法預覽變更。'));
          const data = {owner, intent, reason, version:'', validUntil:saved.valid_until.getTime(), key:''};
          return send(res, 200, await view(session, '', {ref:saved.preview_id,data}));
        }
        const target = await lookup(owner, session);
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
        if (candidate) {
          const receipt = await candidate.confirm(session.id, ref);
          if (typeof receipt !== 'string') return send(res, receipt ? 429 : 409, await view(session, '目前無法確認變更。'));
          return send(res, 200, await view(session, '權益與稽核已儲存，並重新讀取有效方案。', undefined, receipt));
        }
        const draft = session.drafts.get(ref);
        if (!draft || draft.owner !== session.query || draft.validUntil <= now) {
          return send(res, 409, await view(session, '預覽已失效，請重新預覽。'));
        }
        if (integrated) {
          const current = await integrated.authenticate(session.id);
          if (!current || !canRead(current, draft.owner) || !hasRecentAdminWriteMfa(current.identity, Date.now())) {
            return send(res, 403, page('', '目前無法授權變更，請重新登入並完成雙重驗證。'));
          }
        }
        const { intent } = draft;
        const { rows: [result] } = await db!.pool.query(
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
  };
  const server = integrated ? createHttpsServer({...options, ...integrated.tls}, handle) : createServer(options, handle);
  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
  } catch (error) {
    await db?.close();
    throw error;
  }
  return {
    origin,
    pool: db?.pool,
    close: async () => {
      await new Promise<void>(resolve => server.close(() => resolve()));
      await db?.close();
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
