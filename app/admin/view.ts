const style = `
:root{color-scheme:light;font-family:system-ui,sans-serif;background:#f6f5f0;color:#262922}
body{margin:0}main{max-width:46rem;margin:auto;padding:clamp(1rem,5vw,3rem)}
h1{font-size:clamp(1.7rem,4vw,2.4rem);margin:0 0 1.5rem}
h2{font-size:1.25rem}section,form{background:#fff;padding:1rem;border:1px solid #d9ddd2;border-radius:.6rem}
section,form{margin-block:1rem}form{display:grid;gap:.55rem}button,input,select{font:inherit;padding:.55rem}
button{justify-self:start;background:#284e40;color:white;border:0;border-radius:.35rem;cursor:pointer}
:focus-visible{outline:3px solid #5268a5;outline-offset:3px}code{overflow-wrap:anywhere}
`;

function escape(value: unknown) {
  return String(value ?? '').replace(/[&<>"']/g, character => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;',
  })[character] ?? '');
}

const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${name}" value="${escape(value)}">`;
const plan = (value: string | null) => ({ free:'Free',pro:'Pro',team:'Team' })[value ?? 'free'] ?? escape(value);
const transition = (before: string, after: string) => `${plan(before)} → ${plan(after)}`;

export const page = { style, render(body: string, message = '') {
  return `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>拾光日子｜管理後台</title><style>${style}</style></head><body><main><h1>拾光日子管理後台</h1>${message ? `<p role="status">${escape(message)}</p>` : ''}${body}</main></body></html>`;
} };

export function search(csrf: string) {
  return `<h2>搜尋會員</h2><form method="post">${hidden('action','search')}${hidden('csrf',csrf)}
<label for="account">會員帳號 UUID</label><input id="account" name="account" maxlength="36" autocomplete="off" required><button>搜尋</button></form>`;
}

export function logout(csrf: string) {
  return `<form method="post">${hidden('action','logout')}${hidden('csrf',csrf)}<button>登出</button></form>`;
}

type Details = {
  owner: string;
  assigned: string | null;
  source: string;
  effective: string;
  expires: string | null;
  events: {before_plan:string,after_plan:string,reason:string,receipt:string,occurred_at:Date}[];
  receipt?: string;
  v11?: boolean;
  preview?: {id:string,before:string,after:string,expires?: Date,v11?:boolean};
  previewCsrf: string;
  confirmCsrf?: string;
};

export function memberDetails({ owner, assigned, source, effective, expires, events, receipt, preview, previewCsrf, confirmCsrf, v11 }: Details) {
  const reasons: Record<string, string> = { support_resolution: '支援處理', approved_exception: '已核准例外' };
  const controls = !['free','admin'].includes(source) ? '<p>付費或其他來源訂閱僅供查閱。</p>' : v11 ? `<form method="post">
${hidden('action','preview_plan')}${hidden('csrf',previewCsrf)}${hidden('account',owner)}
<label for="intent">設定訂閱等級</label><select id="intent" name="intent"><option value="free"${effective==='free'?' selected':''}>Free｜免費版</option><option value="pro"${effective==='pro'?' selected':''}>Pro｜輕量版</option><option value="team"${effective==='team'?' selected':''}>Team｜最高等級</option></select>
<label for="days">授權期限（Free 不適用）</label><select id="days" name="days"><option value="7">7 天</option><option value="14">14 天</option><option value="30" selected>30 天</option><option value="90">90 天</option><option value="180">180 天</option><option value="365">365 天</option><option value="permanent">永久授權</option></select>
<label for="reason">原因</label><select id="reason" name="reason"><option value="support_resolution">支援處理</option><option value="approved_exception">已核准例外</option></select>
<p>Team 降級或到期會停止員工協作權限；員工關係保留，重新升級後須由擁有者恢復。</p>
<button>預覽變更</button></form>` : effective === 'team' ? '<p>Team 權益供查閱。</p>' : `<form method="post">
${hidden('action','preview')}${hidden('csrf',previewCsrf)}${hidden('account',owner)}
<label for="intent">權益操作</label><select id="intent" name="intent"><option value="pro">授予 Pro</option><option value="revoke">撤銷管理員授予的 Pro</option></select>
<label for="days">有效天數</label><input id="days" name="days" type="number" min="1" max="30" value="7">
<label for="reason">原因</label><select id="reason" name="reason"><option value="support_resolution">支援處理</option><option value="approved_exception">已核准例外</option></select>
<button>預覽變更</button></form>`;
  const confirmation = preview && confirmCsrf ? `<form method="post"><h2>確認權益變更</h2>
<p>${transition(preview.before,preview.after)}</p>${preview.expires ? `<p>到期時間 ${escape(preview.expires.toISOString())}</p>` : preview.v11 && preview.after!=='free' ? '<p>永久授權（可撤銷）</p>' : ''}
${preview.v11 && preview.before==='team' && preview.after!=='team' ? '<p>確認後將暫停員工協作權限，保留員工關係。</p>' : ''}
${hidden('action',preview.v11?'confirm_plan':'confirm')}${hidden('csrf',confirmCsrf)}${hidden('account',owner)}${hidden('preview',preview.id)}<button>確認變更</button></form>` : '';
  return `<section><h2>帳號 ••••${escape(owner.slice(-4))}</h2>
<dl><dt>目前有效權益</dt><dd id="effective-plan">${plan(effective)}</dd><dt>已記錄方案</dt><dd>${plan(assigned)}</dd>
<dt>來源</dt><dd>${escape(source)}</dd>${expires ? `<dt>到期時間</dt><dd>${escape(expires)}</dd>` : source==='admin' && effective!=='free' ? '<dt>到期時間</dt><dd>永久授權</dd>' : ''}</dl>
${receipt ? `<p>本次回條 <code>${escape(receipt)}</code></p>` : ''}${controls}${confirmation}
<h2>操作稽核</h2><ul>${events.map(event => `<li>${transition(event.before_plan,event.after_plan)} · ${escape(reasons[event.reason] ?? event.reason)} · <time>${escape(event.occurred_at.toISOString())}</time> · <code>${escape(event.receipt)}</code></li>`).join('')}</ul></section>`;
}
