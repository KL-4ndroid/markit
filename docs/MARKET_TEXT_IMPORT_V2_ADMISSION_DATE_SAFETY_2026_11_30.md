# V2 admission date safety

2026-11-30: Added two narrow evidence-preserving admission document paths: (1) weekday-validated year inference, with a bounded reference-date horizon and explicit two-part title; (2) contradictory admission heading and repeated date footer treated as one blocked event, with no stale date, venue, hours or cost applied. Existing plain-registration and new admission fixtures passed isolated JavaScript diagnostics. Strict regression gate now includes GM-001, 002, 003 and 007. Other Gmail cases remain diagnostics. Full CI pending. No schema or main changes.
