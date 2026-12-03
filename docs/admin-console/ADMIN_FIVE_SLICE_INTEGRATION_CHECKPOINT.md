# Five-slice admin integration checkpoint

Status: Testing. No release, cloud deployment, migration or production account changes.

Parent branch baseline: b06b6f6eb84fec6f2508eebf4150bbbf745af518. Previous exact accepted source baseline f1e2e314598d3c13f2caabba40a4902f956f4f8b; main remains 8cfba5226b51776f0e292df9d9e3f24571c33d44 and protected. Root vercel.json keeps the existing cron and disables Git automatic deployments only for codex/admin-v0-1-integration. Guard commit produced zero matching Vercel deployments at readback. Dedicated admin project remains disconnected; Hobby commercial-use/approval gate unchanged. Do not merge main or promote.

Imported 31 files from STALLIGHT_ADMIN_LOGIN_FIVE_SLICES.patch: 29 exact postimage hashes, two unique context applications to full original lint workflow and README (the patch reconstructed only those baseline portions). Codex's three documentation postimages match f9f0f83 exactly (f914aed0403334584d0e60c66be8d8200f16f7d9, eb6436cdecd71f54612b2cc719de54b87177e82c, c8a4b92332c28531e4fa972a8d95c28f00319eca). This preserves file content, not the original local commit object.

New candidate includes design-only login UI, disabled auth transport, fixed-quota, persistent RBAC, lifecycle/audit fixture and integration tests. Node 22.16 local subset: 144/144 added contract cases passed; scanner self-test passed. Full Node 24 repository build, Windows, PostgreSQL 17 actual concurrency, standalone runtime, browser keyboard and narrow viewport remain to be verified. Existing CI results belong to earlier SHA; do not extrapolate. A00-07 verified by Codex; A00-04/08 and A01-02/03/04 remain open. No live identity, provider or data ports enabled. Before next implementation, verify exact new CI runs and correct failures; no release before all applicable gates.

## CI repair: initial quota window under lock contention
Exact integrated SHA d41f35792dc0007d8be398d09ef33af0510096ff: Web/mobile/hex run 47010368691 passed; database run 47010368737 failed at auth-quota.integration.mjs:105 (ingress used 11 versus expected 12; provider calls 5 and HTTP 403/429 counts 5/7 passed). Earlier database stages including direct quota 24/32 contenders, expiry and role isolation passed. RBAC and lifecycle stages not reached. Diagnosis: statement start time can predate another transaction's committed window initialization while waiting for the row lock. Candidate changes the disposable SQL to materialize a row lock before a single clock_timestamp observation, retains future-clock denial, limits and unavailable behavior. Adds an observed blocked waiter regression and SQL contract assertion, retains 12-request exact ingress assertion. This diagnosis and fix require exact new PostgreSQL CI evidence; no weakening of assertions or production change. PostgreSQL 17 docs: https://www.postgresql.org/docs/17/functions-datetime.html and https://www.postgresql.org/docs/17/explicit-locking.html .

