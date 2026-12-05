const time = value => Number.isSafeInteger(value) && value >= 0;

export const ADMIN_ABSOLUTE_SESSION_MS = 60 * 60 * 1000;
export const ADMIN_IDLE_SESSION_MS = 30 * 60 * 1000;
// Candidate for isolated acceptance. Production write policy must approve this window.
export const ADMIN_WRITE_MFA_MS = 5 * 60 * 1000;

export function adminExpiry(now, ...providerExpiries) {
  if (!time(now) || !time(now + ADMIN_ABSOLUTE_SESSION_MS) ||
      providerExpiries.length === 0 || !providerExpiries.every(expiry => time(expiry) && expiry > now)) return null;
  return Math.min(now + ADMIN_ABSOLUTE_SESSION_MS, ...providerExpiries);
}

export function adminSessionCurrent({ issuedAtMs, lastSeenAtMs, expiresAtMs }, now) {
  return [issuedAtMs, lastSeenAtMs, expiresAtMs, now].every(time) &&
    issuedAtMs <= lastSeenAtMs && lastSeenAtMs <= now &&
    now < expiresAtMs && expiresAtMs - issuedAtMs <= ADMIN_ABSOLUTE_SESSION_MS &&
    now - lastSeenAtMs < ADMIN_IDLE_SESSION_MS;
}

export function hasRecentAdminWriteMfa(identity, now) {
  return identity?.assurance === 'aal2' && identity.sessionTotpVerified === true &&
    time(now) && time(identity.totpAtMs) && identity.totpAtMs <= now &&
    time(identity.expiresAtMs) && identity.expiresAtMs > now && now - identity.totpAtMs < ADMIN_WRITE_MFA_MS;
}
