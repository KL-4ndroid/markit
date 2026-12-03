# Admin Console handoff

The latest status is in the 2026-12-02 entry below.

## V0.0 documentation batch (historical)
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

## 2026-12-02 governance, deployment and source readback

- [PR #18](https://github.com/KL-4ndroid/markit/pull/18) was open, draft and mergeable at `f1e2e314598d3c13f2caabba40a4902f956f4f8b` (tree `a13b1cc57c3ca5f242ff8f64bb698c209d5dccae`). [Web/mobile/hex CI](https://github.com/KL-4ndroid/markit/actions/runs/46655417603) and [disposable PostgreSQL 17 CI](https://github.com/KL-4ndroid/markit/actions/runs/46655417694) passed for that SHA. The integration branch already includes the earlier Admin slices.
- A00-07 is Verified. Applied and read back one classic rule scoped to `main`. Default branch `master` and `main` SHA `8cfba5226b51776f0e292df9d9e3f24571c33d44` were verified after the change. [GitHub branch settings](https://github.com/KL-4ndroid/markit/settings/branches)
- A00-04 is In Progress. Dashboard verified `apps/admin`, inclusion of files outside the root, the install/build overrides, disabled Preview branch tracking and disabled automatic custom production domain assignment. Vercel readback confirmed Next.js, Node 24.x, Vercel Authentication for all deployments, zero deployments, zero project environment variables and zero hidden production variables. Git is disconnected. The team bills under Hobby. A commercial-use plan and cost approval are needed before the first protected Preview. [Project settings](https://vercel.com/masons-projects-1db534c5/stallight-admin/settings/build-and-deployment) · [Team billing](https://vercel.com/masons-projects-1db534c5/~/settings/billing) · [Vercel terms](https://vercel.com/legal/terms)
- Supabase catalog readback confirmed PostgreSQL 17.11, 40 public tables with RLS, zero Admin schemas/roles and an absent migration ledger. Security Advisor counts and review requirements are in ADMIN_V0_0_EXIT_REVIEW.md. The production project was queried for catalog metadata and advisories only.
- Source inspection found the unavailable homepage, development-only design preview and disabled server-only overview ports. The checked-in login code consists of identity/MFA and pending/session contracts plus isolated tests. Login routes and UI, cookies/CSRF, persistent throttling, real session validation, grants and audit wiring remain open. Continue with the synthetic UI slice and keyboard verification, then add the HTTP boundary with isolated adversarial tests. For any hosted Preview, verify the approved SHA, project and protection, the absence of production credentials and product cron, and the unavailable/503/404 smoke paths. Legacy finding disposition and runtime least-privilege evidence remain necessary for A00-08.

- Local Node 24 checks passed for the same runtime source: full npm tests, 212 Admin contract cases, Web Turbopack and Admin Webpack builds, isolation scans, and Standalone HTTP/CSS smoke outside the repository. ESLint completed with four warnings and zero errors. In desktop Chrome, the synthetic preview rendered and Tab then Enter moved focus from the skip link to the main workspace. The PostgreSQL 17 rehearsal and Windows mobile evidence come from the exact-SHA CI runs above. The local Docker Linux engine was unavailable.
