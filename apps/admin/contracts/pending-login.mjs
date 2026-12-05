import { randomBytes, createHash, createCipheriv, createDecipheriv } from 'node:crypto';

// Private, short-lived handoff. Storage must implement atomic insert and
// destructive take across processes; there is no production in-memory fallback.
export const PENDING_LOGIN_TTL_MS=5*60*1000;
const validHandle=h=>typeof h==='string' && /^[A-Za-z0-9_-]{43}$/.test(h);
const digest=h=>createHash('sha256').update(h).digest('hex');
const denied=()=>({status:'denied'});
const time=n=>Number.isSafeInteger(n)&&n>=0;
const token=s=>typeof s==='string'&&s.length>0&&s.length<=16384;
const uuid=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const validState=s=>s && uuid(s.userId)&&uuid(s.providerSessionId)&&token(s.accessToken)&&token(s.refreshToken)
  && ['prepare','challenge'].includes(s.step)
  && (s.step==='prepare'||(uuid(s.factorId)&&uuid(s.challengeId)));
export function createPendingLoginVault({key,store,now}) {
  if(!Buffer.isBuffer(key)||key.length!==32||typeof store?.insert!=='function'||
     typeof store?.take!=='function'||typeof now!=='function') throw Error('Pending login unavailable');
  const encryptionKey=Buffer.from(key);
  const aad=(id,expiresAtMs)=>Buffer.from('stallight-admin-pending-v1:'+id+':'+expiresAtMs);
  async function issue(state, expiresAtMs) {
    const current=now();
    if(!validState(state)||!time(current)||!time(expiresAtMs)||expiresAtMs<=current||
       expiresAtMs-current>PENDING_LOGIN_TTL_MS) throw Error('Pending login unavailable');
    const handle=randomBytes(32).toString('base64url'), id=digest(handle);
    const nonce=randomBytes(12);
    const cipher=createCipheriv('aes-256-gcm',encryptionKey,nonce);
    cipher.setAAD(aad(id,expiresAtMs));
    const ciphertext=Buffer.concat([cipher.update(JSON.stringify(state),'utf8'),cipher.final()]);
    const record={expiresAtMs,nonce:nonce.toString('base64url'),ciphertext:ciphertext.toString('base64url'),
      tag:cipher.getAuthTag().toString('base64url')};
    if(await store.insert(id,record)!==true) throw Error('Pending login unavailable');
    return handle;
  }
  async function take(handle) {
    if(!validHandle(handle)) return null;
    try {
      const id=digest(handle), record=await store.take(id), current=now();
      if(!record||!time(current)||!time(record.expiresAtMs)||record.expiresAtMs<=current||
         record.expiresAtMs-current>PENDING_LOGIN_TTL_MS||typeof record.ciphertext!=='string'||
         record.ciphertext.length>64000) return null;
      const nonce=Buffer.from(record.nonce,'base64url'),tag=Buffer.from(record.tag,'base64url');
      if(nonce.length!==12||tag.length!==16)return null;
      const decipher=createDecipheriv('aes-256-gcm',encryptionKey,nonce);
      decipher.setAAD(aad(id,record.expiresAtMs));decipher.setAuthTag(tag);
      const state=JSON.parse(Buffer.concat([decipher.update(Buffer.from(record.ciphertext,'base64url')),decipher.final()]).toString('utf8'));
      return validState(state)?{state,expiresAtMs:record.expiresAtMs}:null;
    }catch{return null;}
  }
  return Object.freeze({issue,take});
}

// Internal orchestration only. Caller must enforce CSRF, origin, rate limits,
// audit, secure host-only cookie transport and principal grants before mounting.
// The final proof is internal, not a session cookie or authorization decision.
export function createPendingLoginFlow({identity,mfa,vault,now}) {
  return Object.freeze({
    async begin(input) {
      try{
        const result=await identity.beginPasswordLogin(input);
        if(!['mfa_required','mfa_enrollment_required'].includes(result?.status))return denied();
        const expiresAtMs=Math.min(now()+PENDING_LOGIN_TTL_MS,result.identity.expiresAtMs);
        const handle=await vault.issue({step:'prepare',userId:result.identity.userId,
          providerSessionId:result.identity.providerSessionId,...result.pendingProviderSession},expiresAtMs);
        return {status:result.status,handle};
      }catch{return denied();}
    },
    async prepare(handle,confirmEnrollment=false){
      try{
        const entry=await vault.take(handle);
        if(entry?.state.step!=='prepare')return denied();
        const result=await mfa.prepare(entry.state,confirmEnrollment);
        if(!['confirm_enrollment','challenge_required'].includes(result?.status))return denied();
        const state={step:result.status==='confirm_enrollment'?'prepare':'challenge',userId:entry.state.userId,
          providerSessionId:entry.state.providerSessionId,...result.session,
          ...(result.status==='challenge_required'?{factorId:result.factorId,challengeId:result.challengeId}:{})};
        const nextHandle=await vault.issue(state,entry.expiresAtMs);
        return {status:result.status,handle:nextHandle,...(result.enrollmentSecret?{enrollmentSecret:result.enrollmentSecret}:{})};
      }catch{return denied();}
    },
    async complete(handle,code){
      try{
        const entry=await vault.take(handle);
        if(entry?.state.step!=='challenge')return denied();
        const result=await mfa.complete(entry.state,code);
        if(result?.status==='retry_challenge') {
          if(result.factorId!==entry.state.factorId || !uuid(result.challengeId) || entry.expiresAtMs<=now()) return denied();
          const handle=await vault.issue({step:'challenge',userId:entry.state.userId,
            providerSessionId:entry.state.providerSessionId,...result.session,
            factorId:result.factorId,challengeId:result.challengeId},entry.expiresAtMs);
          return {status:'challenge_required',handle};
        }
        if(result?.status!=='verified'||result.identity?.userId!==entry.state.userId||
           result.identity.providerSessionId!==entry.state.providerSessionId||
           result.identity.assurance!=='aal2'||result.identity.verifiedTotp!==true||
           entry.expiresAtMs<=now())return denied();
        // Only a verified server-side identity handoff. No role or admin session issued.
        return {status:'verified_internal',identity:result.identity,providerSession:result.session};
      }catch{return denied();}
    }
  });
}
