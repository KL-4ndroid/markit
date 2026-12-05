
import { createHmac, randomUUID } from 'node:crypto';
import { createAccessEnvelope } from './access-envelope.mjs';

const time = value => Number.isSafeInteger(value) && value >= 0;
const generation = value => Number.isInteger(value) && value >= 0 && value < 2147483647;

// A different key derivation for each committed generation prevents a stored
// envelope from being restored at a later generation, even within the same session.
export function createRefreshCredentialCodec({ keys, activeKeyId, now }) {
  const derive = revision => {
    if (!generation(revision)) throw Error('Invalid refresh generation');
    const scoped = new Map([...keys].map(([id,key]) => [id,
      createHmac('sha256',key).update('stallight-admin-refresh:v1:' + revision).digest()]));
    return createAccessEnvelope({keys:scoped,activeKeyId,now});
  };
  return Object.freeze({
    seal(binding, revision, token) {
      return derive(revision).seal({binding,accessToken:token,providerExpiresAtMs:binding.expiresAtMs});
    },
    open(binding, revision, sealed) {
      return derive(revision).open(binding,sealed);
    },
  });
}

/** Store ports must resolve after commit. A claim is destructive if its owner
 * dies: it expires into revocation and can never be handed to a second worker. */
export function createRefreshSessionLifecycle({ claim, complete, revoke, refresh, codec, now }) {
  return async key => {
    const lease = randomUUID();
    let acquired = false;
    try {
      const row = await claim(key,lease);
      if (!row) return null;
      acquired = true;
      const binding = {lifecycleId:row.id,handleDigest:key,userId:row.provider_user_id,
        providerSessionId:row.provider_session_id,issuedAtMs:row.issued_at?.getTime(),expiresAtMs:row.expires_at?.getTime()};
      const revision = row.refresh_generation;
      const sealed = {version:1,keyId:row.key_id,nonce:row.nonce,ciphertext:row.ciphertext,tag:row.tag};
      if (!generation(revision+1) || !time(binding.expiresAtMs) || binding.expiresAtMs <= now()) return null;
      const token = codec.open(binding,revision,sealed);
      if (!token) return null;
      const result = await refresh(token,binding.providerSessionId);
      const verified = result?.identity;
      if (verified?.userId !== binding.userId || verified.providerSessionId !== binding.providerSessionId ||
          verified.assurance !== 'aal2' || verified.sessionTotpVerified !== true ||
          !time(verified.expiresAtMs) || verified.expiresAtMs < binding.expiresAtMs || binding.expiresAtMs <= now() ||
          !result.refreshToken || result.refreshToken === token) return null;
      const next = codec.seal(binding,revision+1,result.refreshToken);
      if (!next || await complete(key,lease,revision,next) !== true) return null;
      acquired = false;
      return binding.expiresAtMs > now() ? {key,verified} : null;
    } catch {
      return null;
    } finally {
      // Revoke only the acquired generation. An ambiguous SQL commit or a
      // competing logout never causes the provider credential to be retried.
      if (acquired) {
        try { await revoke(key); } catch { /* a stuck lease expires into revocation */ }
      }
    }
  };
}
