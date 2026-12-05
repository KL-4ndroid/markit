type Action =
  | { action: 'begin'; email: string; password: string }
  | { action: 'prepare'; confirmEnrollment: boolean }
  | { action: 'complete'; code: string }
  | { action: 'logout' };

type Step = 'mfa_required' | 'mfa_enrollment_required' | 'confirm_enrollment'
  | 'challenge_required' | 'signed_in' | 'signed_out';
type Result =
  | { ok: true; step: Step; enrollmentSecret?: string }
  | { ok: false; reason: 'denied' | 'already_signed_in' | 'rate_limited' | 'unavailable' };

const allowedSteps: Record<Action['action'], readonly Step[]> = {
  begin: ['mfa_required', 'mfa_enrollment_required'],
  prepare: ['confirm_enrollment', 'challenge_required'],
  complete: ['signed_in', 'challenge_required'],
  logout: ['signed_out'],
};

/** Browser transport for the fixed same-origin Admin endpoint. */
export async function submitAdminAuth(action: Action, request = fetch): Promise<Result> {
  try {
    const reply = await request('/api/admin/v1/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-stallight-admin-request': '1' },
      credentials: 'same-origin',
      mode: 'same-origin',
      redirect: 'error',
      cache: 'no-store',
      signal: AbortSignal.timeout(15_000),
      body: JSON.stringify(action),
    });
    if (reply.status === 429) return { ok: false, reason: 'rate_limited' };
    if (reply.status === 409) return { ok: false, reason: 'already_signed_in' };
    if (reply.status === 400 || reply.status === 401 || reply.status === 403) return { ok: false, reason: 'denied' };
    if (reply.status !== 200) return { ok: false, reason: 'unavailable' };
    const data: unknown = await reply.json();
    if (!data || typeof data !== 'object' || Array.isArray(data) || !Object.hasOwn(data, 'status')) {
      return { ok: false, reason: 'unavailable' };
    }
    const { status, enrollmentSecret } = data as { status: Step; enrollmentSecret?: unknown };
    if (!allowedSteps[action.action].includes(status) || Object.keys(data).some(key => key !== 'status' && key !== 'enrollmentSecret')) {
      return { ok: false, reason: 'unavailable' };
    }
    if (!Object.hasOwn(data, 'enrollmentSecret')) return { ok: true, step: status };
    if (action.action !== 'prepare' || !action.confirmEnrollment || status !== 'challenge_required' ||
        typeof enrollmentSecret !== 'string' || !/^[A-Z2-7]{16,128}$/i.test(enrollmentSecret)) {
      return { ok: false, reason: 'unavailable' };
    }
    return { ok: true, step: status, enrollmentSecret };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}
