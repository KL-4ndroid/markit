# Admin security model v0.1 — design candidate, not implemented
## Trust boundaries
Separate platform admin principal from owner/staff/product plan. Separate origin and host-only secure HttpOnly SameSite session cookies (no cross-domain parent cookie), CSRF/origin validation for mutations, independent auth/session audience and revocation. Existing Supabase Auth may be reused only with a server-verified dedicated admin allowlist and fresh MFA; no user_metadata claims, plan_code, owner_id, email domain, frontend state or stale JWT role as authority. Admin login invite-only; bootstrap documented via one-time operator procedure, no hardcoded email/password, no publicly callable role grant. Default reject absent/inconsistent policy. Fresh MFA for privileged actions, proposed idle 30 min / max 8h to be validated.
## Capability matrix (proposed)
super_admin: manage admin roles/security; ops: minimal account/beta/announcement; finance: pricing draft and ledger summaries; product: aggregate analytics/approved feature rollouts; support: assigned tickets/minimal account; developer: sanitized health and release metadata; analyst: aggregate read. Define explicit capabilities e.g. member.read_minimal, billing.read_summary, price.draft, price.approve, release.operational, support.assigned, governance.read_status, audit.read, admin.roles.manage. No wildcard privilege or generic SQL; super_admin cannot bypass ledger immutability, deletion release or product gates. Initial single operator: irreversible/high-risk actions disabled until reviewed; do not fake dual approval.
## Data boundaries
| Class | Allowed |
|---|---|
| Account identity | minimal masked metadata, exact lookup only when authorized; no bulk export by default |
| Billing | owner-linked subscription summary, price version, provider event outcome; no JWS/token/credentials |
| Product telemetry | allowlisted pseudonymous actor/owner correlation only after privacy review; no amounts, product names, notes, photos, customer data |
| Operational logs | existing non-identifying schema; never join to personal identity |
| Sales/expenses/products/private journals/photos | deny by default, including support and super_admin generic read |
| Governance | request state/reason and counts only, no raw object keys or bypass |
## Threats and mitigations
T01 public/user/staff admin API access → deny at server and DB, matrix tests including revoked roles.
T02 IDOR / cross-owner lookup → server derives scope, validates IDs, explicit column allowlist, pagination caps; test mismatched actor/target.
T03 leaked service_role / browser bundle → restricted server-only DB role or reviewed narrowly scoped RPCs; never NEXT_PUBLIC secrets; build artifact scan; no broad service role shortcut.
T04 CSRF/replay → exact origin, anti-CSRF, unique actor/action/idempotency key, payload hash, expiry, transaction and retry-safe receipt.
T05 role/session stale → check active server allowlist and MFA every sensitive request, immediate server deny, revoke sessions; test old cookie.
T06 ledger tampering → immutable provider facts, append audit, no generic update/delete; admin grants separated from billing and promotion; disable until reviewed write API.
T07 unsafe flags → allowlist only, server hard deny system safety keys; default stable prior state, no bypass via client request.
T08 exfiltration/logging → minimal DTOs, no raw upstream exceptions/secrets, export deny by default, approved retention and rate limits.
T09 unsafe deletion → existing workflow/gates only; no override of upload leases, unknown provider outcomes, retained records, or pending 096/097 status.
T10 audit loss → atomic mutation + audit/outbox where supported; fail closed on required audit write; provider call lifecycle uses durable request before external effect and reconciliation; no plaintext sensitive payloads.
T11 deployment drift → staging/production separated, commit-specific tests, no automatic promotion, server-only admin bundle isolation.
## SQL/API implementation constraints
New private schemas unexposed, explicit grants/default privileges and RLS defense in depth. Review exposed views and routines, SECURITY INVOKER preferred; SECURITY DEFINER only reviewed isolated and least privilege with fixed search_path and explicit authorization/grants. No direct client access to admin or ledger tables. Every API uses auth, current RBAC, validation, rate limit, explicit DTO; no generic CRUD over arbitrary tables. No auth or sensitive data in cache, URLs or analytics. Audit records append-only from application, access restricted, retention and exceptional purge documented; do not claim cryptographic immutability against DB administrators.
## Action levels
L0 aggregate read; L1 routine limited write; L2 publish preview/reason/confirm; L3 step-up and idempotent audit; L4 disable until safety gate + approval and recovery evidence. Rollback cannot erase valid user transactions. Privacy retention proposed, not approved legal policy.

## Engineering review against live baseline (2026-12-01)
Existing 5 security-definer views and executable definer routines are legacy product boundaries, not admin interfaces. No generic DB role, no service_role in the admin browser, and no import of existing product proxy as substitute for admin auth. Separate admin origin, current server authorization and default deny; test against all product roles and anonymous users. Build artifact isolation is verified but not equivalent to runtime security. No remote migration until exact catalog/ACL preflight and independent synthetic validation, especially because migration ledger absent. Existing security findings tracked in ADMIN_V0_0_EXIT_REVIEW.md; do not globally revoke grants or alter view security without caller-equivalence evidence. Initial V0.1 local shell may contain no live data or real auth secrets; admin principal storage, integration, and production activation require separately reviewed evidence. No real user rows in fixtures. The security model is reviewed as a design, not runtime certified.
