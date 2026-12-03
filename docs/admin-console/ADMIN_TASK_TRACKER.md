# Admin Console task tracker
Status vocabulary: Pending, In Progress, Implemented, Testing, Verified, Blocked, Released. Verified always specifies evidence scope; Released requires separate deployment evidence. No percentages inferred from task count.
| ID | Status | Task / evidence | Gate |
|---|---|---|---|
| A00-01 | Verified | explicit main SHA and CI jobs; see baseline | source only |
| A00-02 | Verified | product, pricing, billing, role, sync, deletion and observability source crosswalk | source only |
| A00-03 | Verified | bounded production catalog/ACL/RLS and absent migration ledger readback; legacy advisor findings tracked in ADMIN_V0_0_EXIT_REVIEW.md | catalog baseline only; real-data gate remains |
| A00-04 | In Progress | `stallight-admin` project settings verified in dashboard, all deployments protected, Git disconnected, zero deployments and environment variables. Team is Hobby. Commercial plan and cost approval, safe deployment target, hosted build and synthetic Auth/DB isolation are pending | DEPLOY-LIVE |
| A00-05 | Verified | security model, roadmap, test gates and handoff docs | review |
| A00-06 | Verified | corrected SHA 738b5cb, run 46642277776 all three jobs and artifact checks passed | build-level only |
| A00-07 | Verified | `main` classic branch protection applied and independently read back on 2026-12-02. See ADMIN_V0_0_EXIT_REVIEW.md for exact settings and scope | configuration readback |
| A00-08 | In Progress | engineering threat review + staged least-privilege matrix and STG-01..10 acceptance/stop criteria documented; actual independent security acceptance and legacy disposition pending | V0.0 exit |
| A01-01 | Verified | synthetic shell build + HTTP denial smoke passed c4f058b run 46645704082; local desktop Chrome render and keyboard skip link verified at f1e2e31. Hosted deployment and broader viewport checks pending | build, HTTP and desktop keyboard |
| A01-02 | In Progress | isolated login/transport/quota/RBAC/lifecycle and idle touch accepted at 7c61130; provider observation freshness accepted at 0557b54; bounded logout reserve PostgreSQL accepted at 68de5bd; access-only envelope accepted at f744569; atomic envelope lifecycle accepted at 9fd55e3; isolated end-to-end accepted at ad2665e; bounded request body/local capacity accepted at 81a87e4; isolated provider fetch/database bounds accepted at 8f09333; trusted admission/read quota accepted at 413afb7; idle/total transaction termination accepted at dbfc981; S0-02A reported partial; execute-only quota boundary accepted at 3a92c0f; actual provider verification and hosted UI checks remain open | A00-03, environment, threat review |
| A01-03 | In Progress | persistent grants, same-session and post-audit disclosure rechecks accepted at 7c61130; synthetic provider observation accepted at 0557b54; request-scoped end-to-end accepted at ad2665e; R3b1 fixed RBAC and logout lookup PostgreSQL passed at 9104327; Web acceptance tracked in checkpoint; runtime ports remain disabled | A01-02 |
| A01-04 | In Progress | isolated lifecycle and durable read audit/idle touch accepted at 7c61130; R2a execute-only overview activity accepted at d691296; R2b1 fixed logout and trigger-only lifecycle audit accepted at db74dfe; R2b2 execute-only issue/envelope same-transaction accepted at ac728f9; R3a fixed envelope read and bounded cleanup accepted at 58098f1; R3b2 fixed pending operations candidate pending CI; runtime adapter not wired | disposable CI only |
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
## Earlier checkpoint notes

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

## 2026-12-02 handoff status

V0.0 remains open. A00-07 is verified by GitHub configuration readback. A00-04 and A00-08 remain in progress. PR #18 at `f1e2e314598d3c13f2caabba40a4902f956f4f8b` passed [Web launch quality gates](https://github.com/KL-4ndroid/markit/actions/runs/46655417603) and [Admin storage rehearsal](https://github.com/KL-4ndroid/markit/actions/runs/46655417694), including the PostgreSQL 17 fixture. The next code slice is the development-only synthetic login and MFA UI, followed by keyboard testing and the login HTTP boundary. Hosted Preview requires a commercial-use plan with an approved cost boundary and safe targeting. Provider isolation and security review remain release gates. Earlier entries record their status at the time.

## 2026-12-04 S0-02A checkpoint

R3b2 accepted at `2e21c415452749382d578e56dbb7e445c02c1808` (Web 47189829255 and PG17 47189829260 passed); duplicate binding repaired without weakening tests. R4a final ACL matrix candidate added; exact CI pending. Known legacy grants and ownership gaps tracked in ADMIN_S0_02A_R4A_ACL.md. STG-02 PARTIAL; no production wiring or release.
