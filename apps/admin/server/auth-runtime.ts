import 'server-only';
import { createAdminAuthRuntime } from '../contracts/admin-auth-runtime.mjs';

// Fail closed until the reviewed real server adapters are installed.
// No request, environment toggle or synthetic provider enables this route.
export const handleAuth = createAdminAuthRuntime({
  origin: '', identity: undefined, mfa: undefined, pendingKey: undefined, pendingStore: undefined,
  takeQuota: undefined, issueSession: undefined, endSession: undefined, now: undefined, reserveLogout: undefined,
});
