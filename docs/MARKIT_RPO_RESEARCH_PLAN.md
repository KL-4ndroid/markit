# MARKIT RPO Rev.001 — Stage 2 research plan

D9: plan only; no implementation or branch creation authorized by this plan. V8 FINAL frozen.

## Scope
RPO-01 read-only replay call chain, event dependencies, transaction boundaries and IndexedDB operations. RPO-02 locate costs using existing evidence; new instrumentation requires separate approval. RPO-03 compare minimal options: redundant computation, repeated queries, per-run cache; defer batching/order changes unless proven safe. Workers, checkpoints and DB schema changes out of initial scope.

RPO-04 isolated implementation only after approval. RPO-05 parity and failure regression. RPO-06 fair A/B with identical fixtures and fresh contexts. RPO-07 independent review and adoption decision.

## Proposed targets (not release gates)
Replay mean <=1.4s, ideal <=1.0s; complete desktop mean <=3.2s, ideal <=2.8s. Recommend at least 10% reproducible full-login improvement for adoption. Baseline 3.7479s mean, replay 2.03076s. iPhone targets remain <=7s, ideal <=4s.

## Invariants
Preserve T0/T1, full authorized history, event/market content and projections, deal count and amount, dependency order, idempotency, interruption/retry, cursor/revision persistence, reconciliation, repair and identity/scope isolation. No new test failures. No early cursor, skipped verification, schema migration or production changes. Any safety regression is NO-GO. H08, Native Auth, iPhone, enforced Paid Scope and production UAT remain open. Follow canonical DBR safety governance and cross-platform rules.
