# Admin Console task tracker
Status vocabulary: Pending, In Progress, Implemented, Testing, Verified, Blocked, Released. Verified always specifies evidence scope; Released requires separate deployment evidence. No percentages inferred from task count.
| ID | Status | Task / evidence | Gate |
|---|---|---|---|
| A00-01 | Verified | explicit main SHA and CI jobs; see baseline | source only |
| A00-02 | Verified | product, pricing, billing, role, sync, deletion and observability source crosswalk | source only |
| A00-03 | In Progress | production Supabase catalog and migration readback (connection restored, full audit pending) | DB-LIVE |
| A00-04 | In Progress | Vercel target/revision/env separation (connection restored, full audit pending) | DEPLOY-LIVE |
| A00-05 | Implemented | security model, roadmap, test gates and handoff docs | review |
| A00-06 | Testing | isolated admin build spike; root Web and mobile outputs unaffected | BUILD-SPIKE |
| A00-07 | Pending | governance review default master, main protection and required CI | owner approval |
| A00-08 | Pending | review threat model, scope data access and confirm baseline evidence | V0.0 exit |
| A01-01 | Pending | independent Web shell, build and deploy config | A00-06 |
| A01-02 | Pending | admin principal store, invite/bootstrap, MFA, session revoke | A00-03, threat review |
| A01-03 | Pending | server RBAC, CSRF, rate limit, sanitized errors | A01-02 |
| A01-04 | Pending | audit + idempotency + atomic action receipts; synthetic tests | A01-03 |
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
Next isolated action: verify A00-06 CI evidence for the exact new commit. DB-LIVE and DEPLOY-LIVE access restored, but their audit gates remain open before real-data work. A00-07 no settings mutations in this batch.
