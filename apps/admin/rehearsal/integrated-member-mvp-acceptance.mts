import assert from 'node:assert/strict';

type Credentials = {email: string; password: string};
type Fetch = typeof fetch;
const account = '00000000-0000-4000-8000-000000000101';

export async function exerciseIntegratedMemberMvp(origin: string, credentials: Credentials, totp: (secret: string) => string, request: Fetch = fetch) {
  const url = origin + '/admin';
  const cookies = new Map<string,string>();
  const cookieHeader = () => Array.from(cookies, ([key,value]) => key + '=' + value).join('; ');
  async function form(fields: Record<string,string>, expected = 200, site = origin, cookie = cookieHeader()) {
    const response = await request(url, {method:'POST', redirect:'manual',
      headers:{origin:site, cookie, 'content-type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams(fields)});
    const body = await response.text();
    assert.equal(response.status, expected, `Unexpected HTTP status for ${fields.action}`);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    for (const raw of response.headers.getSetCookie()) {
      const head = raw.split(';')[0];
      const [key,value] = head.split('=');
      assert.match(raw, /; Path=\/; Secure; HttpOnly; SameSite=Strict;/);
      if (value) cookies.set(key,value); else cookies.delete(key);
    }
    return body;
  }
  const get = async (cookie = cookieHeader()) => {
    const response = await request(url, {headers:{cookie}});
    assert.equal(response.status, 200);
    return response.text();
  };

  assert.match(await get(), /管理員登入/);
  await form({action:'begin', ...credentials}, 403, 'https://wrong.example.invalid');
  assert.match(await form({action:'begin', ...credentials}), /設定驗證器/);
  assert.match(await get(), /管理員登入/);
  assert.ok(!cookies.has('__Host-stallight-admin-session'));
  const enrollment = await form({action:'enroll'});
  const secret = enrollment.match(/<code id="enrollment-secret">([A-Z2-7]+)<\/code>/i)?.[1];
  assert.ok(secret);
  await form({action:'complete',code:totp(secret)}, 303);
  assert.ok(!cookies.has('__Host-stallight-admin-pending'));
  assert.ok(cookies.has('__Host-stallight-admin-session'));

  const home = await get();
  assert.match(home, /搜尋會員/);
  const csrf = home.match(/name="csrf" value="([a-f0-9-]+)"/)?.[1];
  assert.ok(csrf);
  await form({action:'search',csrf:'wrong',account},403);
  await form({action:'search',csrf,account:'00000000-0000-4000-8000-000000000103'},403);
  const free = await form({action:'search',csrf,account});
  assert.match(free, /id="effective-plan">Free/);
  async function change(intent: string, from: string, to: string) {
    const preview = await form({action:'preview',csrf,intent,days:'3',reason:'support_resolution'});
    assert.ok(preview.includes(`${from} → ${to}`));
    const ref = preview.match(/name="preview" value="([a-f0-9-]+)"/)?.[1];
    assert.ok(ref);
    const result = await form({action:'confirm',csrf,preview:ref});
    assert.ok(result.includes(`id="effective-plan">${to}`));
    assert.match(result,/本次回條/);
  }
  await change('pro','Free','Pro');
  await change('team','Pro','Team');
  await change('revoke','Team','Free');
  const prior = cookieHeader();
  await form({action:'logout',csrf},303);
  const signedOut = await get(prior);
  assert.match(signedOut, /管理員登入/);
  assert.match(signedOut, /清除舊工作階段/);
  await form({action:'search',csrf,account},403,origin,prior);
  await form({action:'discard'},303,origin,prior);
  assert.match(await get(), /管理員登入/);
}
