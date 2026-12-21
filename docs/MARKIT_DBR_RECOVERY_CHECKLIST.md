# DBR V2.2 recovery evidence checklist — Rev.001
Authority: MARKIT-DBR-RISK-001. Design only; no production execution authorization.

## 2026-12-21 · Read before using this checklist

BK03–07 have scoped evidence and BK08 remains blocked. Use the [current evidence](MARKIT_DBR_EVIDENCE_REGISTER.md) and [execution plan](MARKIT_DBR_EXECUTION_PLAN.md). The original requirements remain binding. The execution statuses and requests below are historical. Do not re-export, restore, request secrets or repeat completed checks on the basis of old status labels.

## Original evidence and release blockers
| Evidence | Required result | Current |
|---|---|---|
| Provider backup inventory | Verify project, actual successful backup timestamp, retention/window and available recovery granularity | BLOCKED: no backup-list action exposed by connector |
| Restricted recovery archive | Approved private destination, access control, encrypted storage, exact pre-change definitions/ACL/owner/options/columns/dependencies and approved contract/installation receipt, SHA-256 and verified retrieval | BLOCKED: no approved destination or verified retrieval |
| Operational coverage | DB, external object storage/photos, Auth, local pending queues and drafts separately accounted for | PARTIAL: documented distinction, no actual recovery evidence |
| Restore rehearsal | Existing authorized isolated environment; synthetic data only; no production overwrite | BLOCKED: provider recovery not rehearsed, no new resource authorized |
| Governed inverse | DBR-specific exact inverse; preserve 098 free-owner behavior and deletion fences; no CASCADE or blanket re-sign | BLOCKED: modeled inverse deliberately reverts 098, not production rollback |

## Restricted archive procedure (not executed)
1. Verify target against project and deployment; stop on unreviewed baseline drift. Use bounded read-only transaction.
2. Capture exact pre-change view definitions, owner/options/ACL, ordered typed columns and complete dependency scope; preserve original approved_access and full installation receipt in approved restricted archive only. Never print/commit raw target_ack, nonce, credentials or customer identifiers/payloads.
3. Generate per-file SHA-256 manifest, timestamp, target identity, canonical schema/access/column ACL hashes, source revision and capture tool version; verify by reading back from approved destination. Public Git contains only sanitized metadata/digests. A hash is not a restorable artifact.
4. Test abort, concurrent DDL and rights changes, late failure, exact inverse in clean isolated model. If 098 cannot be retained with a valid post-commit inverse, use separately approved forward-fix; do not restore mismatched approval contract and call it valid.
5. Provider backup restore is disaster recovery, not routine rollback. Never overwrite live DB, resurrect deleted accounts, or clear pending local data. Reconcile later transactions and deletion tombstones under separate incident authorization.

## Consolidated owner verification
If the missing provider evidence remains unavailable through readonly tools, one owner session may be required for backup timestamp/retention and approved archive destination. Do not click Restore, enable PITR, change billing, or copy secrets into chat. Project health does not prove backup availability. No device/Muse operation needed for current source work.

A-006 design clarification: see `MARKIT_DBR_098_PRODUCTION_BOUNDARY.md`. The 098 governance-only repair has atomic abort before commit; after commit, reverting only the receipt creates invalid governance, and reverting 098 harms Free journals. Any post-commit correction must be separately reviewed forward-fix, not mislabeled production rollback. Subsequent CORE exact inverse must return to valid post-098 baseline. Backup/approval requirements unchanged.

## A-009 provider documentation review / owner evidence
Official https://supabase.com/docs/guides/platform/backups confirms backup inventory is shown in Database > Backups, DB backups omit Storage object bytes, and physical backups may not be directly downloadable. Actual project backup status/window remains unknown; connector lacks backup-list action. Owner verification should capture only project identity, last successful timestamp/timezone, backup type, available window/retention and existing restore-to-isolated feasibility, with secrets/URLs/customer data excluded. No restore, PITR activation, billing changes or token creation authorized. Restricted destination and access/verified retrieval still require explicit approval. E29.

