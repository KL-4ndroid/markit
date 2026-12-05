import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { resolveServerAccountCapabilities, type SubscriptionAccountRecord } from '../../lib/subscription/account-capability-server';
import { readAdminAuthForm, renderAdminAuthForm } from './forms';
import type { AdminRuntime } from './runtime';
import { page, memberDetails, search, logout, memberDirectory } from './view';

const path = '/admin';
const accountId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const sessionCookie = '__Host-stallight-admin-session';
const formBytes = 4096;
const style = "style-src 'sha256-" + createHash('sha256').update(page.style).digest('base64') + "'";
const headers = {
  'Cache-Control':'no-store',
  'Content-Type':'text/html; charset=utf-8',
  'Content-Security-Policy':"default-src 'none'; " + style + "; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'Cross-Origin-Opener-Policy':'same-origin',
  'Referrer-Policy':'same-origin',
  'Strict-Transport-Security':'max-age=31536000',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'X-Content-Type-Options':'nosniff',
  'X-Robots-Tag':'noindex, nofollow',
  'X-Frame-Options':'DENY',
};

const text = (body: string, status=200, cookies: string[] = []) => {
  const response = new Response(body,{status,headers});
  for (const cookie of cookies) response.headers.append('Set-Cookie',cookie);
  return response;
};
const redirect = (cookies: string[]) => {
  const response = new Response(null,{status:303,headers:{...headers,Location:path}});
  for (const cookie of cookies) response.headers.append('Set-Cookie',cookie);
  return response;
};

export function unavailable(head=false) {
  return new Response(head ? null : page.render('<p>管理後台目前尚未開放。</p><a href="/">返回拾光日子</a>'),
    {status:503,headers:{...headers,'Referrer-Policy':'no-referrer','Content-Security-Policy':headers['Content-Security-Policy'].replace("form-action 'self'", "form-action 'none'")}});
}

function csrf(key: Buffer, handle: string, ...context: string[]) {
  return createHmac('sha256',key).update(JSON.stringify(['admin-form-v1',handle,...context])).digest('base64url');
}

function matches(input: string | null, expected: string) {
  return !!input && /^[A-Za-z0-9_-]{43}$/.test(input) && timingSafeEqual(Buffer.from(input),Buffer.from(expected));
}

async function readForm(request: Request) {
  if (!/^application\/x-www-form-urlencoded(?:;\s*charset=UTF-8)?$/i.test(request.headers.get('content-type')??'')) return null;
  const declared=request.headers.get('content-length');
  if (declared!==null && (!/^\d+$/.test(declared)||Number(declared)>formBytes)) return null;
  const reader=request.body?.getReader();
  if (!reader) return null;
  const chunks: Uint8Array[] = [];
  let size=0;
  const expired=Symbol();
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<typeof expired>(resolve => { deadline=setTimeout(()=>resolve(expired),2500); });
  try {
    for (;;) {
      const next=await Promise.race([reader.read(),timeout]);
      if (next===expired) return null;
      if (next.done) break;
      size+=next.value.byteLength;
      if(size>formBytes) return null;
      chunks.push(next.value);
    }
    const params=new URLSearchParams(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)));
    return new Set(params.keys()).size===params.size ? params : null;
  } finally {
    clearTimeout(deadline);
    void reader.cancel().catch(()=>{});
  }
}

async function sendAuth(runtime: AdminRuntime, rawCookie: string, input: NonNullable<ReturnType<typeof readAdminAuthForm>>) {
  const reply=await runtime.storage.auth(new Request(runtime.origin+'/api/admin/v1/auth',{
    method:'POST',headers:{origin:runtime.origin,cookie:rawCookie,'content-type':'application/json','x-stallight-admin-request':'1'},
    body:JSON.stringify(input),
  }));
  const cookies=reply.headers.getSetCookie();
  const result=await reply.json();
  if (result.status==='signed_in' || result.status==='signed_out') return redirect(cookies);
  const message = reply.status===429 ? '操作次數過多，請等待 10 分鐘再重新登入。'
    : !reply.ok ? '無法完成驗證或驗證流程已失效，請重新登入。'
    : result.status==='challenge_required' && input.action==='complete' ? '驗證未通過，請等下一組六位數驗證碼再試。'
    : result.status==='challenge_required' && input.action==='prepare' && input.confirmEnrollment && !result.enrollmentSecret
      ? '已有尚未完成的驗證器設定，請使用先前新增的驗證器。若未保存設定金鑰，需由管理者確認並清理這次未完成的設定。' : '';
  return text(page.render(renderAdminAuthForm(reply.ok ? result.status : 'password',result.enrollmentSecret),
    message),reply.status,cookies);
}

