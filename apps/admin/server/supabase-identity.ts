import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { createProviderMfa } from '../contracts/provider-mfa.mjs';
import { createProviderIdentity } from '../contracts/provider-identity.mjs';

type LiveSession = { userId: string; providerSessionId: string; active: boolean; verifiedTotp: boolean; checkedAtMs: number };
type IdentityConfig = {
  origin: string;
  publishableKey: string;
  enrolledEmail: string;
  enrolledUserId: string;
  checkLiveSession: (input: { userId: string; providerSessionId: string }) => Promise<LiveSession | null>;
};

// Not instantiated by any route until the approved staging/provider gates pass.
// Never accept service_role keys or reuse the product app's client/storage.
export function makeSupabaseAdminIdentity(config: IdentityConfig) {
  if (!config.publishableKey.startsWith('sb_publishable_')) throw new Error('Admin identity unavailable');
  const createAuth = () => createClient(config.origin, config.publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  }).auth;
  const identity = createProviderIdentity({
    origin: config.origin,
    enrolledEmail: config.enrolledEmail,
    enrolledUserId: config.enrolledUserId,
    checkLiveSession: config.checkLiveSession,
    now: Date.now,
    createAuth,
  });
  return { identity, mfa: createProviderMfa({ createAuth, identity }) };
}
