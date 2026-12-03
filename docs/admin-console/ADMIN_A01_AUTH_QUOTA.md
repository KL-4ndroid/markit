# A01-02 — persistent login quota rehearsal

Status: local implementation candidate, not production ready. Remote baseline
`f1e2e314598d3c13f2caabba40a4902f956f4f8b`, PR #18 remains draft.
Apply the Codex docs handoff separately, then `STALLIGHT_ADMIN_LOGIN_PREVIEW.patch`,
`STALLIGHT_ADMIN_AUTH_TRANSPORT.patch`, and `STALLIGHT_ADMIN_AUTH_QUOTA.patch` in
that order (or the cumulative three-code-slice patch instead of those three).
No branch push, hosted deployment, production database operation or real account
change is performed in this batch. Owner-approved cost constraints remain.

## Policy and data minimization

This is a PostgreSQL 17 disposable fixture for the current one-enrolled-admin
architecture. `createFixtureAuthQuota(query)` supplies the existing
`createAuthTransport` `takeQuota` contract. The role-bound query port must
commit before returning success. The adapter never inspects the Request, headers,
IP, account email, password, OTP or provider credentials. Existing server-derived
account/pending digest values are shape-checked and discarded before SQL. No
identifier, digest or attempt history is persisted by this fixture. All submitted
account identifiers share one password counter; all pending handles (including
rotations and missing pending handles) share one MFA counter. This prevents a
fresh identifier from starting a fresh quota and avoids unbounded cardinality.
A separate logout counter avoids consuming the password/MFA budgets.

| Counter | Maximum | Window | Scope |
|---|---:|---:|---|
| ingress | 60 | 60 seconds | all structurally eligible auth HTTP requests |
| password | 5 | 600 seconds | all begin requests in singleton admin design |
| mfa | 15 | 600 seconds | all prepare/complete requests, across handles |
| logout | 15 | 60 seconds | all logout requests |

These are conservative rehearsal defaults selected for a single administrator,
not approved production tuning. Window is anchored to the first successful
consumption, not a strict rolling window; requests near adjacent boundaries
can form bursts. The four preseeded rows are the entire quota table; the primary
key and exact policy constraint preclude extra bucket names. An expired row's
old count and start time are overwritten on next use (lazy expiry). No per-user
history, arbitrary key rows, periodic deletion job or cloud cron is needed for
this bounded fixture. Production retention and monitoring still require review.

## Storage semantics

`auth-quota-fixture.sql` creates only `admin_fixture.auth_quota_buckets` in the
existing disposable PostgreSQL container. RLS enabled; dedicated NOLOGIN role
`fixture_quota_store` has SELECT and UPDATE on count/time columns only. No
INSERT, DELETE, TRUNCATE or modification of configured limits, no access to
pending/session stores, no public or product-user access. This is a trusted
fixture role; it can directly change counter columns and is not a final
least-privilege production DB role design.

One parameterized UPDATE with a returning CTE consumes a quota slot only when
the existing window has capacity or has expired. PostgreSQL row-level update
serialization is used under READ COMMITTED; the query uses database
statement time, not a client clock. Clock regression denies instead of resetting.
The adapter returns true only after a committed positive result, false on
exhaustion, null for absent/malformed result or query failure. Auth transport
maps false to 429, null/error to 503, before invoking the provider. No memory
fallback. Ingress and action checks are separate committed operations; an
attempt rejected by action quota still consumes ingress budget by design.

## Acceptance evidence

Local Node 22.16.0 in the reconstructed source subset: 24 new quota contract
cases, 40 transport cases, four login preview cases (68/68), Node syntax check
of the new PostgreSQL integration script and isolation scanner self-test passed.
No full repository dependency install, Node 24 build, live provider or database
run in this environment. Local tests use injected query ports and do not establish
SQL correctness or actual concurrent transaction behavior.

CI `admin-storage-rehearsal.yml` now installs the new fixture after the existing
schema/session tests, runs the actual pg integration through two pools over the
network-disabled container's Unix socket, and asserts:

- exactly 5 accepted out of 24 simultaneous password contenders, and 15 out of
  32 simultaneous MFA contenders, including differing digests across pools;
- expired windows reset to one, future clock/window denies, separate buckets;
- four rows only, RLS, no privilege escalation, no unauthorized table access;
- HTTP transport connected to actual DB quota and synthetic provider: exactly
  5 provider calls and 7 HTTP 429 responses for 12 begin requests;
- missing quota row is unavailable (null), no provider access on port failure.

The CI assertions are newly authored, not yet executed. Run both original CI
workflows on the eventual combined exact SHA. The scanner/smoke still enforce
unavailable root, disabled auth and overview routes, production preview denial,
no fixture source in the standalone package, and no Admin leakage into Web/mobile.
The deployed auth runtime is untouched and remains explicitly disabled.

## Required next work / limitations

- Shared singleton buckets deliberately limit all users together; they can cause
  denial of service against the one administrator. Global ingress exhaustion also
  blocks logout in the current transport. Before activation, design trusted
  ingress provenance and upstream limits, a bounded privacy-preserving per-source
  budget, capacity reserved for authenticated revocation, safe lockout recovery
  and abuse telemetry. Do not trust caller-selected forwarded IP headers. Any
  expansion to multiple administrators requires stable private principal scope.
- Confirm policy values with owner and actual provider constraints. Hosted proxy,
  transaction pooling, connection timeouts, retry/idempotency and clock behavior
  need acceptance. No production role may freely reset its own quota; require
  a reviewed narrower operation boundary and negative tests before live wiring.
- Continue persistent RBAC, current live provider session checks, independent
  admin session/atomic audit, credential lifecycle, actual browser CSRF/cookies,
  and the A00-04/A00-08 gates. The current fixture is not a Supabase migration.
  Do not install it in production, enable login, or grant a real admin role.
