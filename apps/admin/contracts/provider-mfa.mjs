// Server-side MFA adapter. No HTTP route or browser token storage.
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
const token = value => typeof value === 'string' && value.length > 0 && value.length <= 16384;
const credentials = s => token(s?.access_token) && token(s?.refresh_token)
  ? {accessToken:s.access_token,refreshToken:s.refresh_token} : null;
const denied = () => ({status:'denied'});
const adminFactorName = 'STALLIGHT DAYS Admin';
// Fixed diagnostic categories only. Never log SDK responses, IDs, tokens, or OTPs.
const fail = category => { console.warn('[admin-auth] '+category); return denied(); };
const retryableVerification = new Set(['mfa_verification_failed','mfa_challenge_expired','mfa_ip_address_mismatch']);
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
          // The SDK's totp list contains verified factors only. Its all list
          // includes unverified factors belonging to this authenticated user.
          // Resume the exact incomplete Admin enrollment; never delete a factor
          // or enroll a second one merely because the original challenge expired.
          if(!Array.isArray(listed.data.all)) return fail('factor_inventory_unavailable');
          const pendingFactors=listed.data.all.filter(f=>f?.friendly_name===adminFactorName);
          if(pendingFactors.length>1 || (pendingFactors.length===1 &&
             (pendingFactors[0].factor_type!=='totp'||pendingFactors[0].status!=='unverified'||!uuid(pendingFactors[0].id))))
            return fail('factor_inventory_ambiguous');
          if(pendingFactors.length===1) {
            factorId=pendingFactors[0].id;
          } else {
            const result=await auth.mfa.enroll({factorType:'totp',friendlyName:adminFactorName});
            if(result?.error) return fail(result.error.code==='mfa_factor_name_conflict'?'enrollment_conflict':'enrollment_failed');
            if(!uuid(result?.data?.id) || result.data.type!=='totp' ||
               typeof result.data.totp?.secret!=='string' || !/^[A-Z2-7]{16,128}$/i.test(result.data.totp.secret)) return fail('enrollment_invalid');
            factorId=result.data.id;
            // Present the new setup key only after explicit confirmation.
            enrollmentSecret=result.data.totp.secret;
          }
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
        if(!restored) return fail('mfa_restore_denied');
        // GoTrue binds a challenge to its originating IP. Create it immediately
        // before verification in this same server invocation, not in an earlier
        // browser request that may run on a different serverless instance.
        const challenge=await restored.auth.mfa.challenge({factorId:pending.factorId});
        if(challenge?.error || !uuid(challenge?.data?.id)) return fail('mfa_challenge_denied');
        const result=await restored.auth.mfa.verify({factorId:pending.factorId,challengeId:challenge.data.id,code});
        if(result?.error) {
          if(retryableVerification.has(result.error.code)) {
            console.warn('[admin-auth] mfa_retryable_verification');
            // No AAL2 proof. The pending vault must consume and rotate the
            // handle, preserve its deadline, and keep only the latest AAL1 credentials.
            return {status:'retry_challenge',session:restored.session,factorId:pending.factorId,challengeId:challenge.data.id};
          }
          return fail('mfa_verify_denied');
        }
        const session=credentials(result?.data);
        if(!session) return fail('mfa_verify_credentials_missing');
        const verified=await identity.verifyMfaSession(session.accessToken,pending.providerSessionId);
        if(!verified || verified.userId!==pending.userId) return fail('mfa_aal2_denied');
        return {status:'verified',identity:verified,session};
      } catch { return fail('mfa_complete_unavailable'); }
    },
  });
}
