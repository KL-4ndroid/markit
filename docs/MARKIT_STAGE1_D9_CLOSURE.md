# MARKIT Stage 1 — D9 conditional closure

Date: 2026-12-22. IDEF Lite Rev.013 (embedded). D9 and D9-A approved.

- Repository: KL-4ndroid/markit. Source baseline: bbfa63f340eccfbab73befad3990dd8a6e640d40.
- V8 FINAL candidate: 6af2bf7fa3bf18a1dc578206a0857edfa22f6f414c4171c0b323c61b11d4b7dc. 16 files; see accompanying manifest.
- BUILD_ID: 518fWtNooc9-Ndwy6c4ve. Node 24.22.3. Windows B desktop Chromium, isolated synthetic data, 850 events / 40 markets, legacy scope (enforced=false).
- T0: auth.submit.startMs; T1: successful sync.pull.endMs after complete authorized history pull.
- D8 evidence: d6f-v2-evidence-20261222-042908.zip (retain outside Git). SHA256: 85d1c31aed2a2cb4dd38c9a2a42bb9ba6ec59bff10e8ab799edcb0ddba2b1522.
- Evidence manifest: 31/31 verified; five trial result checks 25/25 each; server and scope snapshots unchanged within recorded fields.
- Warmup excluded. Five trials (ms): 3948.2, 3716.1, 3657.3, 3590.6, 3827.2999999999997. Mean 3747.9 ms, median 3716.1 ms; 5/5 <= 4000 ms and <= 7000 ms.
- Replay mean previously reported 2030.76 ms; primary research target, not proven internal root cause.

## Open gates (not waived)
- MARKIT-S1-EX-001: H08 post-T1 pending recount fault injection not verified.
- MARKIT-QA-NATIVE-01: existing full-suite native auth failure, P1; individual passes do not resolve it.
- iPhone PWA real device, enforced Paid Scope and production environment UAT outstanding.
- Stage 1 diagnostic work conditionally closed; production NO-GO. Stage 2 implementation HOLD.
- No push, merge, deployment, production DB operation, reseed or business contract changes authorized. Existing DBR governance remains authoritative.

## D9-B local checkpoint authorization
Create only the dedicated local worktree and branch from the exact baseline. Preserve the original worktree and main. Historical documents are inventoried by SHA-256; unreviewed contents are excluded from Git. This checkpoint does not authorize Stage 2 implementation or release.

## D9-B historical inventory
- COLD_LOGIN_OPTIMIZATION_PLAN_2026_12_21.md | 1df0057c29eb4f857af6ea9bd54da766039f4c2d7bd9780b787c59f9fdfdfb44 | content review pending; retained outside checkpoint
- MARKIT_COLD_LOGIN_0B_BRIEF_2026_12_21.md | dcaa5d6ef66546655acf1fc004883848ac827bb923eec7ea82cec2aad10d0082 | content review pending; retained outside checkpoint
- MARKIT_COLD_LOGIN_INDEPENDENT_REVIEW_2026_12_21.md | be3bb9ea8110803b08fd45b7a0d4663983650e87e1494dc72f86b118c35e5388 | content review pending; retained outside checkpoint
- MARKIT_COLD_LOGIN_SOL_HANDOFF_2026_12_21.md | 4a50ce948be84e44d9c6594384919b3dc71c98d6b82e4f77eb970798f0ed1079 | content review pending; retained outside checkpoint
- MARKIT_COLD_LOGIN_SOL_IDEF_2026_12_22.md | b7575abd5c72abe1ddc4446ed33d00a8abc49c4b5d3d383dec8e50ec848006e2 | matches reviewed attachment; supersedes older plans
Older documents remain in original worktree; inventory is not content approval.