const deny = (status=403) => text(page.render('<a href="/admin">返回管理後台</a>','目前無法授權這項操作。'),status);

function navigation(request: Request) {
  const mode=request.headers.get('sec-fetch-mode'), dest=request.headers.get('sec-fetch-dest');
  return (mode===null && dest===null) || (mode==='navigate' && dest==='document');
}

export async function respond(request: Request, runtime: AdminRuntime) {
  try {
    const url=new URL(request.url);
    if (request.headers.get('host')!==new URL(runtime.origin).host || url.pathname!==path || url.search || !await runtime.available()) {
      return unavailable(request.method==='HEAD');
    }
    if (request.method==='HEAD') return new Response(null,{status:200,headers});
    if (!navigation(request)) return deny();
    const cookie=request.headers.get('cookie')??'';
    if (cookie.length>8192) return deny();
    const handles=cookie.split(';').map(value=>value.trim()).filter(value=>value.startsWith(sessionCookie+'='));
    const handle=handles.length===1 ? handles[0].slice(sessionCookie.length+1) : '';
    const hasHandle=/^[A-Za-z0-9_-]{43}$/.test(handle);
    const login=()=>text(page.render(renderAdminAuthForm('password') +
      (handles.length ? '<form method="post"><button name="action" value="discard">清除舊工作階段</button></form>' : '')));
    const token=(...context:string[])=>csrf(runtime.csrfKey,handle,...context);
    const shell=()=>search(token('search')) + logout(token('logout'));
    const directory=async(query:string,pageIndex:number)=>{
      const result=await runtime.storage.listMembers(handle,query,pageIndex);
      if(result?.limited) return text(page.render(shell(),'查詢次數暫時達到上限，請稍後再試。'),429);
      if(!result) return deny();
      const total=Number(result.total);
      if(!Array.isArray(result.members)||result.members.length>25||!Number.isSafeInteger(total)||total<0) return unavailable();
      return text(page.render(memberDirectory(result.members,total,query,pageIndex,token('directory'),token('search'))+shell()));
    };

    if(request.method==='GET'){
      const auth=hasHandle ? await runtime.storage.authorize(handle) : null;
      if(!auth) return login();
      if(auth.rows.some((row: {capability:string,owner_id:string|null})=>row.capability==='member.manage_platform' && row.owner_id===null)
        && typeof runtime.storage.directoryAvailable==='function' && await runtime.storage.directoryAvailable()) return await directory('',0);
      return text(page.render(shell()));
    }
    if (request.method!=='POST' || request.headers.get('origin')!==runtime.origin ||
       ![null,'same-origin'].includes(request.headers.get('sec-fetch-site'))) return deny();
    const form=await readForm(request);
    if(!form) return deny(400);
    const auth=readAdminAuthForm(form);
    if(auth) return await sendAuth(runtime,cookie,auth);
    if(!hasHandle) return deny();
    const action=form.get('action'), owner=form.get('account')??'';
    if(action==='logout' && form.size===2 && matches(form.get('csrf'),token('logout'))) {
      return await sendAuth(runtime,cookie,{action:'logout'});
    }
    if(action==='directory') {
      if(form.size!==4) return deny(400);
      if(!matches(form.get('csrf'),token('directory'))) return deny();
      const query=form.get('query')??'', index=form.get('page')??'';
      if(query.length>254 || !/^\d{1,6}$/.test(index) || Number(index)>100000) return deny(400);
      if(!await runtime.storage.directoryAvailable()) return deny(409);
      return await directory(query.trim(),Number(index));
    }
    if(!accountId.test(owner)) return deny(400);
    const working = async (message='', preview?: {id:string,before:string,after:string,expires?:Date, v11?:boolean}, receipt?:string) => {
      const result=await runtime.storage.read(handle,owner);
      if (!result || result.limited) return deny(result?.limited ? 429 : 403);
      if (result.found!==true) return text(page.render(shell(),'找不到會員。'),404);
      const account: SubscriptionAccountRecord | null=result.plan_code===null ? null : {
        ownerId:owner,planCode:result.plan_code,planSource:result.plan_source,billingStatus:result.billing_status,
        entitlementStatus:result.entitlement_status,entitlementEndsAt:result.entitlement_ends_at?.toISOString()??null,
        updatedAt:result.updated_at?.toISOString()??null,
      };
      if(account?.planSource==='admin' && account.entitlementStatus==='unknown') return unavailable();
      const resolved=await resolveServerAccountCapabilities({actorId:owner,ownerId:owner,nowMs:Date.now(),
        repository:{readForActor:async()=>({access:'allowed',account})}});
      if(resolved.outcome!=='available') return unavailable();
      const planReady=await runtime.storage.planAvailable();
      const grants=planReady ? await runtime.storage.authorize(handle) : null;
      const v11=Boolean(planReady && grants?.rows.some((row: {capability:string,owner_id:string|null})=>row.capability==='member.manage_platform' && row.owner_id===null));
      const events=planReady ? await runtime.storage.auditPlan(handle,owner) : await runtime.storage.audit(handle,owner);
      if(!Array.isArray(events)) return deny(events?.limited ? 429 : 403);
      const detail=memberDetails({owner,assigned:typeof account?.planCode==='string' ? account.planCode : null,source:typeof account?.planSource==='string' ? account.planSource : 'free',
        effective:resolved.response.status==='admin_inactive' ? 'free' : resolved.response.capabilities.planCode,
        expires:typeof account?.entitlementEndsAt==='string' ? account.entitlementEndsAt : null,events,receipt,
        v11,preview,previewCsrf:token(v11?'preview_plan':'preview',owner),
        confirmCsrf:preview ? token(preview.v11?'confirm_plan':'confirm',owner,preview.id) : undefined});
      return text(page.render('<p><a href="/admin">返回會員列表</a></p>'+detail+shell(),message));
    };
    if(action==='search' && form.size===3 && matches(form.get('csrf'),token('search'))) return await working();
    if(action==='preview' && form.size===6 && matches(form.get('csrf'),token('preview',owner))) {
      const intent=form.get('intent'), reason=form.get('reason'), days=form.get('days')??'';
      if((intent!=='pro' && intent!=='revoke') || (reason!=='support_resolution'&&reason!=='approved_exception') ||
         (intent==='pro' && !/^(?:[1-9]|[12][0-9]|30)$/.test(days))) return deny(400);
      const proposal=await runtime.storage.preview(handle,{owner,action:intent==='pro'?'grant':'revoke',
        expiresAt:intent==='pro'?new Date(Date.now()+Number(days)*86400000):null,reason});
      if(!proposal || proposal.limited) return deny(proposal?.limited?429:409);
      return await working('',{id:proposal.preview_id,before:proposal.before_plan,after:proposal.after_plan,expires:proposal.grant_until});
    }
    if(action==='preview_plan' && form.size===6 && matches(form.get('csrf'),token('preview_plan',owner))) {
      const target=form.get('intent')??'',reason=form.get('reason')??'',days=form.get('days')??'';
      if(!['free','pro','team'].includes(target) || !['support_resolution','approved_exception'].includes(reason) ||
        !['7','14','30','90','180','365','permanent'].includes(days)) return deny(400);
      if(!await runtime.storage.planAvailable()) return deny(409);
      const proposal=await runtime.storage.previewPlan(handle,{owner,target,
        expiresAt:target==='free'||days==='permanent'?null:new Date(Date.now()+Number(days)*86400000),reason});
      if(!proposal || proposal.limited) return deny(proposal?.limited?429:409);
      return await working('',{id:proposal.preview_id,before:proposal.before_plan,after:proposal.after_plan,
        expires:proposal.grant_until,v11:true});
    }
    const ref=form.get('preview')??'';
    if(action==='confirm_plan' && form.size===4 && accountId.test(ref) && matches(form.get('csrf'),token('confirm_plan',owner,ref))) {
      if(!await runtime.storage.planAvailable()) return deny(409);
      const receipt=await runtime.storage.confirmPlan(handle,ref);
      if(typeof receipt!=='string') return deny(receipt?.limited?429:409);
      return await working('權益與稽核已儲存。',undefined,receipt);
    }
    if(action==='confirm' && form.size===4 && accountId.test(ref) && matches(form.get('csrf'),token('confirm',owner,ref))) {
      const receipt=await runtime.storage.confirm(handle,ref);
      if(typeof receipt!=='string') return deny(receipt?.limited ? 429 : 409);
      return await working('權益與稽核已儲存。',undefined,receipt);
    }
    return deny();
  } catch {
    return unavailable(request.method==='HEAD');
  }
}
