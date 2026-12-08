# 拾光日子｜Design Refinement 1.0 execution plan

Status 2026-12-08 / FDR Rev.001. User approved proceeding with proposed design-system work and three representative direction drafts. First round design review only. Product baseline 01bde80779703adcd40cc3a4f4dadd7a5e42ac90. Separate branch codex/fdr-01-design-system, no MUX-05 product code. MUX PR #34 paused at 3316495afff6e3e6c177b7f3cd1e5b2775ed5aed; known Demo fixture failure preserved; no release or merge of either PR authorized in this turn. Previous MUX/HF01/V2.4.1 acceptance and physical backlog unchanged. Skills copied as exact same-repository blobs (upstream pinned 102958398bc713f27ac352d84c0d3efce0544e95), no installer. Read original audit and design specification.

| ID | Scope | Status / gate |
|---|---|---|
| FDR-01a | Semantic tokens, typography, spacing, surface & control spec | Draft complete; user direction review |
| FDR-01b | Three concept screens (Today, Markets, Operating) | HTML draft and synthetic layout checks 6/6; design review pending |
| FDR-01c | Rendered contrast, current-vs-proposed comparison, approve tokens and prototypes | Pending; authenticated browser unavailable |
| FDR-02 | Shared primitives (Button/IconButton, WorkspacePageHeader, StateView, status chips, cards) | Pending after direction approval; small slices, no global reset |
| FDR-03 | Today, markets, product lists and detail | Pending; compare same fixture states and exact source |
| FDR-04 | Operational forms, checkout, photo, dialogs | Pending; preserve MUX-04 and data guards; resolve overlap with paused MUX-05 before touching dock/return |
| FDR-05 | Analytics/reporting | Pending; finance/permission/plan semantic truth; chart accessible fallback |
| FDR-06 | Settings/auth/public | Pending; brand, readable state/role, no subscription rule changes |
| FDR-07 | Seven-domain final review, regression and release | Pending; exact HEAD CI, Preview, device backlog; explicit release consent |

Rules: no production routes for concepts; no runtime, package, migrations or schema changes for FDR-01. Compare exact main before each product batch; apply relevant Jakub skills, source/rendered evidence separately. Use same safe no-write fixtures and previous gate §6.1. No UI changes that remove recovery, sync/permission/draft states or confirmations. No secret access or real transactions. Source-only evidence never masquerades as visual test. UI comparison and release are separate approvals. FDR and MUX may share components; reconcile changes via pinned diffs before merging, no automatic parallel merge or replacing MUX plan.

Handover: [design system proposal](STALLIGHT_DESIGN_SYSTEM_2.md), [concept HTML](ux-evidence/fdr-01/concepts.html), [source audit](FERIA_JAKUB_UI_AUDIT_2026_12_08.md), [skills guide](JAKUB_UIUX_SKILLS.md). FDR-01 concept blob c39bc74f187178199b8bde24ffe40b2b79a56206; local Chromium six static profiles no horizontal overflow, not real product. Next FDR-01c: user reviews aesthetics/structure, choose keep/tune, obtain current authenticated render evidence as possible; then plan FDR-02 slices. Do not restart MUX-05b-2 by default.
