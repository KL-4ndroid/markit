// Candidate browser transport. Only trusted server ports may issue sessions.
// No production provider configuration, credentials or storage in this module.
import { createHash } from 'node:crypto';

const route = '/api/admin/v1/auth';
const pendingName = '__Host-stallight-admin-pending';
const sessionName = '__Host-stallight-admin-session';
const bodyLimit = 4096;
const isHandle = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const digest = value => createHash('sha256').update(value).digest('hex');
const cookie = (name, value, age) => `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=${age}`;
const clear = name => cookie(name, '', 0);
const validOrigin = value => {
  try { const u = new URL(value); return u.protocol === 'https:' && u.origin === value; }
  catch { return false; }
};
function reply(status, value, cookies = []) {
  const headers = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  for (const c of cookies) headers.append('set-cookie', c);
  return new Response(JSON.stringify(value), { status, headers });
}
const reject = (status, error, cookies) => reply(status, { error }, cookies);
const unavailable = () => reject(503, 'unavailable');
function parseCookie(header, name) {
  const values = (header ?? '').split(';').map(x => x.trim()).filter(x => x.startsWith(name + '='));
  if (values.length === 0) return { value: null };
  if (values.length !== 1) return null;
  const value = values[0].slice(name.length + 1);
  return isHandle(value) ? { value } : null;
}
async function readJson(request) {
  const declared = request.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > bodyLimit)) return null;
  if (!request.body) return null;
  const reader = request.body.getReader();
  const chunks = []; let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > bodyLimit) { await reader.cancel(); return null; }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch { return null; } finally { reader.releaseLock(); }
}
const exact = (value, keys) => Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
function validInput(input) {
  if (!input) return false;
  switch (input.action) {
    case 'begin': return exact(input, ['action', 'email', 'password']) && typeof input.email === 'string' && input.email.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(input.email) && typeof input.password === 'string' && input.password.length > 0 && input.password.length <= 1024;
    case 'prepare': return exact(input, ['action', 'confirmEnrollment']) && typeof input.confirmEnrollment === 'boolean';
    case 'complete': return exact(input, ['action', 'code']) && typeof input.code === 'string' && /^\d{6}$/.test(input.code);
    case 'logout': return exact(input, ['action']);
    default: return false;
  }
}

// Ports:
// - takeQuota: atomic distributed quota, trusted ingress provenance, global and
//   action-specific scopes. No caller-selected IP/role. Never logs request body.
// - issueSession: verify current provider/principal/grants, atomically issue
//   session + audit. The proof remains internal. Return null on denial.
// - endSession: durable admin-only revoke/discard + audit; idempotent.
// None of these ports are provided by the deployed route in this batch.
export function createAuthTransport({ origin, flow, takeQuota, issueSession, endSession, now }) {
  const configured = validOrigin(origin) && ['begin', 'prepare', 'complete'].every(k => typeof flow?.[k] === 'function') && [takeQuota, issueSession, endSession, now].every(f => typeof f === 'function');
  async function quota(request, scope) {
    const result = await takeQuota({ request, ...scope });
    return result === true ? null : result === false ? reject(429, 'rate_limited') : unavailable();
  }
  return async request => {
    if (!configured) return unavailable();
    try {
      const url = new URL(request.url);
      if (url.origin !== origin || url.pathname !== route || url.search || url.hash) return reject(404, 'not_found');
      if (request.method !== 'POST') return reject(405, 'method_not_allowed');
      // Strict same-origin + non-simple header + JSON; no CORS allowance.
      const site = request.headers.get('sec-fetch-site');
      if (request.headers.get('origin') !== origin || request.headers.get('x-stallight-admin-request') !== '1' || (site !== null && site !== 'same-origin')) return reject(403, 'forbidden');
      if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('content-type') ?? '')) return reject(415, 'unsupported_media_type');
      const pending = parseCookie(request.headers.get('cookie'), pendingName);
      const session = parseCookie(request.headers.get('cookie'), sessionName);
      if (!pending || !session) return reject(403, 'forbidden');
      const firstLimit = await quota(request, { kind: 'ingress' });
      if (firstLimit) return firstLimit;
      const input = await readJson(request);
      if (!validInput(input)) return reject(400, 'invalid_request');
      const scope = input.action === 'begin' ? { kind: 'account', key: digest(input.email.toLowerCase()) } :
        input.action === 'logout' ? { kind: 'logout' } : { kind: 'pending', key: pending.value ? digest(pending.value) : null };
      const secondLimit = await quota(request, scope);
      if (secondLimit) return secondLimit;
      if (input.action === 'logout') {
        if (await endSession({ sessionHandle: session.value, pendingHandle: pending.value }) !== true) return unavailable();
        return reply(200, { status: 'signed_out' }, [clear(pendingName), clear(sessionName)]);
      }
      if (session.value) return reject(409, 'sign_out_first');
      if (input.action === 'begin') {
        if (pending.value && await endSession({ sessionHandle: null, pendingHandle: pending.value }) !== true) return unavailable();
        const result = await flow.begin({ email: input.email, password: input.password });
        if (!['mfa_required', 'mfa_enrollment_required'].includes(result?.status) || !isHandle(result.handle)) return reject(403, 'denied', [clear(pendingName)]);
        return reply(200, { status: result.status }, [cookie(pendingName, result.handle, 300)]);
      }
      if (!pending.value) return reject(403, 'denied');
      if (input.action === 'prepare') {
        const result = await flow.prepare(pending.value, input.confirmEnrollment);
        if (!['confirm_enrollment', 'challenge_required'].includes(result?.status) || !isHandle(result.handle) || result.handle === pending.value) return reject(403, 'denied', [clear(pendingName)]);
        const dto = { status: result.status };
        if (result.enrollmentSecret !== undefined) {
          if (!input.confirmEnrollment || result.status !== 'challenge_required' || typeof result.enrollmentSecret !== 'string' || !/^[A-Z2-7]{16,128}$/i.test(result.enrollmentSecret)) return reject(503, 'unavailable', [clear(pendingName)]);
          dto.enrollmentSecret = result.enrollmentSecret;
        }
        // The vault preserves the original five-minute deadline; cookie rotation
        // cannot extend it. Do not rely on browser expiry for authorization.
        return reply(200, dto, [cookie(pendingName, result.handle, 300)]);
      }
      const proof = await flow.complete(pending.value, input.code);
      if (proof?.status !== 'verified_internal' || proof.identity?.assurance !== 'aal2' || proof.identity.verifiedTotp !== true) return reject(403, 'denied', [clear(pendingName)]);
      const issued = await issueSession(proof);
      const current = now();
      const age = Math.floor((issued?.expiresAtMs - current) / 1000);
      if (!isHandle(issued?.handle) || !Number.isSafeInteger(current) || current < 0 || !Number.isSafeInteger(issued.expiresAtMs) || !Number.isSafeInteger(age) || age < 1 || age > 28800 || issued.handle === pending.value) return reject(403, 'denied', [clear(pendingName)]);
      return reply(200, { status: 'signed_in' }, [clear(pendingName), cookie(sessionName, issued.handle, age)]);
    } catch { return unavailable(); }
  };
}
