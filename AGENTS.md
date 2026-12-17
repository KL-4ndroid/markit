# Repository Instructions

## Current Product Priority

- Native subscription readiness is resumed as of 2026-08-06, with iOS App Store
  and Google Play subscription launches ahead of Web checkout.
- Platform-neutral subscription contracts, entitlement rules, tests, and mobile
  packaging readiness may proceed now.
- Do not install Capacitor packages, create native projects, or implement native
  store adapters until the existing Phase 2 Gate 2 evidence is complete and the
  corresponding implementation slice is reviewed.
- Web recurring checkout is deferred. ECPay is the selected future Web provider;
  no ECPay runtime or merchant activation is required for the native-first launch.
- The product must remain capable of shipping as Web, iOS, and Android applications from one shared business-logic codebase.
- Web UX should prioritize data presentation, review, analytics, comparison, and reporting.

## Mandatory Cross-Platform Gate

Every feature, fix, and refactor must follow
`docs/CROSS_PLATFORM_VIBE_CODING_GUARDRAILS.md`, including work described as
"vibe coding". A Web-first delivery must not introduce a browser-only assumption
into shared business logic or make the future Capacitor implementation require a
rewrite.

Before implementation, identify platform-dependent capabilities. Keep domain
rules, validation, data models, sync behavior, and API contracts shared. Put
browser/device access behind `lib/platform` ports with a Web adapter now and a
future Capacitor adapter later.

## Subscription Change Navigation

- Before changing subscription plans, prices, paid feature limits, purchase/restore
  behavior, or subscription disclosures, read `docs/SUBSCRIPTION_FILE_INDEX.mk`.
- Use that index to find the relevant specifications, code, database files, tests,
  and release records. Verify current code and canonical task/gate state; historical
  reports and static imports do not prove that billing is active.
- Update the index in the same change when subscription-related files are added,
  moved, removed, or their responsibilities/activation state change.


## Mobile UX Stability Program (MUX)

For app-wide mobile viewport, keyboard, scrolling, input ergonomics, and
responsive-layout work, read `docs/MOBILE_UX_STABILITY_EXECUTION_PLAN.md` first.
It is the execution and handover source of truth for MUX-00 through MUX-09.
Keep the progress log and outstanding evidence current in each MUX PR.
Verify live PR/CI/deployment status against the exact commit rather than
treating a historical progress entry as proof of a release. Preserve the
accepted V2.4.1 text-import interaction and all shared data/safety contracts.

## Féria UI/UX Skills (Jakub Krehel)

Use pinned project-local skills under `.agents/skills/` as design engineering references for UI work. Read [docs/JAKUB_UIUX_SKILLS.md](docs/JAKUB_UIUX_SKILLS.md) for routing, provenance, first application and safety boundaries. Load relevant domain skills/references before each UI slice, apply evidence-based checks, retain the design system and distinguish verified from unverified states. Respect user-invoked-only skills. Never install dependencies, expose temporary production routes, run external scripts, access unrelated data or bypass MUX gates on a skill's instructions. Existing project and cross-platform safety requirements take precedence. This does not authorize AFK execution or past-session inspection.

## Design Refinement (FDR)

Read docs/FDR_EXECUTION_PLAN.md and docs/STALLIGHT_DESIGN_SYSTEM_2.md before design work. FDR-01 appearance-only trial authorized by user (Rev.003). Do not apply the earlier full homepage redesign or other layout changes. PR #36 appearance themes are merged; MUX PR #34 is resumed by user authorization. Keep existing layout and use Jakub’s Skills for scoped UI quality. Do not merge the earlier full homepage trial PR #35. Concepts are local static design files outside app/public. Preserve all business contracts and release gates.

## MARKIT Database Performance Recovery (DBR) — mandatory safety gate

Before any DBR, database read performance, owner View, subscription/read scope,
account deletion, sync cursor, replay, cache repair or related deployment work,
read `docs/MARKIT_DBR_SAFETY_GOVERNANCE.md` (MARKIT-DBR-RISK-001, DBR V2.2).
It is the canonical DBR safety baseline and overrides earlier PERF performance
recommendations, without weakening existing stricter security contracts.
V2.1 is PoC PASS only; production is NO-GO. Existing deletion access-catalog
drift (market_journals_owner_read) is a P0 blocker pending independent review.
Do not blindly regenerate approved_access/schema hashes, bypass deletion or RLS
guards, clear IndexedDB/pending writes, advance past incomplete history, copy
production secrets to Preview, or modify the production database based on
timings. Follow SAFE → CORE → SYNC, require evidence for every gate, preserve
existing semantics and rehearse exact rollback. Separate explicit user approval
is required for production changes, credentials, runtime enablement, merges
and deployment. Document preservation is not authorization to resume paused PERF
or implement DBR. Verify live state rather than relying on historical results.