## Accepted isolated baseline — 2026-12-03
Exact SHA `975ea4f0050d49f350e79a6b578da6f38aee5c15` passed [Web/mobile/hex](https://github.com/KL-4ndroid/markit/actions/runs/47012018848) and [PostgreSQL 17 rehearsal](https://github.com/KL-4ndroid/markit/actions/runs/47012018819). Logs confirm observed lock wait, first-window initialization, 5 provider calls and 7 limited HTTP requests, cross-pool RBAC revocation, 8 concurrent lifecycle issuers, audit rollback, disable/issue race and append-only audit isolation. These are isolated fixtures, not hosted auth or production authorization. New candidate binds overview rechecks to the same internal session reference and issue time and checks once more after the audit write. The audit denotes authorization at its write point, not actual delivery; residual revocation race after final check, idle touch, actual provider-session proof and read audit storage are open. Production ports remain disabled. New CI required.

## Overview activity candidate
Candidate adds isolated read audit + idle touch in one SERIALIZABLE transaction, exact overview grant recheck and minimal audit. No mounted provider/data ports. See ADMIN_A01_OVERVIEW_ACTIVITY.md. New CI required; previous cbcfbdb storage run 47013517191 passed, Web run 47013517192 checked before ref update.

## Accepted overview activity and provider evidence candidate
Exact 7c61130cfe9ca6e73bf7fa6286f7ca98d2183805 passed Web/mobile/hex 47014109030 and PostgreSQL 47014109039, including overview idle touch, audit rollback, grant revocation and append-only isolation. New provider evidence contract candidate adds elapsed/freshness/expiry checks and synthetic read/audit revocation tests. See ADMIN_A01_CURRENT_PROVIDER_EVIDENCE.md. Live port, logout reserve, hosted tests and provider credential lifecycle remain open. No cloud or production change.

## Logout reserve candidate
0557b54 accepted at 47017780048 and 47017779929. Add optional isolated fallback for exact logout only on ordinary quota 429, not 503. Existing login limits unchanged; independent fixed fifth bucket 5/min, trusted bounded ingress gate and actionable handle lookup before reserve; local durable revoke/audit before cookie clear. Fixture edge admission synthetic, no live route enabled. Separate reserve quota and revocation transactions leave a bounded replay/concurrency/availability gap; real edge/body timeouts, pool isolation and production ACL review remain gates. See ADMIN_A01_LOGOUT_RESERVE.md. Exact CI pending.

## Provider credential lifecycle candidate
68de5bd PostgreSQL run 47022126144 passed including reserved logout and failure rollback; Web run 47022126381 must pass before branch advance. New isolated access-only envelope contract and pre-runtime review document. No persistent envelope adapter, actual provider connection or mounted runtime; new CI required. See ADMIN_A01_PROVIDER_CREDENTIAL_LIFECYCLE.md.

## Access lifecycle candidate
f744569 passed 47022688303 and 47022688434. Candidate adds atomic envelope/session/audit persistence, revoke deletion and bounded expiry cleanup in disposable fixture only. See ADMIN_A01_ACCESS_LIFECYCLE.md. Exact new CI pending; no production change.

## Isolated end-to-end candidate
9fd55e3 accepted in runs 47024750618 / 47024750858. New request-scoped resolver and real disposable PG17 synthetic SDK-shaped HTTP integration candidate; see ADMIN_A01_END_TO_END.md. No mounted provider/data ports, no real provider or browser; exact CI required.

## Request resource protection candidate
ad2665e accepted in runs 47027144195 / 47027144182. Candidate adds bounded body read, abort checkpoints, header bound and unmounted local capacity gate. See ADMIN_A01_RESOURCE_PROTECTION.md. Actual provider/DB cancellation, trusted distributed admission and deployment gates remain open. Exact CI required.

## Network and DB resource bounds candidate
81a87e4 accepted in runs 47033854622 / 47033854673. New unmounted fetch cancellation/response size contract and disposable PG17 pool/statement/lock deadline rehearsal. See ADMIN_A01_NETWORK_DB_BOUNDS.md. SDK staging, distributed ingress and read quota, production ACL and deployment remain open. Exact CI required.

## Trusted admission and read quota candidate
8f09333 accepted at 47036075095 / 47036075099. Separate fixed three-counter read/lookup quota, trusted synthetic admission and expanded HTTP integration. See ADMIN_A01_INGRESS_READ_QUOTA.md. Real edge and provider, actual staging and deployment gates remain open. Exact CI required.

## Staging acceptance review candidate
413afb7 passed Web 47037677840 and PG17 47037677889. New candidate independently tests PG17 idle-in-transaction and total transaction termination, rollback and recovery. ADMIN_A01_STAGING_ACCEPTANCE.md records proposed least-privilege matrix, S0/S1/S2 gates, STG-01..10, stop/rollback and unresolved provider/legacy risks. No actual cloud review or deployment, no production privileges. Exact CI pending.

## S0-02A-R1 quota permission candidate
Exact dbfc981 accepted 47073382239 / 47073382282. Codex ACL report STG-02 partial. Candidate restricts two quota callers to fixed operations with distinct owners/executors and forced RLS; actual PG catalog/negative/rollback tests added. Other ACL gaps remain. See ADMIN_S0_02A_R1_QUOTA.md. Exact CI pending.

## S0-02A-R2a overview activity candidate
3a92c0f passed 47156216741 / 47156216764; quota boundary accepted. Candidate confines overview activity to fixed operation and separate audit ownership, adds direct-call validation and ACL/rollback tests. Lifecycle issue/revoke remains R2b. See ADMIN_S0_02A_R2A_ACTIVITY.md. Exact CI pending.

## S0-02A-R2b1 fixed logout / lifecycle audit candidate
d691296 passed 47161072973 / 47161072847. Fixed logout, trigger-only audit, separate audit owner/executors and direct mutation denial candidate. Issuance/envelope insertion remains R2b2. See ADMIN_S0_02A_R2B1_LOGOUT.md. Exact CI pending.

## S0-02A-R2b2 issue / envelope candidate
db74dfe accepted at 47162903831 / 47162903919. Fixed issue/attach operations, transaction-bound sealed envelope, deferred constraint and separate envelope ownership, denial and rollback tests. No production. See ADMIN_S0_02A_R2B2_ISSUE.md. Exact CI pending.

## S0-02A-R3a envelope read / cleanup candidate
ac728f9 accepted at 47164690678 / 47164690744. Fixed exact envelope lookup and database-bounded expiry cleanup, separate executors, real 101-row rollback/cap and ACL tests. See ADMIN_S0_02A_R3A_ENVELOPE.md. Exact CI pending.

## S0-02A-R3b1 RBAC / logout lookup candidate
58098f1 accepted at 47175840113 / 47175840134. Fixed RBAC projection and reserve boolean lookup, no direct caller scans, separate executors and RBAC table owner, actual ACL and malformed input tests. Pending storage remains R3b2. See ADMIN_S0_02A_R3B1_READ.md. Exact CI pending.

## S0-02A-R3b2 pending storage candidate
9104327 PG17 47184173152 passed; Web 47184173127 separately checked before branch update. Fixed bounded insert/take/cleanup, forced RLS, distinct owner/executor and direct caller denial. See ADMIN_S0_02A_R3B2_PENDING.md. Exact new CI pending.
