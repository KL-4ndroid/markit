# Admin permission MVP tracker

## 2026-12-04

Baseline `92326d6733940489f0dd2cddaa015e3e74e3e774`, PR #18 Draft. GitHub showed 4/4 successful jobs on this baseline, including the R4a final ACL matrix. The worktree uses the candidate branch `codex/admin-mvp-permissions`. The checked-out commit containing each entry identifies that candidate; the baseline CI does not attest to the candidate.

| Task | Status | Changes and evidence | Remaining |
|---|---|---|---|
| P0-00 baseline and scope | Complete | Checked archive checksums, source and CI, and created a separate worktree. Existing shell, Auth/MFA, RBAC, session, quota and audit remain available for reuse. | Compare original design files if supplied. |
| P0-01 R4b | Partial | Baseline CI verifies R4a catalog matrix and earlier fixed operation boundaries. The candidate retires the four legacy groups' explicit privileges after their behavioral tests and checks the resulting ACL in the final matrix. | Legacy ownership and defaults, remaining executor projections, new operation role isolation, real LOGIN and Data API rehearsal for the new surface. |
| P0-02 login | Blocked for live integration | Existing production auth and overview stay unavailable. | Authoritative provider session/TOTP/policy observation with least privilege, isolated SDK and runtime validation. |
| P0-03 search and diagnostics | Contract candidate | Exact account query with quota, existing scoped read policy, separate resolved-owner scope, canonical capability resolver, masked projection and audit. | Authoritative relationship/plan adapter, browser UI, persistent quota and audit ports, fault and integration evidence. |
| P0-04 grant and revoke | Preview contract candidate | Proposes canonical finite Pro/Team admin-source rows and inactive revocation. Covers source, deletion, Team dependencies and expiry. | Separate explicit write capabilities and grants, version/preview/receipt binding, fresh MFA, fixed atomic PostgreSQL operation, audit and readback, browser acceptance. |
| P0-05 staging and release | Blocked | No release candidate, deployment or production authorization. | STG-01–10, policy approvals, isolated commercial hosting/cost, independent review, reviewed migration and separately authorized production release. |

## Contracts and follow-up

The read input is an exact canonical account UUID. The fixture contract does not define an email search or a general list. A verified platform admin must hold the existing `member.read_minimal` account grant for the input before the directory lookup and for the resolved owner before reading `subscription_accounts`. An unresolved relationship fails closed. A repository failure is distinct from an authorized, confirmed missing subscription row. No raw account identifiers appear in the returned diagnostic.

The grant/revoke planner accepts a typed intent and authoritative target state from the server. It has no mutation, login or authorization adapter. Use it for both preview and recomputation against locked data during commit once that boundary exists. Commit must bind a specific intent and version to recent MFA and independent exact-owner write authority. A version conflict, billing/promotion ownership, an unresolved deletion fence or unavailable staff dependency evidence denies the corresponding operation.

The next integration milestone is an authorized synthetic lookup over the isolated database and a fixed operation that persists the effect, receipt and audit atomically. Test timeouts, collisions, concurrent updates, direct database permissions and the product resolver against the database result. Keep the production routes unavailable.

Git deployment configuration excludes both the integration branch and this candidate branch from automatic Vercel deployments. This uses the existing branch-specific setting. The candidate branch is for GitHub Actions verification.

Permission distribution document updated: yes. The staff permissions document describes the separation of platform grants and product roles. The subscription index links the new contracts. There is no browser or native runtime change in this batch.
