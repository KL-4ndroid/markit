// Server-side candidate. No public route, cookie or storage wiring.
// The configured account is a server-owned enrollment target, never a role grant.
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const email = value => typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(value);
const token = value => typeof value === 'string' && value.length > 0 && value.length <= 16384;
const deny = () => ({ status: 'denied' });
// Candidate elapsed-time budget, not a network cancellation or retry policy.
export const PROVIDER_CHECK_BUDGET_MS = 10_000;
const validTime = value => Number.isSafeInteger(value) && value >= 0;
const within = (start, end) => validTime(start) && validTime(end) && end >= start && end - start <= PROVIDER_CHECK_BUDGET_MS;
function passwordTotpTime(amr, nowSeconds) {
  if (!Array.isArray(amr)) return null;
  const validEntry = entry => validTime(entry?.timestamp) && entry.timestamp <= nowSeconds &&
    validTime(entry.timestamp * 1000);
  if (!amr.some(entry => entry?.method === 'password' && validEntry(entry))) return null;
  return amr.reduce((latest, entry) => entry?.method === 'totp' && validEntry(entry) &&
    (latest === null || entry.timestamp * 1000 > latest) ? entry.timestamp * 1000 : latest, null);
}
function validOrigin(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && u.origin === value; }
  catch { return false; }
}
export function createProviderIdentity({ origin, enrolledEmail, enrolledUserId, createAuth, now, checkLiveSession, refreshMode = false }) {
  const configured = validOrigin(origin) && email(enrolledEmail) && uuid(enrolledUserId) &&
    typeof createAuth === 'function' && typeof now === 'function' && typeof checkLiveSession === 'function';
  const normalizedEmail = configured ? enrolledEmail.toLowerCase() : '';
  async function verify(auth, accessToken) {
    if (!configured || !token(accessToken)) return null;
    const start = now();
    if (!validTime(start)) return null;
    // Use SDK-verified claims AND current Auth user, never unverified JWT decoding.
    const [claimsResult,userResult] = await Promise.all([auth.getClaims(accessToken),auth.getUser(accessToken)]);
    const claims = claimsResult?.data?.claims;
    const user = userResult?.data?.user;
    const claimsChecked = now();
    if (!within(start, claimsChecked)) return null;
    const nowSeconds = Math.floor(claimsChecked/1000);
    const totpAtMs = claims?.aal === 'aal2' ? passwordTotpTime(claims.amr, nowSeconds) : null;
    if (claimsResult?.error || userResult?.error || !claims || !user ||
        !Number.isSafeInteger(nowSeconds) || nowSeconds < 0 ||
        claims.iss !== origin+'/auth/v1' || claims.aud !== 'authenticated' ||
        claims.role !== 'authenticated' || claims.sub !== enrolledUserId ||
        user.id !== enrolledUserId || user.is_anonymous === true ||
        !email(user.email) || user.email.toLowerCase() !== normalizedEmail ||
        !user.email_confirmed_at || !uuid(claims.session_id) ||
        !Number.isSafeInteger(claims.exp) || claims.exp <= nowSeconds ||
        !Number.isSafeInteger(claims.iat) || claims.iat > nowSeconds || claims.iat < 0 ||
        claims.iat >= claims.exp || !Number.isSafeInteger(claims.exp*1000) ||
        !['aal1','aal2'].includes(claims.aal) ||
        (claims.aal === 'aal2' && totpAtMs === null)) return null;
    // This port must check the actual provider session and current factor state.
    // Missing/error/ambiguous results deny; no JWT-only authorization.
    const live = await checkLiveSession({userId:user.id,providerSessionId:claims.session_id});
    const finish = now();
    // A current server-side observation must be obtained during this check.
    // Reject stale/ambiguous evidence and expiry while waiting for the port.
    if (!within(start, finish) || finish < claimsChecked || claims.exp*1000 <= finish ||
        !live || live.active !== true || live.userId !== user.id ||
        live.providerSessionId !== claims.session_id ||
        live.sessionAssurance !== claims.aal || typeof live.verifiedTotp !== 'boolean' ||
        typeof live.sessionTotpVerified !== 'boolean' ||
        (live.sessionTotpVerified && (!live.verifiedTotp || live.sessionAssurance !== 'aal2')) ||
        !validTime(live.checkedAtMs) ||
        live.checkedAtMs < claimsChecked || live.checkedAtMs > finish) return null;
    return { userId:user.id, providerSessionId:claims.session_id, assurance:claims.aal,
      expiresAtMs:claims.exp*1000, verifiedTotp:live.verifiedTotp, sessionTotpVerified:live.sessionTotpVerified,
      totpAtMs:live.sessionTotpVerified ? totpAtMs : null };
  }
  async function refresh(auth, refreshToken, expectedSession, assurance) {
    if (!configured || !refreshMode || !token(refreshToken) || !uuid(expectedSession)) return null;
    try {
      const result = await auth.refreshSession({refresh_token:refreshToken});
      const current = result?.data?.session;
      if (result?.error || !token(current?.access_token) || !token(current?.refresh_token) ||
          current.refresh_token === refreshToken) return null;
      const identity = await verify(auth,current.access_token);
      if (identity?.providerSessionId !== expectedSession || identity.assurance !== assurance ||
          (assurance === 'aal2' && !identity.sessionTotpVerified)) return null;
      return {identity,accessToken:current.access_token,refreshToken:current.refresh_token};
    } catch { return null; }
  }
  return Object.freeze({
    ...(refreshMode && {
      refreshMfaSession: (refreshToken, expectedSession) => refresh(createAuth(),refreshToken,expectedSession,'aal2'),
      refreshPendingSession: (auth,refreshToken,expectedSession) => refresh(auth,refreshToken,expectedSession,'aal1'),
    }),
    // Internal only. Pending tokens must be stored server-side, never returned
    // to browser JSON. A password check does not create an admin session.
    async beginPasswordLogin(input) {
      if (!configured || !input || !email(input.email) ||
          input.email.toLowerCase() !== normalizedEmail || typeof input.password !== 'string' ||
          input.password.length === 0 || input.password.length > 1024) return deny();
      try {
        const auth = createAuth();
        const result = await auth.signInWithPassword({email:normalizedEmail,password:input.password});
        const session = result?.data?.session;
        if(result?.error || result?.data?.user?.id !== enrolledUserId ||
           !token(session?.access_token) || !token(session?.refresh_token)) return deny();
        const identity = await verify(auth,session.access_token);
        if(identity?.assurance !== 'aal1') return deny();
        const refreshed = refreshMode ? await refresh(auth,session.refresh_token,identity.providerSessionId,'aal1') : null;
        if (refreshMode && !refreshed) return deny();
        const current = refreshed?.identity ?? identity;
        return {status:current.verifiedTotp?'mfa_required':'mfa_enrollment_required',
          identity:current, pendingProviderSession:{accessToken:refreshed?.accessToken ?? session.access_token,
            refreshToken:refreshed?.refreshToken ?? session.refresh_token}};
      } catch { return deny(); }
    },
    // Internal pending-login recheck; still not an admin authorization.
    async verifyPendingSession(accessToken, expectedProviderSessionId) {
      if (!configured || !uuid(expectedProviderSessionId)) return null;
      try {
        const identity = await verify(createAuth(), accessToken);
        return identity?.assurance === 'aal1' && identity.providerSessionId === expectedProviderSessionId ? identity : null;
      } catch { return null; }
    },
    // A provider AAL2 session is necessary, but NOT sufficient for admin access.
    // Caller must additionally bind it to a fresh, separate admin session and
    // current authoritative principal/grants. No product-token exchange route.
    async verifyMfaSession(accessToken, expectedProviderSessionId) {
      if(!configured || !uuid(expectedProviderSessionId)) return null;
      try {
        const identity = await verify(createAuth(),accessToken);
        if(!identity || identity.assurance !== 'aal2' || !identity.sessionTotpVerified ||
            identity.providerSessionId !== expectedProviderSessionId) return null;
        return identity;
      } catch { return null; }
    },
  });
}
