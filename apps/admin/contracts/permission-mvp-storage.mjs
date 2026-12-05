import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { createAccessEnvelope } from './access-envelope.mjs';
import { createAdminAuthRuntime } from './admin-auth-runtime.mjs';
import { createRefreshCredentialCodec, createRefreshSessionLifecycle } from './refresh-session-lifecycle.mjs';
import { adminExpiry, hasRecentAdminWriteMfa } from './admin-session-policy.mjs';

const prefix = 'stallight_admin_private.';
const digest = value => createHash('sha256').update(value).digest('hex');
const handle = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(value);
const one = result => result?.rowCount === 1 && result.rows?.length === 1 ? result.rows[0] : null;
const timestamp = value => value instanceof Date ? value.getTime() : NaN;
const auditError = () => { throw new Error('Admin database operation unavailable'); };

function call(query, operation, args) {
  const parameters = args.map((_, index) => '$' + (index + 1)).join(',');
  return query(`SELECT * FROM ${prefix}${operation}(${parameters})`, args);
}

const authBuckets = { ingress:'ingress', account:'password', pending:'mfa', logout:'logout' };

/** Composition for the reviewed private schema. No secrets, connections or policy
 * defaults are discovered here. Supply separate role-bound server query ports. */
export function createPermissionMvpStorage({ origin, identity, mfa, pendingKey, accessKeys, activeKeyId,
  sessionQuery, quotaQuery, lookupQuery, proQuery, now = Date.now }) {
  if (![sessionQuery, quotaQuery, lookupQuery, proQuery].every(query => typeof query === 'function') ||
      typeof identity?.verifyMfaSession !== 'function') throw new Error('Admin storage unavailable');
  const envelope = createAccessEnvelope({keys:accessKeys,activeKeyId,now});
  const session = (operation, args) => call(sessionQuery,operation,args);
  const quota = async bucket => {
    const row = one(await call(quotaQuery,'capture_admin_quota',[bucket]));
    return typeof row?.capture_admin_quota === 'boolean' ? row.capture_admin_quota : null;
  };
  const pendingStore = {
    async insert(key,row) {
      return one(await session('store_admin_pending',[key,row.expiresAtMs,row.nonce,row.ciphertext,row.tag]))?.store_admin_pending === true;
    },
    async take(key) {
      const row = one(await session('consume_admin_pending',[key]));
      return row ? {expiresAtMs:Number(row.expires_at_ms),nonce:row.nonce,ciphertext:row.ciphertext,tag:row.tag} : null;
    },
  };
  const refresh = typeof identity.refreshMfaSession === 'function' ? identity.refreshMfaSession : null;
  const refreshCodec = refresh && createRefreshCredentialCodec({keys:accessKeys,activeKeyId,now});
  const openRefreshed = refresh && createRefreshSessionLifecycle({now,refresh,codec:refreshCodec,
    claim:async (key,lease) => one(await session('claim_admin_refresh',[key,lease])),
    complete:async (key,lease,revision,sealed) =>
      one(await session('complete_admin_refresh',[key,lease,revision,sealed.keyId,sealed.nonce,sealed.ciphertext,sealed.tag]))?.complete_admin_refresh,
    revoke:key => session('end_admin_session',[key,null]),
  });
  const live = async (secret) => {
    if (!handle(secret)) return null;
    const key = digest(secret);
    if (openRefreshed) return openRefreshed(key);
    const row = one(await session('load_admin_session',[key]));
    if (!row) return null;
    const binding = {lifecycleId:row.id,handleDigest:key,userId:row.provider_user_id,
      providerSessionId:row.provider_session_id,issuedAtMs:timestamp(row.issued_at),expiresAtMs:timestamp(row.expires_at)};
    const token = envelope.open(binding,{version:1,keyId:row.key_id,nonce:row.nonce,ciphertext:row.ciphertext,tag:row.tag});
    if (!token) return null;
    const verified = await identity.verifyMfaSession(token,row.provider_session_id);
    return verified?.userId === row.provider_user_id && verified.providerSessionId === row.provider_session_id &&
      binding.expiresAtMs > now() && binding.expiresAtMs <= verified.expiresAtMs
      ? {key,verified} : null;
  };
  const auth = createAdminAuthRuntime({
    origin,identity,mfa,pendingKey,pendingStore,now,reserveLogout:undefined,
    takeQuota:({kind}) => Object.hasOwn(authBuckets,kind) ? quota(authBuckets[kind]) : null,
    async issueSession(proof) {
      if (proof?.status !== 'verified_internal' || !proof.identity || typeof proof.providerSession?.accessToken !== 'string') return null;
      const token = proof.providerSession.accessToken;
      const rotated = refresh ? await refresh(proof.providerSession.refreshToken,proof.identity.providerSessionId) : null;
      const current = refresh ? rotated?.identity : await identity.verifyMfaSession(token,proof.identity.providerSessionId);
      const issuedAtMs = now();
      if (!current || current.userId !== proof.identity.userId || current.providerSessionId !== proof.identity.providerSessionId) return null;
      const expiresAtMs = adminExpiry(issuedAtMs,current.expiresAtMs,proof.identity.expiresAtMs);
      if (expiresAtMs === null) return null;
      const secret = randomBytes(32).toString('base64url');
      const binding = {lifecycleId:randomUUID(),handleDigest:digest(secret),userId:current.userId,
        providerSessionId:current.providerSessionId,issuedAtMs,expiresAtMs};
      const sealed = refreshCodec ? refreshCodec.seal(binding,0,rotated.refreshToken)
        : envelope.seal({binding,accessToken:token,providerExpiresAtMs:current.expiresAtMs});
      if (!sealed) return null;
      const wrote = one(await session('issue_admin_session',[binding.lifecycleId,binding.handleDigest,binding.userId,
        binding.providerSessionId,new Date(issuedAtMs),new Date(expiresAtMs),sealed.keyId,sealed.nonce,sealed.ciphertext,sealed.tag,Boolean(refresh)]));
      return wrote?.issue_admin_session === true && expiresAtMs > now() ? {handle:secret,expiresAtMs} : null;
    },
    async endSession({sessionHandle,pendingHandle}) {
      const args = [sessionHandle,pendingHandle].map(secret => secret ? digest(secret) : null);
      return one(await session('end_admin_session',args))?.end_admin_session === true;
    },
  });
  const argsFor = ({key,verified}) => [key,verified.userId,verified.providerSessionId];
  const authorize = async secret => {
    const evidence = await live(secret);
    if (!evidence) return null;
    const result = await session('current_admin_grants',argsFor(evidence));
    if (!result?.rows?.length || evidence.verified.expiresAtMs <= now()) return null;
    return {identity:evidence.verified,rows:result.rows};
  };
  const operation = async (secret, bucket, perform, recentMfa = false) => {
    const evidence = await live(secret);
    if (!evidence || (recentMfa && !hasRecentAdminWriteMfa(evidence.verified,now()))) return null;
    const allowed = await quota(bucket);
    if (allowed === false) return {limited:true};
    if (allowed !== true) return auditError();
    const result = await perform(argsFor(evidence), evidence.verified.totpAtMs);
    return result;
  };
  return Object.freeze({
    auth,authorize,
    async directoryAvailable() {
      return one(await lookupQuery("SELECT to_regprocedure('stallight_admin_private.list_admin_members(text,uuid,uuid,text,integer)') IS NOT NULL AS ready"))?.ready === true;
    },
    listMembers(secret,query,pageIndex) {
      if (typeof query!=='string' || query.length>254 || !Number.isInteger(pageIndex) || pageIndex<0 || pageIndex>100000) return null;
      return operation(secret,'member_read',async args=>one(await call(lookupQuery,'list_admin_members',[...args,query,pageIndex])));
    },
    read(secret,owner) {
      if (!uuid(owner)) return null;
      return operation(secret,'member_read',async args => one(await call(lookupQuery,'read_exact_admin_member',[...args,owner])));
    },
    audit(secret,owner) {
      if (!uuid(owner)) return null;
      return operation(secret,'member_read',async args => (await call(proQuery,'read_admin_pro_audit',[...args,owner])).rows);
    },
    async planAvailable() {
      const row=one(await proQuery("SELECT to_regprocedure('stallight_admin_private.preview_admin_plan(text,uuid,uuid,uuid,text,bigint,timestamptz,text)') IS NOT NULL AND to_regprocedure('stallight_admin_private.confirm_admin_plan(text,uuid,uuid,uuid,bigint)') IS NOT NULL AND to_regprocedure('stallight_admin_private.read_admin_plan_audit(text,uuid,uuid,uuid)') IS NOT NULL AS ready"));
      return row?.ready === true;
    },
    auditPlan(secret,owner) {
      if (!uuid(owner)) return null;
      return operation(secret,'member_read',async args => (await call(proQuery,'read_admin_plan_audit',[...args,owner])).rows);
    },
    previewPlan(secret,{owner,target,expiresAt,reason}) {
      if (!uuid(owner) || !['free','pro','team'].includes(target)) return null;
      return operation(secret,'member_write',async (args,mfaAt) =>
        one(await call(proQuery,'preview_admin_plan',[...args,owner,target,mfaAt,expiresAt,reason])),true);
    },
    confirmPlan(secret,previewRef) {
      if (!uuid(previewRef)) return null;
      return operation(secret,'member_write',async (args,mfaAt) =>
        one(await call(proQuery,'confirm_admin_plan',[...args,previewRef,mfaAt]))?.confirm_admin_plan ?? null,true);
    },
    preview(secret,{owner,action,expiresAt,reason}) {
      if (!uuid(owner) || !['grant','revoke'].includes(action)) return null;
      return operation(secret,'member_write',async (args, mfaAt) =>
        one(await call(proQuery,'preview_admin_pro',[...args,owner,action,mfaAt,expiresAt,reason])),true);
    },
    confirm(secret,previewRef) {
      if (!uuid(previewRef)) return null;
      return operation(secret,'member_write',async (args,mfaAt) =>
        one(await call(proQuery,'confirm_admin_pro',[...args,previewRef,mfaAt]))?.confirm_admin_pro ?? null,true);
    },
  });
}
