# V0.0 baseline audit — 2026-12-01
## Verified source and CI
Pinned main 8cfba5226b51776f0e292df9d9e3f24571c33d44; PR #13 Market Text Import V2.2 P0. Complete tree 2,723 entries; 528 .test. files identified (not count of executed cases). Default branch master; explicit main required. Branch metadata protected=false and repo rulesets returned []. Governance needs owner review; no repository setting changed.
[Main CI run 46605165057](https://github.com/KL-4ndroid/markit/actions/runs/46605165057): completed success, three jobs successful (Hex token budget; Lint, tests, and production build; Windows mobile preparation). Steps confirm complete test manifest, ESLint, Web production build, shared mobile types, bundled mobile assets, asset/server boundaries, static routes and no tracked changes. Existing evidence reused; no fresh full rerun. GitHub Vercel commit status success; not proof of production promotion, current revision, actual DB or browser acceptance.
## Source crosswalk
- lib/app-brand.json: 拾光日子 / STALLIGHT DAYS.
- package.json / next.config.mjs / tsconfig.mobile.json / scripts/build-mobile.mjs: root app, Node 24, static mobile output; isolated admin build not yet proven.
- lib/subscription/subscription-plans.ts, subscription-pricing.ts: free/pro/team and current price candidates.
- supabase/migrations/063_add_subscription_accounts.sql: owner_id PK, free/admin/promotion/billing source; 066 price catalog; 067 billing ledger. Existing public tables revoke client access; no alternate ledger.
- lib/subscription/account-capability-server.ts: billing_not_connected / promotion_not_connected, admin source distinct. lib/subscription/apple-purchase-runtime.ts starts null.
- lib/permissions/role-capabilities.ts and lib/auth/role-mode.ts: product roles not platform admin.
- lib/sync/sync-gate-d-flags.ts: four false defaults; controlled test overrides forbidden in production.
- lib/subscription/account-deletion-workflow-gate.ts: release ready false. [integrated plan](../subscription/ACCOUNT_DELETION_INTEGRATED_DELIVERY_PLAN_2026_11_02.md): existing candidate / E01 hosted verification pending in evidence. Never reuse migration number based on directory alone; 097 market registration migration and deletion compatibility candidate differ.
- docs/WEB_OPERATIONAL_OBSERVABILITY.md, lib/observability/server-operational-event.ts, operational-alert-policy.ts, app/api/health/route.ts, app/api/operational-events/sync/route.ts: sanitized non-identifying logs; no user linkage.
- vercel.json: existing sales-photo expiration cron; no admin cron.
- docs/subscription/STRATEGIC_GROWTH_DATA_RESERVE_DESIGN.md: planning only, separate opt-in benchmark purpose.
## Current blockers (no alternate project used)
- DB-LIVE: authenticated Supabase project list does not include documented markit production; direct project lookup permission denied. No SQL executed, no schema changes. Need correct project access; confirm target and run catalog-only readback of migrations, table/view ACL, RLS, routine grants and candidate status, without customer data. Historical evidence is not current state.
- DEPLOY-LIVE: Vercel project list and project lookup under expected team returned no matching project / 404. GitHub status succeeded, but cannot verify current deployment target or env isolation. Need authorized project scope; inspect production branch/revision, preview/staging separation and settings metadata without reading secrets.
- BUILD-SPIKE: no isolated apps/admin build attempted; root npm/TS/ESLint/mobile coverage still required. Run on a new isolated branch, no remote secrets.
- REAL-BROWSER: PR #13 describes browser acceptance pending; no change or claim of resolution.
## Decisions
No production changes, no migration, no customer record access, no pricing publication. Propose separate Web deploy in same repo only if isolation spike passes. Existing CI baseline accepted as source evidence, rerun affected gates after any executable change.

## Access restoration addendum (2026-12-01)
Supabase correct linked account Kk returned market-pulse-collab ACTIVE_HEALTHY and 40 public tables; Vercel returned markit-app and latest production deployment READY at pinned main 8cfba522. Connection blockers resolved; full migration/ACL/RLS and deploy environment separation audit remains pending. No secrets or row contents read; no live changes.

## 2026-12-01 accepted audit addendum
Supabase bounded catalog: 40 public tables with RLS, 5 public views, 82 policies; billing and price tables deny anon/authenticated direct read/write; read_subscription_account_for_actor executable only by service_role among the tested roles. Migration listing empty and catalog confirms migration history table absent (known manual-release history; not evidence of no installed schema). No admin-prefixed public relations; native_billing_private schema absent. Advisor: 5 critical security-definer view findings, 9 anon and 51 authenticated definer-execute warnings, 3 mutable search-path warnings, 1 leaked-password protection warning. Treat as findings requiring review, not proof of exploit. See ADMIN_V0_0_EXIT_REVIEW.md; no raw customer rows, credentials, or provider values read. Vercel production READY 8cfba522; existing root app preview READY 738b5cb. Environment metadata list partly truncated, secret values not decrypted; actual resource separation not proven. Main default remains master; main protected=false; rulesets []. Corrected CI fully green. This addendum supersedes historical connection/build blockers above. No production mutations.
