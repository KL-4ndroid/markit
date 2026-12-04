# A01-02 / A01-04 — mapped session lifecycle and audit rehearsal

Status: implemented candidate, local Node contract tests passed, PostgreSQL 17
integration and complete build pending. Fifth local slice atop the four-slice
patch against PR #18 `f1e2e314598d3c13f2caabba40a4902f956f4f8b`. No GitHub
push, deployment, Supabase mutation, real account or added fee. Codex's three
handoff documents remain a separate verified patch. A00-04 and A00-08 open.

## Scope and design

- `createFixtureSessionLifecycle` exposes the existing transport's internal
  issueSession/endSession ports. A fresh independently verified provider
  identity must match the MFA proof's user and provider session; both must
  have AAL2, verified TOTP and unexpired evidence. The verification port
  is synthetic here; a real provider adapter is still required.
- Issue resolves the provider UUID through `admin_identity_links` to the
  distinct active principal and requires at least one current role assignment
  with an explicit catalog-matching, current scoped grant. It generates a new
  random opaque handle (SHA-256 digest stored) and independent lifecycle UUID.
  Expiry is capped by both provider proofs and eight hours. A unique partial
  index permits only one newly managed session per provider session, even
  after revocation; duplicates deny, and a fresh provider login is required.
- `admin_lifecycle_audit` records the internal lifecycle UUID, principal UUID,
  event type issued/revoked and timestamp. No raw handles, email, password,
  MFA code, provider token or product data. Invoker-only triggers append
  audit within the same transaction as session creation/revocation. Any audit
  failure rolls back the transaction. The writer cannot read/update/delete
  audit rows; the older fixture session role loses its insert/update privileges
  only AFTER its independent tests finish. No production grants are changed.
- Local logout revokes a managed admin session and discards the presented
  pending handle in one committed query. Missing or already revoked state
  is idempotent. Session revocation never signs out the product account.
  Pending discard without a session is not a session-audit event. The writer
  can select only pending handle digests, not encrypted provider data.
- Fixture owner maintenance: disabling an active principal or revoking an
  identity link irrevocably revokes its existing sessions, including earlier
  fixture rows; managed session revocations are audited. Identity link cannot
  be un-revoked or reassigned; session identity/expiry and existing revocation
  immutable. Reactivation needs fresh issuance. SERIALIZABLE transactions
  required for managed lifecycle changes, disable and link revoke; the query
  port returns only committed results. On serialization failure, deny; owner
  maintenance can retry in a fresh transaction. No production administration
  endpoint or real grant-management operation is implemented.

## Evidence and remaining constraints

Local Node 22.16: 31 additional tests; 144 total new-slice tests passed.
Node syntax checks and isolation scanner self-test passed. Actual CI installs
new fixture SQL only after all older SQL/RBAC tests. New isolated two-pool
integration exercises absent grants, eight parallel same-provider issuers,
committed audit, failure to append audit causing issue and logout rollback,
logout with pending discard, HTTP completion/logout with synthetic provider,
disable/issue race, reactivation, irrevocable link revoke, and privilege
isolation. These PostgreSQL tests are authored, not executed locally (no
PostgreSQL/Docker). Test against PostgreSQL 17 before acceptance. Verify full
Node 24 lint/tests/build, Web/mobile/admin isolation and Standalone runtime.

The SQL roles are trusted fixture roles with broad internal SELECT and narrow
write privileges, not a reviewed production access model; e.g. the writer can
append audit directly or discard pending rows if misused. Do not expose generic
SQL or reuse shared production credentials. The owner can still change fixture
roles/grants; production maintenance must enforce monotonic revocation and
serializable coordination. Older sessions with NULL lifecycle_id exist only for
prior fixture tests; do not migrate or issue them in production. Review one
issue per provider session retention/re-login policy and bounded audit growth.

The new session reader still does not renew idle activity. Next step: integrate
fresh provider verification, managed session lookup/touch and audit of reads
with the current-grants reader and same-session recheck. Address authorization
and disclosure race with a reviewed transaction/locking policy, current Auth
session/factor state, key management, rate limits including reserved safe
revocation when shared login quota is exhausted, and failure recovery. The
current transport's ingress quota may block logout; do not claim this resolved.
No real credentials, Auth reconfiguration, real admin grant, schema migration,
production or hosted deployment. A00-08 and A01-02/03/04 remain in progress.
