# DBR098 production repair boundary — design only
Authority MARKIT-DBR-RISK-001. Production remains NO-GO. No executable managed migration is provided.

## Important distinction
The tested 098 inverse restores the pre-098 policy plus its approved contract. It is valid in a synthetic fixture but removes the Free-owner correction. Production repair changes only approved_access and installation governance receipt to reflect the already-installed 098 policy; a post-commit inverse that restores the old mismatch while keeping 098 cannot be described as a valid governed state.

## Proposed separate release unit
- Pin exact hosted approved/live access/schema hashes and latest MVP12 column ACL, independently verify target/receipts and no requests/freeze/runtime/preview grant. Require actual backup evidence and restricted exact recovery archive first.
- Review full exact 098 policy tuple and scope; reconstruct expected from approved contract, never re-sign arbitrary live state. Use existing advisory lock, bounded timeouts, compatible DDL/control lock ordering, transaction rechecks and readback. Do not alter 098 policy or any operational row. Preserve all other receipt fields.
- An error before commit must abort the entire transaction. After commit, no automatic reversal to an inconsistent contract or pre-098 behavior. If a defect appears, stop release and use independently reviewed forward correction with fresh authorization. If restoring pre-098 behavior is ever considered, separate explicit approval and impact analysis are mandatory.
- Later CORE view optimization is a separate unit with its own exact inverse to the valid post-098 baseline; that inverse must preserve the 098 policy and approved contract. Do not bundle 098 repair with CORE changes to hide failures.
- Approval receipt must identify reviewed source/inverse limitations, before/after hashes, column ACL and authorizing decision, without storing secret values in public Git. A modeled PASS is insufficient for hosted execution.

Remaining blockers: provider backup availability and recovery path; restricted archive and retrieval; exact hosted metadata/dependency completeness; real HTTP/role evidence; independent approval of managed target and forward-fix contingency. No production release authority obtained.
