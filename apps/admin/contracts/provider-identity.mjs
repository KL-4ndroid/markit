// Server-side candidate. No public route, cookie or storage wiring.
// The configured account is a server-owned enrollment target, never a role grant.
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const email = value => typeof value === 'string' && value.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(value);
const token = value => typeof value === 'string' && value.length > 0 && value.length <= 16384;
const deny = () => ({ status: 'denied' });
function validOrigin(value) {
  try { const u = new URL(value); return u.protocol === 'https:' && u.origin === value; }
  catch { return false; }
}
export function createProviderIdentity({ origin, enrolledEmail, enrolledUserId, createAuth, now, checkLiveSession }) {
  const configured = validOrigin(origin) && email(enrolledEmail) && uuid(enrolledUserId) &&
    typeof createAuth === 'function' && typeof now === 'function' && typeof checkLiveSession === 'function';
  const normalizedEmail = configured ? enrolledEmail.toLowerCase() : '';
  async function verify(auth, accessToken) {
    if (!configured || !token(accessToken)) return null;
    // Use SDK-verified claims AND current Auth user, never unverified JWT decoding.
    const [claimsResult,userResult] = await Promise.all([auth.getClaims(accessToken),auth.getUser(accessToken)]);
    const claims = claimsResult?.data?.claims;
    const user = userResult?.data?.user;
    const nowSeconds = Math.floor(now()/1000);
    if (claimsResult?.error || userResult?.error || !claims || !user ||
        !Number.isSafeInteger(nowSeconds) || nowSeconds < 0 ||
        claims.iss !== origin+'/auth/v1' || claims.aud !== 'authenticated' ||
        claims.role !== 'authenticated' || claims.sub !== enrolledUserId ||
        user.id !== enrolledUserId || user.is_anonymous === true ||
        !email(user.email) || user.email.toLowerCase() !== normalizedEmail ||
        !user.email_confirmed_at || !uuid(claims.session_id) ||
        !Number.isSafeInteger(claims.exp) || claims.exp <= nowSeconds ||
        !Number.isSafeInteger(claims.iat) || claims.iat > nowSeconds || claims.iat < 0 ||
        !['aal1','aal2'].includes(claims.aal)) return null;
    // This port must check the actual provider session and current factor state.
    // Missing/error/ambiguous results deny; no JWT-only authorization.
    const live = await checkLiveSession({userId:user.id,providerSessionId:claims.session_id});
    if (!live || live.active !== true || live.userId !== user.id ||
        live.providerSessionId !== claims.session_id) return null;
    return { userId:user.id, providerSessionId:claims.session_id, assurance:claims.aal,
      expiresAtMs:claims.exp*1000, verifiedTotp:live.verifiedTotp === true };
  }
  return Object.freeze({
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
        if(!identity) return deny();
        return {status:identity.verifiedTotp?'mfa_required':'mfa_enrollment_required',
          identity, pendingProviderSession:{accessToken:session.access_token,refreshToken:session.refresh_token}};
      } catch { return deny(); }
    },
    // Internal pending-login recheck; still not an admin authorization.
    async verifyPendingSession(accessToken, expectedProviderSessionId) {
      if (!configured || !uuid(expectedProviderSessionId)) return null;
      try {
        const identity = await verify(createAuth(), accessToken);
        return identity?.providerSessionId === expectedProviderSessionId ? identity : null;
      } catch { return null; }
    },
    // A provider AAL2 session is necessary, but NOT sufficient for admin access.
    // Caller must additionally bind it to a fresh, separate admin session and
    // current authoritative principal/grants. No product-token exchange route.
    async verifyMfaSession(accessToken, expectedProviderSessionId) {
      if(!configured || !uuid(expectedProviderSessionId)) return null;
      try {
        const identity = await verify(createAuth(),accessToken);
        if(!identity || identity.assurance !== 'aal2' || !identity.verifiedTotp ||
            identity.providerSessionId !== expectedProviderSessionId) return null;
        return identity;
      } catch { return null; }
    },
  });
}
