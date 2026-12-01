# Handoff — V0.0 docs batch
Pinned main 8cfba5226b51776f0e292df9d9e3f24571c33d44. This branch is docs only; no admin runtime, database migration, production change or deployment promotion. Review PR before merging. Read ADMIN_MASTER_PLAN.md → ADMIN_BASELINE_AUDIT.md → ADMIN_TASK_TRACKER.md → ADMIN_SECURITY_MODEL.md → ADMIN_RELEASE_GATES.md.
## Next executable step (safe without live access)
A00-06: isolated build spike using synthetic/no-secret environment. Inspect root tsconfig, eslint, mobile static output and npm scripts; add minimal independent admin build without moving existing app or changing domain/sync/financial rules. Record exact commands, exit codes and artifacts; discard/revise if boundary tests fail. Recheck latest main before new branch. Do not mark V0.0 complete solely because spike passes.
## External blockers
DB-LIVE: correct Supabase access and catalog-only readback; DEPLOY-LIVE: correct Vercel project access, current revision and preview/prod boundary. Do not switch to unrelated projects. Keep deletion, payment, promo and sync gates unchanged. No user secrets in chat or repository. Governance review main protection/default branch separately. Preserve existing canonical subscription file index; update when implementation adds/moves relevant files or changes responsibility.
## Evidence convention
For each task record scope, SHA, environment, command/result, tested limitations and next step. Distinguish source reviewed, isolated tested, staging tested and production released. Existing CI used as baseline, not fresh test run.

## 2026-12-01 A00-06 candidate
The branch now includes a synthetic admin fixture and CI artifact checks. Use existing Node 24 lockfile, separate admin TS/project output; no new package or deployment. Read ADMIN_ISOLATION_SPIKE.md. Do not advance to V0.1 until the exact candidate's complete CI passes and remaining V0.0 gates are reviewed. Supabase Kk and Vercel access restored; live catalog and environment separation remain open. Earlier docs-only description above is historical.

## Current handoff — A00-06 accepted
Corrected SHA 738b5cb passed all three CI jobs in run 46642277776; Vercel root-app preview READY. A00-06 Verified (build only). Read ADMIN_V0_0_EXIT_REVIEW.md for remaining security, provider and governance gaps, and ADMIN_V0_1_IMPLEMENTATION_CONTRACT.md for the next batch. Do not interpret this docs update as V0.1 runtime or production release. Main still 8cfba522; PR #14 remains draft. No migration, production settings, or data access changes.

## A01-01 synthetic-only candidate
Local-only design preview, unavailable public landing and production HTTP denial smoke added. See ADMIN_A01_01_SHELL.md. A00-04/07/08 still open; no live V0.1 integration. Do not deploy the fixture or introduce a preview override. CI evidence for this exact candidate pending.

## Next stacked candidate
codex/admin-policy-foundation adds a non-runtime read-policy contract and synthetic tests on c4f058b; PR #14 remains independently testable. No actual authentication, API, production data or provider configuration. Verify the policy CI and A01-01 HTTP smoke independently, then review both before integration. A00-04/07/08 still open.

## Storage rehearsal handoff
Stacked candidate codex/admin-storage-rehearsal; see ADMIN_A01_STORAGE_REHEARSAL.md. A01-01 build and HTTP passed at c4f058b. PR #15 independent CI remains pending at preparation time. Run disposable DB test and inherited regression; record exact SHA and results before status changes. No remote migration or environment settings changes.

## Request boundary candidate
Prior PostgreSQL serial rehearsal passed run 46647205962. New stacked candidate adds 3 actual lock-contention tests and unmounted read API reference; see ADMIN_A01_REQUEST_BOUNDARY.md. Await exact candidate CI. No production credentials, endpoint, database, or setting changes. A00-04/07/08 remain open.

## Unified integration candidate
codex/admin-v0-1-integration descends PR #14–17, direct draft against main. Prior parallel SQL passed run 46648030029. See ADMIN_V0_1_INTEGRATION.md. Verify exact combined CI and standalone runtime, then retire stacked drafts only after review; no main merge. Real-data and provider gates remain open.

## Existing identity candidate
Unified SHA 08a1a85 full Web/mobile/standalone CI 46648886136 and SQL 46648886236 passed. Owner's designated existing identity confirmed in correct production Auth via bounded metadata lookup; no verified TOTP factor. Do not put real email/UUID in public source. Provider SDK adapter and contract tests now added; still no credential storage, actual login route, live-session adapter or role activation. Next: verify exact CI; isolated MFA/pending-session and principal-store integration, governance and cloud separation. No production writes.

## MFA handoff candidate
Identity baseline ec5af9d green. Continue PR #18; MFA SDK adapter, AES-GCM pending credential vault and one-time transition flow added. Read ADMIN_A01_MFA_HANDOFF.md. No persistent store implementation, browser route, admin session issue or production factor enrollment. First MFA enrollment may sign out other sessions; user must see explicit warning/confirm. Verify exact CI, then implement atomic durable store + secure HTTP/session integration in isolated staging. A00-04/07/08 open.

## Persistent session candidate
MFA baseline 69794e8 green. PR #18 adds disposable PostgreSQL pending/session storage adapter and actual database integration tests. Verify new CI before acceptance; see ADMIN_A01_SESSION_STORAGE.md. Actual provider-session checks, persistent RBAC grants, auth HTTP/cookie/CSRF, rate limits and real audit still pending. No production SQL or identity changes.

## Deployment/governance decision
Owner selected Vercel B, Supabase A, approved main protection and free-first/prior confirmation for new charges. Empty protected stallight-admin project created; no Git link, deploy, credentials or production writes. Existing f57536c fully green. Prior auth transport write was blocked and not present in branch; do not assume committed. See ADMIN_DEPLOYMENT_DECISION_2026_12_01.md. PostgreSQL CI major aligned to production 17 in this candidate; verify new run. Apply main protection through authorized GitHub settings; do not waive required checks. Check Vercel team plan and project build settings before linking/deployment.
