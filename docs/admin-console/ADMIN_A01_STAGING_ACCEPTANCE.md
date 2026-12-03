# A01 staging acceptance and least-privilege review — 2026-12-03

Status: engineering review / isolated acceptance only. A00-04 and A00-08 remain open. No hosted or production changes, credentials, migrations, deploys or merge authorized by this document. Accepted exact source 413afb700e70bfc18fbb8e0692c9edb75a6f696e: Web 47037677840 and PG17 47037677889 passed. Logs prove cross-pool fixed read quota, pre-provider ingress denial, pre-aggregate read denial, end-to-end synthetic login/logout, SQL cancellation, lock timeout and pool recovery. New candidate tests actual idle-transaction and total-transaction termination independently, with rollback and fresh pool recovery; new CI required.

## 1. Resource and environment gates (before any live wiring)

Owner decisions in ADMIN_DEPLOYMENT_DECISION_2026_12_01.md: dedicated Vercel admin project, existing production Supabase with private schema for eventual production, isolated synthetic staging first, free-first, explicit approval for new fees. Existing readback in ADMIN_V0_0_EXIT_REVIEW.md: stallight-admin disconnected Git, all-deployment protection, Node24, root apps/admin, no deployment or env vars; Hobby account. Production Supabase catalog baseline PG17.11, 40 public RLS tables, no admin schema/roles or migration ledger. Those are historical readbacks, not fresh cloud verification.
- Stage S0 locally with a separate synthetic Supabase stack and test identities, not a copy of production. Prefer local/no new cloud cost. Confirm available Docker/CLI, version and required local services; no installation or execution on owner's machine without their involvement.
- S1 hosted staging only after owner confirms suitable commercial plan and cost ceiling; Vercel Hobby is personal/noncommercial. Confirm distinct project/host, no production credentials, no product cron, no auto-deploy or promotion from this branch, all-deployment protection and exact SHA. No paid upgrades, billing changes or Git linking until approved.
- S2 production only after independent security acceptance, legacy advisor disposition, approved reviewed SQL with exact target and fingerprints, staged rollback/disable drill, and release approval. No generic replay of historical migrations or migration ledger repair.

## 2. Proposed least-privilege matrix (not deployed grants)

Use stallight_admin_private, not exposed by PostgREST/Data API. Separate NOLOGIN object owners, runtime connection identities without owner/CREATEROLE/BYPASSRLS/replication privileges, no membership allowing escalation, restricted search_path, explicit schema and column/function grants, revoke default PUBLIC EXECUTE. RLS is defense in depth; verify effective grants and inherited memberships, not just policy names. No postgres/service_role reuse in runtime, no browser privileged credentials, no client-selected SQL/role. Invoker functions by default. Never use a broad definer function to fix a grant error.

| Port | Minimum proposed scope | Explicit denial / evidence needed |
|---|---|---|
| pending MFA | encrypted pending insert/take/delete, bounded expiry cleanup | no session issue, RBAC mutation, access envelope or audit read |
| lifecycle issue/revoke | fixed session/envelope/audit transaction; revoke-only update | no plaintext credential read; immutable binding, no generic DML |
| access reader | eligible session/link/principal and sealed envelope projection | no writes, expired/revoked row inaccessible, no refresh token |
| access cleanup | expired envelope ID/time and bounded delete | no ciphertext or active delete |
| RBAC reader | current membership, assignment/catalog/scope grants | no role mutation, no provider secret, no product table read |
| overview activity | current authorized read touch plus append-only audit | no arbitrary session updates, audit modification or credential read |
| auth quota / read quota | separate fixed bucket consumption only | no generic reset/config writes, no cross-table access |
| reserve lookup | boolean actionable local handle | no token, encrypted content, role grants or unbounded lookup |
| provider evidence | minimal current session/user/factor state for exact enrolled identity | no auth.users password/hash, refresh token, secret metadata, MFA secret or arbitrary identity enumeration |
| business aggregate | four explicitly defined aggregate fields | no member-level data, product writes or access to unrelated tables |
| maintenance | separately approved offline principal/link/grant administration and audit retention | no runtime inheritance; immutable/revoked sessions cannot revive |

