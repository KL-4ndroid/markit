// Server-side MFA adapter. No HTTP route or browser token storage.
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const token = value => typeof value === 'string' && value.length > 0 && value.length <= 16384;
const credentials = s => token(s?.access_token) && token(s?.refresh_token)
  ? {accessToken:s.access_token,refreshToken:s.refresh_token} : null;
const denied = () => ({status:'denied'});
export function createProviderMfa({createAuth, identity}) {
  async function restore(pending) {
    if(!uuid(pending?.providerSessionId) || !token(pending.accessToken) || !token(pending.refreshToken)) return null;
    const auth=createAuth();
    if (typeof identity.refreshPendingSession === 'function') {
      const refreshed = await identity.refreshPendingSession(auth,pending.refreshToken,pending.providerSessionId);
      if (refreshed?.identity.userId !== pending.userId) return null;
      return {auth,verified:refreshed.identity,session:{accessToken:refreshed.accessToken,refreshToken:refreshed.refreshToken}};
    }
    const result=await auth.setSession({access_token:pending.accessToken,refresh_token:pending.refreshToken});
    const session=credentials(result?.data?.session);
    if(result?.error || !session) return null;
    const verified=await identity.verifyPendingSession(session.accessToken,pending.providerSessionId);
    if(!verified || verified.userId!==pending.userId) return null;
    return {auth,session,verified};
  }
  return Object.freeze({
    async prepare(pending, confirmEnrollment=false) {
      try {
        const restored=await restore(pending);
        if(!restored) return denied();
        const {auth,session,verified}=restored;
        const listed=await auth.mfa.listFactors();
        if(listed?.error || !Array.isArray(listed?.data?.totp)) return denied();
        const factors=listed.data.totp.filter(f=>f?.status==='verified' && uuid(f.id));
        // Live provider metadata must agree with the factor listing.
        if(verified.verifiedTotp !== (factors.length>0)) return denied();
        let factorId, enrollmentSecret;
        if(factors.length>0) {
          factorId=[...factors].sort((a,b)=>a.id.localeCompare(b.id))[0].id;
        } else {
          if(confirmEnrollment!==true) return {status:'confirm_enrollment',session};
          const result=await auth.mfa.enroll({factorType:'totp',friendlyName:'STALLIGHT DAYS Admin'});
          if(result?.error || !uuid(result?.data?.id) || result.data.type!=='totp' ||
             typeof result.data.totp?.secret!=='string' || !/^[A-Z2-7]{16,128}$/i.test(result.data.totp.secret)) return denied();
          factorId=result.data.id;
          // Present manual setup secret only in the authenticated, no-store enrollment response.
          // Never inject the provider QR SVG into HTML or log/store the setup secret.
          enrollmentSecret=result.data.totp.secret;
        }
        const challenge=await auth.mfa.challenge({factorId});
        if(challenge?.error || !uuid(challenge?.data?.id)) return denied();
        return {status:'challenge_required',session,factorId,challengeId:challenge.data.id,
          ...(enrollmentSecret?{enrollmentSecret}:{})};
      } catch { return denied(); }
    },
    async complete(pending, code) {
      if(typeof code!=='string' || !/^\d{6}$/.test(code) || !uuid(pending?.factorId) || !uuid(pending?.challengeId)) return denied();
      try {
        const restored=await restore(pending);
        if(!restored) return denied();
        const result=await restored.auth.mfa.verify({factorId:pending.factorId,challengeId:pending.challengeId,code});
        const session=credentials(result?.data);
        if(result?.error || !session) return denied();
        const verified=await identity.verifyMfaSession(session.accessToken,pending.providerSessionId);
        if(!verified || verified.userId!==pending.userId) return denied();
        return {status:'verified',identity:verified,session};
      } catch { return denied(); }
    },
  });
}
