import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AdminLoginForm } from '../app/admin-login-form';
import { submitAdminAuth } from './admin-auth-client';

test('the unhydrated password form uses only a same-origin POST target', () => {
  const html = renderToStaticMarkup(createElement(AdminLoginForm));
  assert.match(html, /<form[^>]*method="post"[^>]*action="\/api\/admin\/v1\/auth"/i);
  assert.match(html, /type="password"/);
  assert.doesNotMatch(html, /fixture-password|enrollmentSecret/);
});

test('password is sent only in a same-origin POST body with redirects disabled', async () => {
  const action = { action: 'begin', email: 'fixture@example.invalid', password: 'fixture-password' } as const;
  const reply = await submitAdminAuth(action, async (url, options) => {
    assert.equal(url, '/api/admin/v1/auth');
    assert.equal(options?.method, 'POST');
    assert.equal(options?.mode, 'same-origin');
    assert.equal(options?.redirect, 'error');
    assert.equal(options?.credentials, 'same-origin');
    assert.equal(options?.cache, 'no-store');
    assert.equal(new Headers(options?.headers).get('x-stallight-admin-request'), '1');
    assert.deepEqual(JSON.parse(String(options?.body)), action);
    return Response.json({ status: 'mfa_required' });
  });
  assert.deepEqual(reply, { ok: true, step: 'mfa_required' });
});

test('rejects unintended session transitions and responses containing provider credentials', async () => {
  const action = { action: 'begin', email: 'fixture@example.invalid', password: 'fixture-password' } as const;
  for (const result of [{ status: 'signed_in' }, { status: 'mfa_required', accessToken: 'fixture-token' }]) {
    assert.deepEqual(await submitAdminAuth(action, async () => Response.json(result)), { ok: false, reason: 'unavailable' });
  }
  assert.deepEqual(await submitAdminAuth(action, async () => Response.json({}, { status: 503 })), { ok: false, reason: 'unavailable' });
});

test('the manual enrollment key is accepted only for a confirmed setup challenge', async () => {
  const fixture = { status: 'challenge_required', enrollmentSecret: 'ABCDEFGHIJKLMNOP' };
  const request = async () => Response.json(fixture);
  assert.deepEqual(await submitAdminAuth({ action: 'prepare', confirmEnrollment: false }, request),
    { ok: false, reason: 'unavailable' });
  assert.deepEqual(await submitAdminAuth({ action: 'prepare', confirmEnrollment: true }, request),
    { ok: true, step: 'challenge_required', enrollmentSecret: fixture.enrollmentSecret });
});