Fixture writers currently have direct table/column mutation privileges, operate via postgres + SET LOCAL ROLE, and include synthetic broad read grants. These are NOT production-ready. Design narrow fixed operations and separate connection credentials in staging; check role ownership/default ACLs, function EXECUTE, schema usage, views, RLS policies, trigger/constraint paths, RPC exposure and denial probes. Prove product anon/authenticated and unrelated roles cannot access the private schema, functions or credential data. Review proposed provider read port specifically; do not add auth schema grants or SECURITY DEFINER shortcut now.

## 3. Provider and ingress acceptance (S0/S1)

Use locked Supabase SDK, explicit provider HTTPS origin and bounded fetch; test actual SDK flows, verified claims and getUser, exact enrolled UUID/email, same session_id, verified TOTP and AAL2. A row in auth.sessions alone is insufficient: provider timebox/inactivity are evaluated on refresh, and access JWT can remain valid after signout. Need authoritative, supported, least-privilege observation of current user/session/factor and relevant settings, with explicit freshness and failure behavior. If no safe provider mechanism is proven, keep route 503 and stop. Do not modify shared product Auth settings to make the tests pass. Explicit enrollment consent and independent test user; preserve other product sessions on local logout.
Ingress: prove actual server/edge provenance on protected host; deny direct origin bypass and spoofed client headers. Vercel protection is not admin RBAC. Confirm bounded admission before provider/DB, distinct pools/quotas across instances and reserve lookup/revoke constraints; no request-derived trusted lane. Test outage, global bucket exhaustion and reserve replay/concurrency. No guarantee of availability under total outage.
Access-only envelope after MFA, no automatic refresh. Independently managed key source, rotation, key retirement, bounded cleanup and backup/WAL retention. Validate actual provider lifetime and local expiry, no secrets in logs, browser storage, URLs, artifacts or repo. Separate real SDK tests from mock evidence.

## 4. Acceptance checklist and stop criteria

| Gate | Evidence required | Status |
|---|---|---|
| STG-01 exact isolated source | all four CI jobs + denial smoke, exact commit | previous baseline pass; candidate pending |
| STG-02 least privilege | catalog effective privileges, role membership, default ACL, Data API negative tests | pending |
| STG-03 actual SDK/provider | password, verified factor + enrollment, invalid/expired/revoked session, token mismatch, factor removal, live failure, reauth | pending |
| STG-04 durable lifecycle | atomic issue/audit, revoke/deletion, disabled account, rollback, key retirement, expiry cleanup | fixture pass; staging pending |
| STG-05 resource limits | actual fetch abort, lock/statement/pool, idle/total transaction termination, multi-instance admission/load | partial fixture pass; new timeout candidate pending |
| STG-06 browser | desktop + 390px viewport; keyboard, correct focus, no token leakage; login/MFA/logout/expired retry, CSRF, cookies | pending |
| STG-07 hosted isolation | exact target, protected deployment, no prod credentials/product cron, no unintended deployment | pending; cost approval |
| STG-08 operations | safe disable/revoke, audit/alert redaction, pool recovery, restoration without reviving revoked sessions | pending |
| STG-09 legacy security | review 5 definer views, 9 anon/51 authenticated definer functions, 3 search-path, 1 leaked-password and informational findings from historical Advisor; record actual current disposition | pending |
| STG-10 release | independent reviewer, owner authorization, cost and target, new exact SHA and rollback plan | pending |

Failure: stop advancement, preserve draft PR, do not relax checks, keep routes fail-closed. In staging disable access, revoke local sessions and discard encrypted credentials atomically, roll back only to an approved disabled build, inspect redacted audit and counters, re-run exact tests. No destructive rollback of shared product tables or auth history. For future production, forward recovery only on reviewed admin-specific objects; separately authorize all write operations.

## 5. Next bounded task

After exact CI, prepare S0 local synthetic environment configuration and actual SDK negative test harness, review provider evidence feasibility before any real login. Stop at environment availability or cost gate; do not create cloud resources or request real credentials. V0.0/A01 remain open. Sources: https://supabase.com/docs/guides/auth/sessions ; https://supabase.com/docs/guides/auth/signout ; https://supabase.com/docs/guides/database/connection-management ; https://vercel.com/docs/plans/hobby ; https://vercel.com/docs/deployment-protection ; https://www.postgresql.org/docs/17/runtime-config-client.html ; https://www.postgresql.org/docs/17/errcodes-appendix.html . Supabase changelog.md access was unavailable; check relevant changes before actual SDK implementation.
