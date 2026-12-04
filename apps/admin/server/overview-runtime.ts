import 'server-only';
import { createReadBoundary } from '../contracts/read-boundary.mjs';

// Deployment gate: the production identity, quota, aggregate and audit ports
// have not been accepted. Do not read environment variables or accept a request
// switch to enable them. The reviewed integration must replace this wiring.
export const handleOverview = createReadBoundary({
  origin: '',
  resolveIdentity: undefined,
  consumeQuota: undefined,
  readOverview: undefined,
  appendAudit: undefined,
  now: undefined,
});