## A-010 consolidated owner-only evidence packet (not executed)
1. In Supabase project market-pulse-collab, Database > Backups, read only: record most recent successful backup time/timezone, type, retention/earliest recoverable point, visible failed/missing state and whether existing approved isolated restore is available. If absent, record unavailable; do not enable paid PITR, create project, restore, or change settings. Return sanitized evidence only.
2. Approve a specific restricted existing destination and authorized custodian(s) for exact schema/receipt recovery artifacts, encryption/access/retention and retrieval verification. No raw backup, customer payload, receipt nonce or credential in ChatGPT/GitHub. Destination approval is not permission to export customer data or alter database. If unavailable, leave BLOCKED.
3. Separately confirm actual database/Auth recovery coverage, external photo/object bytes and pending local data preservation. Provider backup is not proof of R2/object recovery or offline-device recovery. No production restore rehearsal; synthetic environment only and separate approval for any actual provider restore.
4. Pinned local-pending-write-report.ts covers event/queue/photo payloads/journal and cash drafts, actor mismatch, offline/lock/read failures; resetAuthenticatedCache actually clears these tables and preserves financialReviewDrafts. Do not invoke any reset or old recovery guide for DBR. Preserve pending IDs/content, private drafts and tombstones; existing guard must not be bypassed. Device proof belongs to grouped later tests. E32 source review only.
5. Independent managed 098 candidate review/authorization remains a separate prerequisite after recovery proof; no executable managed migration or production authority obtained.

## A-011 owner handoff ready (E36; not performed)
One owner session: open https://supabase.com/dashboard/project/fgejncfsvvsayiequubm/database/backups and verify project name, last successful timestamp with timezone, backup type, earliest/latest recoverable time or retention, visible failures or no backup, whether an already-existing authorized isolated recovery destination is available. If a paid prompt or restore button is needed, stop and mark unavailable. Separately nominate existing encrypted restricted archive location, custodian/access policy, retention, and permit schema/receipt-only capture/readback (no customer rows or secrets in chat/GitHub); destination approval does not authorize actual DB restore or managed migration. If evidence unavailable, leave BLOCKED. Admin gate observed ON; do not turn off. Deletion runtime OFF; do not enable. No new resource, no PITR, no actual restore or data clearing. Return sanitized metadata only; do not include screenshots with secrets, download URLs, raw receipts or customer identifiers.

## A-014 consolidated SAFE closure — owner evidence remains required
E43/E44 supplement technical safety checks, not backup proof. No repeated backup query without a supported inventory action. Owner packet from A-011 remains the single requested action: backup successful timestamp/type/retention and isolated restore availability, nominate existing restricted encrypted archive location/custodian/access/retention and authorize schema/receipt-only capture and verified readback. No full database export, restore, paid change, or credential disclosure. Independent review and separate approval remain separate from destination authorization. No additional manual tasks invented.

## Rev.018 / E47–E49 — explicitly deferred (owner decision)
Owner UI report E47 (MARKIT-DBR-BACKUP-EVIDENCE-001) found no usable recovery-point evidence on FREE. E48 conditional local encrypted logical backup authorization superseded the earlier schema-only export restriction solely for the explicitly approved existing local computer/connection, provided destination/access is confirmed first. E49 pauses all unfinished backup activity: preflight, exact encrypted restricted location approval, export, archive/readback/hash, synthetic rehearsal, independent review. No method/path verified and no export or rehearsal performed. **SAFE-03 DEFERRED_BLOCKED**, SAFE-01/02 recovery-dependent closure BLOCKED; no automatic resumption. A checksum/list or synthetic restore is not proof of production recoverability. No real production-data restore, password reset, additional paid resources, Git/cloud-sync storage or credential disclosure. See E47/E48 PR comments and Rev.018 plan. No production migration/merge/deploy until all gates and separate approval.
