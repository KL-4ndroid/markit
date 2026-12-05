const style = `
:root{color-scheme:light;font-family:system-ui,sans-serif;background:#f6f5f0;color:#262922}
body{margin:0}main{max-width:68rem;margin:auto;padding:clamp(1rem,5vw,3rem)}
h1{font-size:clamp(1.7rem,4vw,2.4rem);margin:0 0 1.5rem}
h2{font-size:1.25rem}section,form{background:#fff;padding:1rem;border:1px solid #d9ddd2;border-radius:.6rem}
section,form{margin-block:1rem}form{display:grid;gap:.55rem}button,input,select{font:inherit;padding:.55rem}
button{justify-self:start;background:#284e40;color:white;border:0;border-radius:.35rem;cursor:pointer}
:focus-visible{outline:3px solid #5268a5;outline-offset:3px}code{overflow-wrap:anywhere}.directory{overflow-x:auto}.directory table{border-collapse:collapse;width:100%;font-size:.9rem}.directory th,.directory td{text-align:left;padding:.65rem;border-bottom:1px solid #d9ddd2;overflow-wrap:anywhere}.directory td form,.pager form{background:none;border:0;padding:0;margin:0}.pager{display:flex;gap:.8rem;align-items:center;flex-wrap:wrap}.directory td:last-child{white-space:nowrap}@media(max-width:650px){.directory table,.directory tbody,.directory tr,.directory td{display:block}.directory thead{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}.directory tr{padding:.65rem 0;border-bottom:1px solid #d9ddd2}.directory td{border:0;padding:.3rem 0}.directory td:before{content:attr(data-label);display:block;color:#62685e;font-size:.75rem}.directory td:last-child:before{content:none}}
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
  return `<section><h2>會員訂閱設定</h2><p>會員 UUID：<code>${escape(owner)}</code></p>
<dl><dt>目前有效權益</dt><dd id="effective-plan">${plan(effective)}</dd><dt>已記錄方案</dt><dd>${plan(assigned)}</dd>
<dt>來源</dt><dd>${escape(source)}</dd>${expires ? `<dt>到期時間</dt><dd>${escape(expires)}</dd>` : source==='admin' && effective!=='free' ? '<dt>到期時間</dt><dd>永久授權</dd>' : ''}</dl>
${receipt ? `<p>本次回條 <code>${escape(receipt)}</code></p>` : ''}${controls}${confirmation}
<h2>操作稽核</h2><ul>${events.map(event => `<li>${transition(event.before_plan,event.after_plan)} · ${escape(reasons[event.reason] ?? event.reason)} · <time>${escape(event.occurred_at.toISOString())}</time> · <code>${escape(event.receipt)}</code></li>`).join('')}</ul></section>`;
}

export function memberDirectory(members:{id:string,display_name:string|null,email:string|null}[],total:number,query:string,pageIndex:number,directoryCsrf:string,searchCsrf:string) {
  const pageForm=(index:number,label:string,searchQuery=query)=>`<form method="post">${hidden('action','directory')}${hidden('csrf',directoryCsrf)}${hidden('query',searchQuery)}${hidden('page',String(index))}<button>${label}</button></form>`;
  const rows=members.map(m=>`<tr><td data-label="會員名稱">${escape(m.display_name?.trim()||'未設定名稱')}</td><td data-label="Email">${escape(m.email||'未設定 Email')}</td><td data-label="UUID"><code>${escape(m.id)}</code></td><td><form method="post">${hidden('action','search')}${hidden('csrf',searchCsrf)}${hidden('account',m.id)}<button>管理訂閱</button></form></td></tr>`).join('');
  return `<h2>會員列表</h2><form method="post">${hidden('action','directory')}${hidden('csrf',directoryCsrf)}${hidden('page','0')}
<label for="member-query">搜尋名稱、Email 或 UUID</label><input id="member-query" name="query" maxlength="254" value="${escape(query)}" autocomplete="off" placeholder="輸入部分名稱或 Email"><button>搜尋名單</button></form>
<section class="directory"><p>共 ${total} 位會員${query?'符合搜尋條件':''}｜第 ${pageIndex+1} 頁</p>
${rows?`<table><thead><tr><th scope="col">會員名稱</th><th scope="col">Email</th><th scope="col">UUID</th><th scope="col">操作</th></tr></thead><tbody>${rows}</tbody></table>`:'<p>沒有符合條件的會員。</p>'}
<div class="pager">${pageIndex>0?pageForm(pageIndex-1,'上一頁'):''}${(pageIndex+1)*25<total?pageForm(pageIndex+1,'下一頁'):''}${query?pageForm(0,'清除搜尋',''):''}</div></section>`;
}
