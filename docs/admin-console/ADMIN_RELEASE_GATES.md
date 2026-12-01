# Release gates and risk-based test matrix
Baseline main CI verified from run 46605165057, not rerun. No executable admin code exists in this batch.
## V0.0 exit
- Source and CI pinned: verified.
- DB-LIVE and DEPLOY-LIVE: blocked, need actual readback.
- Isolated build spike: pending. In disposable branch, add minimal independent admin shell with no secrets or database calls; verify npm ci, lint, root complete test manifest, root Web production build, mobile TS/build/verify/smoke, and admin build independently. Check root tsconfig/eslint resolution and static route/asset boundary; no admin pages, cookies, server API or private code included in Web/mobile artifacts. If fails, record ADR and choose alternative isolated architecture.
- Security threat model / role matrix review and governance: pending. No production branch setting changes without explicit scope.
## V0.1 security acceptance
Run synthetic/local: anonymous, ordinary user, owner, each staff role, revoked admin, wrong scope, stale token, missing MFA, forged metadata, invalid origin/CSRF, wrong tenant ID, unexpected payload, repeated idempotency key with conflicting payload, failed audit write, concurrent approvals, privilege changes, secret scan, rate-limit, no sensitive errors; include SQL ACL/RLS tests for anon/authenticated and least-privileged server role.
## Feature gates
- M01/02: authoritative source, exact owner vs user units, masked fields, limits/pagination, no data as unknown not zero.
- M03: existing ledger read only, provider environment/origin separation; six ADMIN-PRICE cases + price overlap, historical immutability, 60-day boundary, annual renewal, consent, partial failure, idempotent replay. No writes to billing/promotion before corresponding runtime and provider validation. Apple/Google sandbox and release evidence independent; ECPay deferred.
- M04/05: plan-specific denominators and eligible cohorts, timezone, dedupe, late/offline events, upgrade/downgrade, consent/retention, no sensitive properties. Performance regression against core operation.
- M06/07: invite replay/expiration, no paid entitlement bypass, stable rollout assignment, kill-switch recovery; all protected keys reject.
- M08/10: scoped support; no impersonation; announcement preview/recipient scope, schedule and delivery distinct, audit.
- M09: campaign draft, redemption once, store capability limitations, no misleading pricing or entitlement.
- M11/14: reuse alert policy and existing cron; low volume absolute thresholds; provider failure/unknown; no raw logs or photo data.
- M13: existing deletion state machine only; no transition bypass; no auto-release of unknown provider outcomes; candidate SQL and release flag not deployed proof.
## Staging/production
Use synthetic users and independent test database. Check migration target and readback; test restore on isolated backup, no production time rollback as app recovery. CI evidence must match tested commit. Verify deployment URL is real app not auth page; actual Web/iOS/Android only claim tested platform. Fail on critical/high unresolved security bugs or data isolation failures. Revert/disable admin without disrupting App. No auto-merge/promote; keep documentation and release states separate.
## Performance
Proposed p95 read API 500ms, member search 800ms, aggregate 1.5s on defined test fixture; existing core degradation <=5% measured under repeatable workload. Targets unverified, not contractual SLOs. Prioritize risk coverage not fixed test-count goal.

## A00-06 candidate update
Existing Web CI now also checks the scanner, builds the independent admin fixture and checks both outputs; Windows mobile verifies no fixture marker or route in export. Status Testing until exact commit CI evidence is recorded. Earlier docs-only status is historical. Live access restored but readback/review gates not complete. Native device execution is not part of this spike and remains independently gated.
