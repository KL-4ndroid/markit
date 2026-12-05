// Candidate browser transport. Only trusted server ports may issue sessions.
// No production provider configuration, credentials or storage in this module.
import { createHash } from 'node:crypto';

const route = '/api/admin/v1/auth';
const pendingName = '__Host-stallight-admin-pending';
const sessionName = '__Host-stallight-admin-session';
const bodyLimit = 4096;
const cookieLimit = 8192;
export const DEFAULT_BODY_TIMEOUT_MS = 2000;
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
async function readJson(request, timeoutMs) {
  const declared = request.headers.get('content-length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > bodyLimit)) return null;
  if (!request.body || request.signal.aborted) return null;
  const reader = request.body.getReader();
  const chunks = []; let size = 0, stopped = false;
  let finish;
  const interrupted = new Promise(resolve => { finish = resolve; });
  const stop = () => {
    if (stopped) return;
    stopped = true;
    finish(null);
    // Never wait for a remote/custom stream's cancellation acknowledgement.
    try { void reader.cancel().catch(() => {}); } catch { /* fail closed */ }
  };
  const timer = setTimeout(stop, timeoutMs);
  request.signal.addEventListener('abort', stop, { once: true });
  try {
    if (request.signal.aborted) stop();
    for (;;) {
      const part = await Promise.race([reader.read(), interrupted]);
      if (stopped || !part) return null;
      if (part.done) break;
      size += part.value.byteLength;
      if (size > bodyLimit) { stop(); return null; }
      chunks.push(part.value);
    }
    if (stopped || request.signal.aborted) return null;
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const parsed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch { stop(); return null; }
  finally {
    clearTimeout(timer);
    request.signal.removeEventListener('abort', stop);
    reader.releaseLock();
  }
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
// - reserveLogout: optional, trusted bounded admission + actionable handle
//   lookup + separate committed quota. Never supplied by request data.
// None of these ports are provided by the deployed route in this batch.
export function createAuthTransport({ origin, flow, takeQuota, issueSession, endSession, now, reserveLogout = undefined, bodyTimeoutMs = DEFAULT_BODY_TIMEOUT_MS }) {
  const configured = validOrigin(origin) && ['begin', 'prepare', 'complete'].every(k => typeof flow?.[k] === 'function') && [takeQuota, issueSession, endSession, now].every(f => typeof f === 'function') &&
    (reserveLogout === undefined || typeof reserveLogout === 'function') &&
    Number.isSafeInteger(bodyTimeoutMs) && bodyTimeoutMs >= 1 && bodyTimeoutMs <= 5000;
  async function quota(request, scope) {
    const result = await takeQuota({ request, ...scope });
    return result === true ? null : result === false ? reject(429, 'rate_limited') : unavailable();
  }
  async function finishLogout(sessionHandle, pendingHandle) {
    if (await endSession({ sessionHandle, pendingHandle }) !== true) return unavailable();
    return reply(200, { status: 'signed_out' }, [clear(pendingName), clear(sessionName)]);
  }
  async function reserved(request, sessionHandle, pendingHandle, limited) {
    if (limited.status !== 429 || !reserveLogout || (!sessionHandle && !pendingHandle)) return limited;
    const decision = await reserveLogout({ request, sessionHandle, pendingHandle });
    if (request.signal.aborted) return unavailable();
    if (decision === true) return finishLogout(sessionHandle, pendingHandle);
    return decision === false ? limited : unavailable();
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
      const rawCookie = request.headers.get('cookie');
      if ((rawCookie?.length ?? 0) > cookieLimit) return reject(403, 'forbidden');
      if (request.signal.aborted) return unavailable();
      const pending = parseCookie(rawCookie, pendingName);
      const session = parseCookie(rawCookie, sessionName);
      if (!pending || !session) return reject(403, 'forbidden');
      const firstLimit = await quota(request, { kind: 'ingress' });
      if (request.signal.aborted) return unavailable();
      if (firstLimit) {
        // A candidate request still passes the existing body/schema checks.
        // Never reserve on DB failure or for begin/prepare/complete.
        if (firstLimit.status !== 429 || !reserveLogout || (!session.value && !pending.value)) return firstLimit;
        const candidate = await readJson(request, bodyTimeoutMs);
        if (request.signal.aborted) return unavailable();
        if (!validInput(candidate) || candidate.action !== 'logout') return firstLimit;
        return await reserved(request, session.value, pending.value, firstLimit);
      }
      const input = await readJson(request, bodyTimeoutMs);
      if (request.signal.aborted) return unavailable();
      if (!validInput(input)) return reject(400, 'invalid_request');
      const scope = input.action === 'begin' ? { kind: 'account', key: digest(input.email.toLowerCase()) } :
        input.action === 'logout' ? { kind: 'logout' } : { kind: 'pending', key: pending.value ? digest(pending.value) : null };
      const secondLimit = await quota(request, scope);
      if (request.signal.aborted) return unavailable();
      if (secondLimit) {
        if (input.action === 'logout') return await reserved(request, session.value, pending.value, secondLimit);
        return secondLimit;
      }
      if (input.action === 'logout') return await finishLogout(session.value, pending.value);
      if (session.value) return reject(409, 'sign_out_first');
      if (input.action === 'begin') {
        if (pending.value && await endSession({ sessionHandle: null, pendingHandle: pending.value }) !== true) return unavailable();
        if (request.signal.aborted) return unavailable();
        const result = await flow.begin({ email: input.email, password: input.password });
        if (request.signal.aborted) return unavailable();
        if (!['mfa_required', 'mfa_enrollment_required'].includes(result?.status) || !isHandle(result.handle)) {
          console.warn('[admin-auth] password_or_pending_denied');
          return reject(403, 'denied', [clear(pendingName)]);
        }
        return reply(200, { status: result.status }, [cookie(pendingName, result.handle, 300)]);
      }
      if (!pending.value) return reject(403, 'denied');
      if (input.action === 'prepare') {
        const result = await flow.prepare(pending.value, input.confirmEnrollment);
        if (request.signal.aborted) return unavailable();
        if (!['confirm_enrollment', 'challenge_required'].includes(result?.status) || !isHandle(result.handle) || result.handle === pending.value) {
          console.warn('[admin-auth] mfa_prepare_denied');
          return reject(403, 'denied', [clear(pendingName)]);
        }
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
      if (request.signal.aborted) return unavailable();
      if (proof?.status === 'challenge_required' && isHandle(proof.handle) && proof.handle !== pending.value) {
        return reply(200, { status: 'challenge_required' }, [cookie(pendingName, proof.handle, 300)]);
      }
      if (proof?.status !== 'verified_internal' || proof.identity?.assurance !== 'aal2' || proof.identity.verifiedTotp !== true) {
        console.warn('[admin-auth] mfa_pending_or_proof_denied');
        return reject(403, 'denied', [clear(pendingName)]);
      }
      const issued = await issueSession(proof);
      if (request.signal.aborted) return unavailable();
      const current = now();
      const age = Math.floor((issued?.expiresAtMs - current) / 1000);
      if (!isHandle(issued?.handle) || !Number.isSafeInteger(current) || current < 0 || !Number.isSafeInteger(issued.expiresAtMs) || !Number.isSafeInteger(age) || age < 1 || age > 28800 || issued.handle === pending.value) {
        console.warn('[admin-auth] admin_session_issue_denied');
        return reject(403, 'denied', [clear(pendingName)]);
      }
      return reply(200, { status: 'signed_in' }, [clear(pendingName), cookie(sessionName, issued.handle, age)]);
    } catch { return unavailable(); }
  };
}
