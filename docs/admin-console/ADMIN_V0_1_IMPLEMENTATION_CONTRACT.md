# V0.1 implementation contract — prepared, not implemented
Start only after V0.0 gates are accepted for intended scope; no live auth/data before security and environment gates. Keep current PR draft. The fixture build passed; separate admin deploy not yet tested.
## A01-01: shell
Independent app-local Webpack build, root shared lockfile, separate admin TS and output. Traditional Chinese, desktop/tablet responsive, keyboard navigation, accessible focus, skip link, neutral loading/unavailable states. Public unauthenticated screen is only login/unavailable; private navigation and content require server guard before rendering. For isolated UI demo, use synthetic layout only; clearly label nonproduction and no customer figures; no real account controls, no browser storage privilege, no real database calls. No links exposing admin inside product app.
## A01-02: identity and sessions
Select dedicated admin identity boundary through ADR after staging review. Invite-only principal enrollment, no self-registration/bootstrap endpoint. Server verifies issuer/audience/signature and current principal/session/MFA; separate host-only secure HttpOnly SameSite cookies, logout/revocation, rate limits, session idle and absolute expiry. Keep provider adapter disabled absent validated configuration. No hardcoded administrator or real secret. Bootstrap and recovery procedure explicit and separately authorized. No production migration yet.
## A01-03: capability and API layer
Finite named capabilities, default deny, role mapping reviewed, no wildcard or product-role inheritance. Require current server membership and grant each request; server derives target scope, strict DTO validation, same-origin/CSRF for mutations, error allowlist and no-store. Route handlers individually guarded, no generic SQL/CRUD. First release read-only until audit and provider gates.
## A01-04: audit and test fixtures
Append-oriented minimal audit event; no customer content or secrets. For future writes require durable intent, idempotency key plus payload digest, atomic mutation and audit where possible; external effects reconciled. Disable high-risk actions. Synthetic test matrix: anonymous; regular user/owner/all staff; forged or stale claims; admin inactive/revoked; MFA incomplete; wrong origin; cross-scope; malformed payload; missing env; failed audit; duplicate action; conflict; expired session. UI guard plus direct server request tests; DB ACL/RLS tests in isolated synthetic environment. Existing complete root Web/mobile CI and scanner required on every executable candidate; verify admin build plus route behavior. No automatic merge or promotion.
## Completion definition
A01-01 can only be accepted as isolated shell when build and synthetic boundary tests pass; full V0.1 requires all A01 tasks, runtime and deployment security evidence; never infer from UI presence or build success. Record source SHA, test scope, result, limitations, rollback/disable path. 

## Synthetic slice update
A01-01 local-only visual shell implemented as a separate design-preview route, unavailable in production, with no real data or account controls. Public root displays unavailable state. CI adds production HTTP smoke for unauthenticated requests and fabricated fixture role inputs. This is not authentication/RBAC implementation or production acceptance. A01-02 onward remains gated.

## A01-02/03 synthetic policy candidate
A pure, non-runtime read-policy contract and matrix tests now exercise the proposed identity, session, role and explicit exact-scope grant rules. It accepts only a future verified server adapter snapshot, not caller-supplied metadata. It is not connected to an API, UI, cookies, database or identity provider. Every mutation, bulk export and private business-data capability is absent from the allowlist. See ADMIN_A01_POLICY_FOUNDATION.md for limits and acceptance. No real-data gate waived.

## Disposable DB rehearsal candidate
A01-04 and identity-storage constraints now have an actual PostgreSQL test candidate isolated in a CI container (not a migration). Read ADMIN_A01_STORAGE_REHEARSAL.md. No production interface, secrets, role grants or cloud environment created. Runtime implementation and deployment gates remain in force.

## Request boundary and parallel SQL candidate
Serial PostgreSQL evidence accepted for f055e2a only. New candidate adds concurrent transaction tests and a dependency-injected, unmounted overview read handler; see ADMIN_A01_REQUEST_BOUNDARY.md. All mutations remain absent; no runtime authentication or actual rate limit/audit adapters implemented. A00 live gates remain open.

## Integration candidate
Unified candidate descends all four prior batches. Actual Next route /api/admin/v1/overview invokes the read boundary through server-only disabled wiring; all calls return unavailable until reviewed provider, quota, data and audit adapters exist. No env/header bypass. Standalone packaging and runtime smoke outside repository with no deployment credentials are required. No public login, real accounts, cloud resources or release authorization. See ADMIN_V0_1_INTEGRATION.md.

## Existing-account identity decision
Owner chose existing Supabase Auth account rather than duplicate password or identity. Bind initial platform enrollment to existing immutable Auth UUID, stored in approved server-side configuration/private principal store; never hardcode the real identifier/email in source. Password delegated to Supabase Auth; separate admin-specific enrollment, TOTP MFA, live provider session checks and separate admin session binding. Provider identity is not a role grant; product tokens alone never authorize admin. New server-only SDK factory and contract candidate are not instantiated by any route. Login, pending-session storage, MFA enrollment/challenge, revocation and deployment still gated.

## MFA and pending-login candidate
Existing-account provider identity contract CI passed. Add provider MFA orchestration, short-lived encrypted pending handoff with atomic take storage port, no credential leakage in intermediate responses. Provider enrollment verification may sign out other shared-account sessions: present explicit warning and obtain confirmation before enrollment. Final verified proof remains internal; no admin session or role automatically granted. No public login route, production identity changes or provider configuration.

## Persistent session candidate
MFA handoff accepted at 69794e8. Actual PostgreSQL adapter integration candidate uses two separate fixture roles, atomic pending delete-returning, expiry cleanup, hashed opaque admin session handles, active principal gate, idle/absolute expiry and revocation. Session maximum capped by verified provider token expiry, no refresh yet. Local touch is not a provider or RBAC authorization; no mounting. See ADMIN_A01_SESSION_STORAGE.md.

## Owner-selected topology
Separate Vercel project sharing repository; existing Supabase Auth and DB with dedicated unexposed private admin schema. Do not use a separate production password or grant product roles. Synthetic CI remains independent; production read-only preflight confirms PostgreSQL 17, so upgrade fixture major for compatibility. Dedicated project created but not deployed or linked; no secrets. Governance owner approval recorded, settings application pending. Free-first, no new paid feature without confirmation. No production schema or bootstrap until staged evidence and security review.
