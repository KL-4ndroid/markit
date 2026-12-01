# Admin Console task tracker
Status vocabulary: Pending, In Progress, Implemented, Testing, Verified, Blocked, Released. Verified always specifies evidence scope; Released requires separate deployment evidence. No percentages inferred from task count.
| ID | Status | Task / evidence | Gate |
|---|---|---|---|
| A00-01 | Verified | explicit main SHA and CI jobs; see baseline | source only |
| A00-02 | Verified | product, pricing, billing, role, sync, deletion and observability source crosswalk | source only |
| A00-03 | Verified | bounded production catalog/ACL/RLS and absent migration ledger readback; legacy advisor findings tracked in ADMIN_V0_0_EXIT_REVIEW.md | catalog baseline only; real-data gate remains |
| A00-04 | In Progress | owner selected dedicated Vercel project; stallight-admin created, protection all, zero deployments/env; repo link, billing and actual build/DB isolation pending | DEPLOY-LIVE |
| A00-05 | Verified | security model, roadmap, test gates and handoff docs | review |
| A00-06 | Verified | corrected SHA 738b5cb, run 46642277776 all three jobs and artifact checks passed | build-level only |
| A00-07 | In Progress | owner approved branch protection; connected GitHub tools lack rule-write capability; apply via owner settings and verify readback | apply and readback |
| A00-08 | In Progress | engineering threat review + data boundaries and negative test cases documented; security acceptance not run | V0.0 exit |
| A01-01 | Verified | synthetic shell build + HTTP denial smoke passed c4f058b run 46645704082; visual browser and dedicated deployment pending | build/HTTP only |
| A01-02 | In Progress | existing-account and MFA CI passed 69794e8; disposable PostgreSQL pending/session storage passed f57536c; HTTP integration pending; PostgreSQL 17 parity rehearsal testing; real provider session and grants not wired | A00-03, environment, threat review |
| A01-03 | In Progress | verified policy model; mounted overview route wired to disabled server-only ports, standalone smoke passed 08a1a85 | A01-02 |
| A01-04 | In Progress | serial and concurrent SQL verified at 984c8bb run 46648030029; actual audit adapter not wired | local CI only |
| A02-01 | Pending | minimal member / owner read model and data masking | A01 |
| A02-02 | Pending | truthful overview, pagination, freshness, read-only API | A02-01 |
| ADMIN-PRICE-01 | Pending | new-customer version and schedule, no old renewal changes | A01 |
| ADMIN-PRICE-02 | Pending | promotion successor price immutability | PRICE-01 |
| ADMIN-PRICE-03 | Pending | renewal cohort, preview, 60-day notification, stop/retry | PRICE-01/02 |
| ADMIN-PRICE-04 | Pending | subscriber current/next price evidence timeline | provider readback |
| ADMIN-PRICE-05 | Pending | distinct schedule/sent/delivered/read/consent records | PRICE-03 |
| ADMIN-PRICE-06 | Pending | preserve existing price locks, no blanket grants | PRICE-03 |
| A04-01 | Pending | Beta program invites and feedback, non-billing | A01 |
| A04-02 | Pending | allowlisted flag registry, sticky rollout, rollback history | A01, release review |
| A05-01 | Pending | event contract, offline queue/dedupe, privacy approval | A01 |
| A05-02 | Pending | plan-specific activation, retention, aggregate metrics | A05-01 |
| A06-01 | Pending | private ledger read model, reconciliation status | DB-LIVE |
| A06-02 | Blocked | provider-confirmed purchase/refund/promotion writes | respective runtime/store gates |
| A07-01 | Pending | support and communications | A01 |
| A07-02 | Pending | deletion status / retention / controlled review, no new engine | existing deletion contract |
| A07-03 | Blocked | irreversible deletion or review mutations | existing E01/deletion release gate |
| A08-01 | Pending | health and existing alert policy integration | DEPLOY-LIVE |
| A08-02 | Pending | aggregate provider cost and resource metadata | approved provider scopes |
| A09-01 | Pending | attribution, campaign drafts and referral controls | A05, PRICE |
| A09-02 | Pending | regression, security, staged rollback and incident drill | release gates |
| A10-01 | Pending | release each approved module independently | release gates |
Next: resolve V0.0 exit conditions in ADMIN_V0_0_EXIT_REVIEW.md. A00-06 is verified on exact corrected SHA; new docs commit does not change runtime. Do not start live V0.1 or claim formal exit. A01 implementation sequence is prepared; synthetic-only work may be separately approved under the master plan. No settings mutations in this batch.

A01-01 synthetic slice is now implemented, not runtime verified. V0.0 overall remains open; A01-02/03/04 live integration not started. No credentials, provider deployment or database writes. Re-run complete CI on this commit.

Candidate branch codex/admin-policy-foundation is stacked on c4f058b so the A01-01 CI remains independent. No production integration; CI pending. See ADMIN_A01_POLICY_FOUNDATION.md. A00-04/07/08 remain open.

Storage rehearsal candidate on codex/admin-storage-rehearsal; independent CI with no remote DB or provider secrets. Await exact run result. A01-02 and 03 remain in progress; live gates unchanged.

Stacked request boundary candidate: codex/admin-request-boundary. Keep PR #16 independent until full inherited CI completes. No real data or deployment gate waived.

Integration candidate codex/admin-v0-1-integration descends PR #14–17; unified draft against main, no merges. Standalone packaging and mounted fail-closed overview route testing. A00-04 cloud resources, A00-07 governance and A00-08 runtime review remain open; no live provider integration.

Unified 08a1a85 CI 46648886136 and 46648886236 passed, standalone HTTP smoke accepted. Existing account identity target verified via minimal read-only provider metadata; actual address/UUID retained outside public repository. New identity adapter candidate pending exact CI; no role granted or login route enabled.

Identity baseline ec5af9d passed runs 46650484683 / 46650484748. MFA and pending-login handoff candidate adds tests; no real login route or account change. A00-04/07/08 remain open.

MFA handoff baseline 69794e8 passed runs 46651922604 / 46651922985. New persistent session adapter candidate uses the disposable database only, actual pg integration CI pending. No real login route, production migration, role grant or deployment. A00-04/07/08 remain open.

Owner decisions recorded in ADMIN_DEPLOYMENT_DECISION_2026_12_01.md. Exact f57536c CI 46653164925 and 46653165010 passed. Previous auth HTTP candidate was not committed. Dedicated project exists without deployment or secrets. Same Supabase with private schema selected; no production SQL. CI fixture major 17 candidate pending. A00-04/07/08 remain open.
