# V0.0 exit review — 2026-12-01
Status: OPEN. Build isolation accepted, production security/environment approval not complete. Main 8cfba5226b51776f0e292df9d9e3f24571c33d44; validated executable candidate 738b5cb164ade938e4350a123ba43dcb81aa1309. PR #14 draft. No production writes, no secrets, no customer data.
## Gate register
| Gate | Evidence | Residual / stop condition |
|---|---|---|
| A00-01/02/05 | pinned source, baseline CI, checked-in plan and security model | source/design evidence only |
| A00-03 DB-LIVE | catalog of 40 RLS tables, 5 views, 82 policies; billing/price direct client ACL denied; tested subscription reader service-only; migration ledger absent | no remote push/repair; review legacy Advisor findings and exact admin-specific role/ACL preflight before real data |
| A00-04 DEPLOY-LIVE | existing product production READY at 8cfba522; preview READY at 738b5cb, target null; project SSO protection metadata; env-target metadata partly truncated | distinct staging DB/R2/credentials and dedicated admin project/host not proven; don't deploy admin or use product credentials |
| A00-06 BUILD-SPIKE | run 46642277776 all three jobs green; scanner positive/negative fixtures, both builds, shared mobile export | physical native tests and actual admin runtime outside build scope |
| A00-07 GOVERNANCE | repo default master; main protected=false; rulesets [] | settings proposal below, apply/readback only after owner approval |
| A00-08 SECURITY | design review below | reviewer acceptance and executable authorization tests before real data |
## Governance proposal (not applied)
Review references to master and external automations first, then change default to main only after compatibility review. Protect refs/heads/main: PR required; required checks from observed jobs: Lint, tests, and production build; Windows mobile preparation; Hex token budget; verify exact context names in UI before configuring; require up-to-date branch, block deletion and force-push, require resolved conversations. Consider Vercel Preview checks if stable and required by release owner. For single maintainer avoid a mandatory second reviewer that makes merge impossible; preserve separately documented approval for high-risk release. Do not add a blanket bypass. Verify actual configuration, simulate rejection on disposable branch/ruleset where available, record readback. No change to default branch/protection in this batch.
## Security review
Existing Security Advisor findings: 5 critical security-definer views, 9 anon executable definer functions, 51 authenticated executable definer functions, 3 mutable search-path, 1 leaked-password protection. These are findings, not established exploitability. Existing SRA-C plan documents why direct SECURITY INVOKER conversion can break staff reads; review current five views and their consumers using existing SRA process; no blanket revoke. Keep SRA-D provider setting changes separate. The historical absent migration ledger is confirmed; use independently reviewed, target-bound forward SQL with synthetic rehearsal, exact catalog checks, explicit release approval and postcheck; never replay all history or create/backfill ledger as shortcut.
For admin: restrict private schema and narrowly scoped server interfaces; no direct access to ordinary business data. Separate session audience and host-only cookies; principal membership and current capability checked per request; no product role inheritance; deny unknown/revoked/MFA-incomplete states. No live admin credentials or service-role reuse until least-privilege and environment proofs. Legacy findings must be assessed for admin applicability, remediated or formally dispositioned before real-data release. Existing deletion, payment, promotions, sync gates untouched.
## Acceptance evidence still needed
1. Confirm approved governance settings and readback without interfering with existing workflows.
2. Provision or designate a synthetic-only isolated admin test environment. Verify actual distinct project IDs/resources, no production credential reuse, no shared auth cookie scope; no secrets in logs. Admin deployment packaging is a separate test.
3. Review legacy findings against actual scope and approved existing security roadmap; decide disposition with owner. No production SQL change here. 
4. Accept threat model and test plan; isolated UI-only work contains no real auth, accounts, data or secrets; no claim of production readiness. V0.1 live integration remains blocked.
References: [CI](https://github.com/KL-4ndroid/markit/actions/runs/46642277776), [PR](https://github.com/KL-4ndroid/markit/pull/14), [SRA-C](../security/SUPABASE_SRA_C_STAFF_READ_CUTOVER_PLAN_2026_09_01.md), [migration history](../security/SUPABASE_SRA_A1_REMOTE_MIGRATION_HISTORY_STRATEGY_2026_08_26.md), [SRA-D](../security/SUPABASE_SRA_D_LEAKED_PASSWORD_ROLLOUT_2026_09_01.md).

## Environment inventory update
Authenticated Supabase inventory returned 2 visible projects, only one matching this app; production has zero development branches. Vercel returned zero custom environments on markit-app and one linked project for the markit repository. No identified isolated admin environment. Do not repurpose another project or production Preview. A00-04 remains open. Governance exact GitHub check contexts observed: Lint, tests, and production build; Windows mobile preparation; Hex token budget. Vercel Preview Comments is a separate successful check; not automatically a production requirement. No settings or infrastructure changes. Synthetic policy candidate does not resolve A00-08 runtime acceptance.

## Synthetic database test environment candidate
A no-network disposable PostgreSQL CI job is now defined to test local storage semantics. Not a Supabase staging clone, not provider compatibility evidence, no cloud resources or deployment. A00-04/07/08 remain open. See ADMIN_A01_STORAGE_REHEARSAL.md.

## Packaging candidate
Integrated candidate adds standalone packaging and runtime smoke outside repository. It may establish portable build/runtime packaging, not actual provider project or cloud resource separation. No dedicated cloud project provisioned because cost/protection and environment approval not established; no production settings touched. A00-04/07/08 remain open.

Unified standalone packaging and HTTP smoke at 08a1a85 passed; dedicated cloud isolation remains open. Existing-account identity strategy selected by owner; verified target metadata only, no password or MFA secret read, no real role grant. A00-04/07/08 remain open.
