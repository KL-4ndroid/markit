# MARKIT login performance — PERF-BASELINE-01 / PERF-02 candidate

2026-12-17. Muse production baseline: v0.1.0 (3171cb6), same-page re-login 3/3, preparation dialog 10–16 s (median 12–14 s, 2 s polling), warm dashboard heading <=2 s, navigation 2–4 s in 2/3, unnecessary product skeleton observed. No waterfall, exact timings or true cold start; no >30 s hang reproduced. Not PR #45 post-fix validation.

## Source inspection
Main 3171cb6; F-01 draft #45 at 064ae09 (CI 50070890404 and 50070891143 success). Candidate is stacked on F-01; does not replace its scheduler or role guards. Owner access already fetches membership and owned IDs concurrently; history uses bounded pages and an inclusive incremental cursor. Missing local markets or replay-revision mismatch requires full verification. Hydration and canonical replay have genuine dependencies; do not skip them or advance the cursor early. Push precedes pull by contract.

## PERF-02 initial instrumentation
Local User Timing only: performance.getEntriesByType('measure').filter(e => e.name.startsWith('markit.sync.')).map(e => ({name:e.name,startTime:e.startTime,duration:e.duration,detail:e.detail}))
Records timings for sync attempt, push/pull, owner scope/settings/access, individual access/event/hydration requests, local lookups/writes, replay, verification and reconciliation. Counts are aggregate only. No payloads, identifiers, URLs, token, remote telemetry or storage; max 64 measures per phase before clearing that phase. Individual stages generally record completion only; failed or interrupted stages may lack a measure. Parallel request intervals overlap; do not sum them. This is partial PERF-02 (owner path and sync total only); login/auth, staff, UI milestones, failed stages, bytes and precise actual bottleneck still unmeasured. No runtime speed claim.

## Next
- Confirm F-01 acceptance and rebase/retarget stacked PR when appropriate, retain deployment disabled. Run existing CI plus new timing test; verify actual instrumented build before measurement.
- PERF-02 complete auth/role, staff and UI readiness timing, gather DevTools waterfall on isolated account with authorized environment; compare timestamps and request sizes. No data changes.
- PERF-03/04 use evidence to identify critical path; separate safe ready-state only with proven current-account scope and explicit incomplete-data state. No blanket early unlock, no modification of pending events or cursor semantics.
- PERF-05 evidence-driven cache/incremental improvements; PERF-06 navigation timing; PERF-07 skeleton; PERF-08 isolation, offline, pending write, projection integrity; PERF-09 grouped CI; PERF-10 grouped Muse regression after deployed version confirmed. Do not actively deploy Vercel. Target <=5 s re-login to safe usable dashboard, <=2 s warm; full sync separately; no data loss or role regressions.
