import 'server-only';
import { createAuthTransport } from '../contracts/auth-transport.mjs';

// Fail closed until the reviewed real server adapters are installed.
// No request, environment toggle or synthetic provider enables this route.
export const handleAuth = createAuthTransport({
  origin: '', flow: undefined, takeQuota: undefined,
  issueSession: undefined, endSession: undefined, now: undefined, reserveLogout: undefined,
});
