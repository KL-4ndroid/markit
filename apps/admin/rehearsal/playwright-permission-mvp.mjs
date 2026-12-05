/* Container-only test. The input is a generated disposable operator over stdin. */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer, connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const { chromium } = createRequire('/opt/stallight-pw/package.json')('playwright');
const origin = 'https://127.0.0.1:3104';
const { email, password } = JSON.parse(readFileSync(0, 'utf8'));
assert.match(email, /^s001-[a-f0-9-]+@example\.com$/);
const relay = createServer(client => {
  const upstream = connect({host:'host.docker.internal',port:3104});
  client.on('error', () => upstream.destroy());
  upstream.on('error', () => client.destroy());
  client.pipe(upstream).pipe(client);
});
await new Promise((resolve, reject) => {
  relay.once('error', reject);
  relay.listen(3104, '127.0.0.1', resolve);
});

function otp(secret) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const decoded = [];
  for (const char of secret.toUpperCase()) {
    assert.ok(alphabet.includes(char));
    value = (value << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) decoded.push((value >> (bits -= 8)) & 255);
  }
  const tick = Buffer.alloc(8);
  tick.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const hash = createHmac('sha1', Buffer.from(decoded)).update(tick).digest();
  return ((hash.readUInt32BE(hash[19] & 15) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0');
}
const launch = HOME => chromium.launch({ headless:true, env:{...process.env,HOME} });
const rejectHome = mkdtempSync(join(tmpdir(),'untrusted-'));
let browser;
let stage = 'untrusted TLS negative';
try {
  browser = await launch(rejectHome);
  const untrusted = await browser.newPage({ignoreHTTPSErrors:false});
  await assert.rejects(untrusted.goto(origin + '/admin'), /ERR_CERT_AUTHORITY_INVALID/);
  await browser.close();

  stage = 'import the dedicated CA into disposable browser trust only';
  const trustHome = mkdtempSync(join(tmpdir(), 'trusted-'));
  for (const path of ['.pki/nssdb','.local/share/pki/nssdb']) {
    const dir = join(trustHome,path);
    mkdirSync(dir,{recursive:true});
    execFileSync('certutil',['-N','--empty-password','-d','sql:'+dir]);
    execFileSync('certutil',['-A','-d','sql:'+dir,'-n','Stallight isolated test CA','-t','C,,','-i','/trust/ca.pem']);
  }
  browser = await launch(trustHome);
  const context = await browser.newContext({ignoreHTTPSErrors:false});
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  page.on('response',reply=>{if(reply.request().method()==='POST') console.log('Browser POST status '+reply.status());});
  const res = await page.goto(origin + '/admin');
  assert.equal(res.status(),200);
  assert.match((await res.securityDetails()).issuer, /STALLIGHT S0 loopback CA/);
  const visible = async (role, name) => page.getByRole(role,{name,exact:true}).waitFor({state:'visible'});
  const enter = async (role,name) => {
    const control = page.getByRole(role,{name,exact:true});
    await control.focus();
    await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),control.press('Enter')]);
  };
  if (process.env.STALLIGHT_PRODUCT_WEB === '1') {
    stage = 'product worker, product cookie and admin response isolation';
    const home = await context.newPage();
    await home.goto(origin + '/about');
    await home.evaluate(async () => {
      await navigator.serviceWorker.register('/sw.js');
      await navigator.serviceWorker.ready;
    });
    await context.addCookies([{name:'product_fixture',value:'synthetic',url:origin,sameSite:'Lax'}]);
    assert.equal((await page.goto(origin+'/admin')).status(),200);
    assert.equal((await page.locator('script').count()),0);
    const offline = await context.newPage();
    await context.setOffline(true);
    try {
      await assert.rejects(offline.goto(origin+'/admin'), /ERR_INTERNET_DISCONNECTED|ERR_FAILED/);
    } finally {
      await context.setOffline(false);
      await offline.close();
    }
    await home.close();
  }
  stage = 'keyboard login and first MFA';
  await visible('heading','管理員登入');
  await page.getByLabel('Email').focus();
  await page.keyboard.insertText(email);
  await page.keyboard.press('Tab');
  assert.equal(await page.locator(':focus').getAttribute('name'),'password');
  await page.keyboard.insertText(password);
  await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.keyboard.press('Enter')]);
  await visible('heading','設定驗證器');
  assert.ok(!(await context.cookies()).some(c=>c.name==='__Host-stallight-admin-session'));
  stage = 'receive first MFA enrollment secret';
  await enter('button','確認設定');
  await visible('heading','輸入驗證碼');
  const setup = await page.locator('#enrollment-secret').textContent();
  await page.getByLabel('驗證碼').focus();
  stage = 'submit first TOTP and open authorized member view';
  const remaining = 30_000 - (Date.now() % 30_000);
  if (remaining < 2_000) await new Promise(resolve => setTimeout(resolve,remaining+150));
  await page.keyboard.insertText(otp(setup.trim()));
  await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.keyboard.press('Enter')]);
  await visible('heading','搜尋會員');
  assert.equal(await page.locator('#enrollment-secret').count(),0);

  stage = 'exact lookup and Pro grant';
  const cookie = (await context.cookies()).find(c=>c.name==='__Host-stallight-admin-session');
  assert.ok(cookie?.secure && cookie.httpOnly && cookie.sameSite==='Strict' && cookie.path==='/');
  if (process.env.STALLIGHT_PRODUCT_WEB === '1') {
    stage = 'reject forged same-origin actions and cross-origin forms';
    const forged = {action:'search',account:'00000000-0000-4000-8000-000000000101'};
    assert.equal((await context.request.post(origin+'/admin',{form:forged,headers:{origin}})).status(),403);
    assert.equal((await context.request.post(origin+'/admin',{form:forged,headers:{origin:'https://example.invalid'}})).status(),403);
    assert.equal((await context.request.get(origin+'/admin',{headers:{'sec-fetch-mode':'cors','sec-fetch-dest':'empty'}})).status(),403);
  }
  await page.getByLabel('會員帳號 UUID').focus();
  await page.keyboard.insertText('00000000-0000-4000-8000-000000000101');
  await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.keyboard.press('Enter')]);
  await visible('heading','帳號 ••••0101');
  assert.equal(await page.locator('#effective-plan').textContent(),'Free');
  await enter('button','預覽變更');
  await visible('heading','確認權益變更');
  await page.getByText(/Free → Pro/).first().waitFor();
  await page.getByText(/到期時間/).first().waitFor();
  await enter('button','確認變更');
  await page.getByText(/本次回條/).waitFor();
  assert.equal(await page.locator('#effective-plan').textContent(),'Pro');

  stage = 'revoke and audits';
  await page.getByLabel('權益操作').focus();
  await page.getByLabel('權益操作').press('End');
  assert.equal(await page.getByLabel('權益操作').inputValue(),'revoke');
  await enter('button','預覽變更');
  await page.getByText(/Pro → Free/).first().waitFor();
  await enter('button','確認變更');
  await page.getByText(/本次回條/).waitFor();
  assert.equal(await page.locator('#effective-plan').textContent(),'Free');
  await page.getByRole('listitem').filter({hasText:'Pro → Free'}).waitFor();
  await page.getByRole('listitem').filter({hasText:'Free → Pro'}).waitFor();

  stage = 'Team remains read only';
  if (!(await page.locator('option[value="team"]').count())) {
    const account = page.getByLabel('會員帳號 UUID');
    await account.focus();
    await page.keyboard.press('Control+a');
    await page.keyboard.insertText('00000000-0000-4000-8000-000000000102');
    await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.keyboard.press('Enter')]);
    assert.equal(await page.locator('#effective-plan').textContent(),'Team');
    assert.equal(await page.getByRole('button',{name:'預覽變更'}).count(),0);
  }
  stage = 'log out and replay a stale cookie';
  await enter('button','登出');
  await visible('heading','管理員登入');
  assert.ok(!(await context.cookies()).some(c=>c.name===cookie.name));
  if (process.env.STALLIGHT_PRODUCT_WEB === '1') assert.ok((await context.cookies()).some(c=>c.name==='product_fixture'));
  await context.addCookies([cookie]);
  await page.reload();
  await visible('heading','管理員登入');
  assert.equal(await page.getByRole('heading',{name:'搜尋會員'}).count(),0);
  const response = page.waitForResponse(reply => reply.url()===origin+'/admin' && reply.request().method()==='POST');
  await page.evaluate(() => {
    const form = document.createElement('form');
    form.method = 'POST';
    for (const [name,value] of Object.entries({action:'search',account:'00000000-0000-4000-8000-000000000101'})) {
      const field = document.createElement('input');
      field.name = name;
      field.value = value;
      form.append(field);
    }
    document.body.append(form);
    form.submit();
  });
  assert.equal((await response).status(),403);
  console.log('PASS Playwright Chromium keyboard E2E: trusted TLS, login, first MFA, lookup, Pro grant/revoke, audit, logout, stale cookie denial');
} catch(error) {
  console.error('FAIL Playwright stage: '+stage+' ('+error.name+')');
  process.exitCode = 1;
} finally {
  await browser?.close();
  await new Promise(resolve=>relay.close(resolve));
}
