import { createAuthTransport } from './auth-transport.mjs';
import { createPendingLoginFlow, createPendingLoginVault } from './pending-login.mjs';

// Compose the existing contracts with explicitly supplied server-owned ports.
// A missing port never falls back to a fixture or in-memory implementation.
export function createAdminAuthRuntime({
  origin, identity, mfa, pendingKey, pendingStore, takeQuota, issueSession, endSession,
  reserveLogout, now,
}) {
  if (![identity?.beginPasswordLogin, mfa?.prepare, mfa?.complete, takeQuota, issueSession,
    endSession, now, pendingStore?.insert, pendingStore?.take].every(port => typeof port === 'function') ||
    !Buffer.isBuffer(pendingKey) || pendingKey.length !== 32) {
    return createAuthTransport({});
  }
  const vault = createPendingLoginVault({ key: pendingKey, store: pendingStore, now });
  const flow = createPendingLoginFlow({ identity, mfa, vault, now });
  return createAuthTransport({ origin, flow, takeQuota, issueSession, endSession, reserveLogout, now });
}
