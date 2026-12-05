import assert from 'node:assert/strict';
import test from 'node:test';
import { GET, HEAD, POST } from '../app/admin/route';

test('the product admin entry refuses access without mounting product or fixture code', async () => {
  const request = (method: string) => new Request('https://example.com/admin', { method });
  for (const response of await Promise.all([GET(request('GET')), HEAD(request('HEAD')), POST(request('POST'))])) {
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('set-cookie'), null);
    assert.equal(response.headers.get('location'), null);
    assert.match(response.headers.get('content-security-policy') ?? '', /default-src 'none'/);
    assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  }
  const body = await (await GET(request('GET'))).text();
  assert.match(body, /管理後台目前尚未開放/);
  assert.doesNotMatch(body, /<(?:form|script|iframe)\b|本機合成演練/);
  assert.equal(await (await HEAD(request('HEAD'))).text(), '');
});
