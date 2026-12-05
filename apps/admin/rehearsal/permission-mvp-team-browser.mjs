// Disposable browser + actual SQL ports. No production credentials or provider calls.
import assert from 'node:assert/strict';
import {randomBytes,randomUUID,createHash,X509Certificate} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:https';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import pg from 'pg';
import {createPermissionMvpStorage} from '../contracts/permission-mvp-storage.mjs';
import {respond} from '../../../app/admin/http.ts';
export async function verifyTeamBrowser({owner,socket,operator}) {
  assert.match(socket,/^\/tmp\/stallight-admin-socket-[A-Za-z0-9]+$/);
  assert.ok(process.env.PLAYWRIGHT_MODULE);
  const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
  const dir=mkdtempSync(join(tmpdir(),'stallight-v11-browser-'));
  const pools=[];
  let server,browser;
  try {
    const ports={};
    for (const role of ['session','quota','lookup','pro']) {
      const login='v11_browser_'+role;
      await owner.query(`CREATE ROLE ${login} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB; GRANT stallight_admin_${role}_api TO ${login} WITH INHERIT TRUE, SET FALSE, ADMIN FALSE;`);
      const pool=new pg.Pool({host:socket,user:login,database:'admin_fixture_db',max:1,connectionTimeoutMillis:2500,statement_timeout:4000});
      pools.push(pool);ports[role+'Query']=(sql,args)=>pool.query(sql,args);
    }
    const member=randomUUID();
    await owner.query('INSERT INTO public.profiles VALUES($1)',[member]);
    const providerSessionId=randomUUID(),factorId=randomUUID(),challengeId=randomUUID();
    const expiresAtMs=Date.now()+600000;
    const pending={accessToken:'fixture-aal1',refreshToken:'fixture-refresh1'};
    const complete={accessToken:'fixture-aal2',refreshToken:'fixture-refresh2'};
    let proof=null;
    const identity={
      beginPasswordLogin:async({email,password})=>email==='operator@example.test'&&password==='fixture-password'
        ? {status:'mfa_required',identity:{userId:operator,providerSessionId,expiresAtMs},pendingProviderSession:pending}:null,
      verifyMfaSession:async(token,sid)=>token===complete.accessToken&&sid===providerSessionId?proof:null
    };
    const mfa={
      prepare:async()=>({status:'challenge_required',session:pending,factorId,challengeId}),
      complete:async(_,code)=>{
        if(code!=='012345')return {status:'denied'};
        proof={userId:operator,providerSessionId,expiresAtMs,assurance:'aal2',verifiedTotp:true,sessionTotpVerified:true,totpAtMs:Date.now()};
        return {status:'verified',identity:proof,session:complete};
      }
    };
    execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=127.0.0.1',
      '-addext','subjectAltName=IP:127.0.0.1','-keyout',join(dir,'key.pem'),'-out',join(dir,'cert.pem')],{stdio:'ignore'});
    const cert=readFileSync(join(dir,'cert.pem')),key=readFileSync(join(dir,'key.pem'));
    const pin=createHash('sha256').update(new X509Certificate(cert).publicKey.export({type:'spki',format:'der'})).digest('base64');
    let runtime;
    server=createServer({key,cert},async(req,res)=>{
      try {
        const chunks=[];for await(const chunk of req)chunks.push(chunk);
        const response=await respond(new Request(runtime.origin+req.url,{method:req.method,headers:req.headers,
          ...(req.method==='POST'?{body:Buffer.concat(chunks)}:{})}),runtime);
        res.statusCode=response.status;
        for(const [name,value] of response.headers)if(name!=='set-cookie')res.setHeader(name,value);
        if(response.headers.getSetCookie().length)res.setHeader('set-cookie',response.headers.getSetCookie());
        res.end(Buffer.from(await response.arrayBuffer()));
      }catch{res.statusCode=500;res.end();}
    });
    await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
    const origin='https://127.0.0.1:'+server.address().port;
    const storage=createPermissionMvpStorage({origin,identity,mfa,pendingKey:randomBytes(32),
      accessKeys:new Map([['fixture',randomBytes(32)]]),activeKeyId:'fixture',...ports});
    runtime={origin,csrfKey:randomBytes(32),storage,available:async()=>true};
    browser=await chromium.launch({channel:'chrome',headless:true,args:['--ignore-certificate-errors-spki-list='+pin]});
    const context=await browser.newContext({ignoreHTTPSErrors:false});
    const page=await context.newPage();page.setDefaultTimeout(10000);
    const click=async(name)=>Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.getByRole('button',{name,exact:true}).click()]);
    const heading=async(name)=>page.getByRole('heading',{name,exact:true}).waitFor();
    assert.equal((await page.goto(origin+'/admin')).status(),200);
    await page.getByLabel('Email').fill('operator@example.test');
    await page.getByLabel('Password').fill('fixture-password');
    await click('登入');await heading('雙重驗證');await click('繼續驗證');await heading('輸入驗證碼');
    await page.getByLabel('驗證碼').fill('012345');await click('驗證');await heading('搜尋會員');
    await page.getByLabel('會員帳號 UUID').fill(member);await click('搜尋');
    const change=async(target,days)=>{
      await page.getByLabel('設定訂閱等級').selectOption(target);
      await page.getByLabel('授權期限（Free 不適用）').selectOption(days);
      await click('預覽變更');await heading('確認權益變更');
      if(days==='permanent'&&target!=='free')await page.getByText('永久授權（可撤銷）',{exact:true}).waitFor();
      if(target==='pro')await page.getByText('確認後將暫停員工協作權限，保留員工關係。',{exact:true}).waitFor();
      await click('確認變更');await page.getByText(/本次回條/).waitFor();
      const expected={free:'Free',pro:'Pro',team:'Team'}[target];
      assert.equal(await page.locator('#effective-plan').textContent(),expected);
      assert.equal((await owner.query('SELECT public.subscription_effective_plan($1) AS plan',[member])).rows[0].plan,target);
    };
    await change('team','permanent');
    await change('pro','365');
    await change('free','30');
    assert.equal(await page.getByRole('listitem').count(),3);
    const cookie=(await context.cookies()).find(c=>c.name==='__Host-stallight-admin-session');
    assert.ok(cookie?.secure&&cookie.httpOnly&&cookie.sameSite==='Strict');
    await click('登出');await heading('管理員登入');
    await context.addCookies([cookie]);await page.reload();await heading('管理員登入');
    assert.equal(await page.getByRole('heading',{name:'搜尋會員'}).count(),0);
    console.log('PASS Chromium real product form and PostgreSQL adapter: MFA-shaped fixture, Team permanent, 365-day Pro, Free revoke, audit, logout and stale cookie denial');
  }finally{
    await browser?.close();
    if(server)await new Promise(resolve=>server.close(resolve));
    await Promise.all(pools.map(pool=>pool.end()));rmSync(dir,{recursive:true,force:true});
  }
}
