import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { createProviderMfa } from '../contracts/provider-mfa.mjs';
import { createProviderIdentity } from '../contracts/provider-identity.mjs';
import { createBoundedProviderFetch, oneShotProviderRefresh } from '../contracts/bounded-provider-fetch.mjs';

type LiveSession = {
  userId: string;
  providerSessionId: string;
  active: boolean;
  sessionAssurance: 'aal1' | 'aal2';
  /** The account has a verified TOTP for the pending login flow. */
  verifiedTotp: boolean;
  /** This specific current session is bound to a TOTP that remains verified. */
  sessionTotpVerified: boolean;
  checkedAtMs: number;
};
type IdentityConfig = {
  origin: string;
  publishableKey: string;
  enrolledEmail: string;
  enrolledUserId: string;
  refreshMode?: boolean;
  checkLiveSession: (input: { userId: string; providerSessionId: string }) => Promise<LiveSession | null>;
};

// Only the gated server runtime composes this factory in the product.
// Never accept service_role keys or reuse the product app's client/storage.
export function makeSupabaseAdminIdentity(config: IdentityConfig) {
  if (!config.publishableKey.startsWith('sb_publishable_')) throw new Error('Admin identity unavailable');
  // TOTP enrollment includes the provider QR representation. Only the setup key reaches the browser.
  const fetchProvider = createBoundedProviderFetch({ origin: config.origin, enrollmentMaxBytes: 1048576 });
  const createAuth = () => createClient(config.origin, config.publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { fetch: config.refreshMode ? oneShotProviderRefresh(fetchProvider) : fetchProvider },
  }).auth;
  const identity = createProviderIdentity({
    origin: config.origin,
    enrolledEmail: config.enrolledEmail,
    enrolledUserId: config.enrolledUserId,
    checkLiveSession: config.checkLiveSession,
    refreshMode: config.refreshMode ?? false,
    now: Date.now,
    createAuth,
  });
  return { identity, mfa: createProviderMfa({ createAuth, identity }) };
}
