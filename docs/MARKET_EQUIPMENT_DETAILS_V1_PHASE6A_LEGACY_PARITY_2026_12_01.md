# Phase 6A — legacy cost parity and common compatibility entry

Baseline 36f5165 CI 46455732425 all three jobs passed; 55 core assertions, 330/340 development match, 40/40 equipment and zero annotated unsafe.

Six existing cost call sites now delegate to legacy-market-fixed-cost with explicit compatibility profiles. Preserve exact pre-refactor addition order and number handling. No historical fee records rewritten. New structured reader remains isolated and authoritative only when explicitly invoked; its legacy branch uses tracked parity. Legacy noninteger/unsafe totals additionally marked review-required in that new reader, not in historic number-returning callers.

| profile | booth | equipment | anomalies |
|---|---|---|---|
| form | alias | 4 categories | Number(v or 0) |
| tracked | alias | 4 | finite |
| settlement | alias | 4 | finite |
| metrics | alias | 3, grouped before booth | truthy number |
| preparation | alias | 3 | finite, clamp negative |
| card | primary only | 3 | truthy number |

These differences are intentionally retained pending owner-approved correction policy and old-client compatibility. Example legacy registrationFee=1000, table=200, chair=-50, umbrella free, cloth=300: tracked/form/report 1450; metrics 1150; preparation 1200; card 150. This is evidence of old inconsistency, NOT the desired unified business result. Do not run structured records through legacy numeric profiles. Existing profit formulas and permission/visibility logic unchanged.

Tests: 1936 deterministic combinations (16 free flag masks x 11 x 11 fee-value combinations) x 9 assertions = 17424 formula comparisons, plus focused examples. Include null/undefined, zero, negative, decimals, nonfinite and unsafe numbers; no private user data. Existing CI pending. This is not 17424 independent real records.

Call-site scope: Add/Edit through market-form, detail/recap/metrics-view-model through tracked, metrics engine, settlement report, list preparation, MarketCard. Other consumers still require a full audit (SQL projections/RPC, export, quality/zero confirmation, allocation, backup and old clients). In particular marketFeeBasis/assessFixedMarketFee need a version-aware basis before structured persistence; do not reuse legacy zero confirmations. No Market schema, permission, sync or database changes. No main or production deploy. Next Phase 6B isolated draft editor only after CI; structured activation remains blocked.
