# V2 Gmail strict evaluation and plain registration slice

- Base main: aa02d06feee716a727b8c2729ed67a77e747b253
- Previous V2 CI run 46360610069: lint, mobile, 83 Gold, 30 historical holdout, V2 table/structured tests passed. Full manifest fails later in account-deletion-managed-target.test.ts (two JSON parse failures). Main run 45050711106 already has the same failures, at the same JSON position. Do not bypass or alter account-deletion gates. Web build was skipped.
- New adapter reads whitespace-delimited registration fields and four-line fee summary, preserves raw source evidence, excludes invoice footer, rejects ambiguous totals or additional items. The Markdown path is retained.
- V2 Gmail diagnostics compare exact field values and actual form patch, not nonempty names. Only GM-001 is a new enforced regression; other seven are explicit development diagnostics, not new holdout or release pass claims. Offered dates are review-only pending representation.
- Full Gmail HTML/raw >20,000 code points remains unsupported; do not silently truncate or weaken original contract.
- New CI results pending; main and database unchanged.
