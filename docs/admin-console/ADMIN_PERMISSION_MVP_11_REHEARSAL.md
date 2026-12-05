# Permission MVP 1.1 — Team transaction rehearsal

Baseline: c52e546; retain installed 1.0 SQL, roles, login, MFA, TLS, and production Runtime unchanged.

This increment adds a **disposable-only** SQL candidate and a PostgreSQL CI test. No production DDL is authorized by this file. The new plan API supports Free/Pro/Team transitions, grants up to 365 days and permanent grants (NULL only when explicitly chosen by a future form). It uses the current platform capability, live Admin session, existing recent-MFA authorization, deletion and staff-plan advisory locks, protected-source checks, versioned preview and atomic receipt. Existing scoped grants remain Pro-only. Existing 1.0 receipts and previews are not changed.

Team downgrade follows product migration 064/088: relationships retained as suspended_by_plan, staff market membership removed by existing product mechanism; re-upgrade does not auto-restore. Expiry is enforced by the product resolver. The future UI must explicitly warn about Team access suspension and owner-driven restoration; do not silently commit a downgrade. Invitation acceptance/concurrency and full 096/097 compatibility remain release checks.

Next: actual 096/097 incremental catalog verification (exact two-policy delta), cross-version audit, Runtime/form wiring, explicit permanent selection, full protected-source and concurrency coverage, browser acceptance and reviewed production install. Never run the rehearsal SQL on production.
