# 拾光日子｜Design System 2.0 proposal · FDR-01

Status: DESIGN_REVIEW (2026-12-08). Not production CSS. User authorized FDR design direction and specifications, not replacement of live views. Existing brand source lib/app-brand.json and docs/brand/STALLIGHT_DAYS_BRAND_BRIEF_2026_11_02.md: 拾光日子 / STALLIGHT DAYS, 給攤主的營業日誌與帳本. Féria is the historical engineering name. Do not rename app identifiers, logo or storage. Base 01bde80779703adcd40cc3a4f4dadd7a5e42ac90. See [first audit](FERIA_JAKUB_UI_AUDIT_2026_12_08.md), [skills integration](JAKUB_UIUX_SKILLS.md), [FDR plan](FDR_EXECUTION_PLAN.md), [three static concepts](ux-evidence/fdr-01/concepts.html).

## 1. Principle
Warm paper, quiet order, visible work. Prefer task-first hierarchy and existing reusable primitives; simplify decoration, not capability. Today: one contextual main action. Markets: visible state and deadline. Operating: amount and checkout readily accessible; quick receipt and product sale both directly open current workbench. No new state machine or data source. Separate normal work, review, settings and destructive actions. Never make optional journals or cash records mandatory. Maintain desktop data density, role/plan-specific UI and permission truth.

## 2. Semantic color contracts (proposal)
Use existing runtime CSS and Tailwind tokens rather than a bulk recolor. The old VI file is historical and is not the authority for current RGB. No token changes in this commit. Map new semantic roles to current token values; surface names below are documentation until approved.

| Role | Source / value | Use and prohibition |
|---|---|---|
| canvas | atelier-canvas #FAFAF8 | background |
| paper | atelier-paper #FFFFFD | content / cards |
| ink | atelier-ink #3A3A3A | body/title / numbers |
| muted ink | atelier-muted #6B6B6B | readable secondary labels at full opacity |
| action fill | primary #607B82 | white label; existing opaque primary-hover #566E75; avoid faded fill with white text |
| warm action/ink | secondary #8C6D4C | only on verified background; warm accent |
| decorative clay | atelier-clay #D4A574 | accent only, not small meaningful text |
| deep ink | deep #434E4C | dark icon/text on soft surfaces; prototype sample #40504B is a proposal, not a live token |
| neutral selection | atelier-blue-soft #E7EFF1 | text+shape/selected state, never color alone |
| positive | status-good-text #2F6B46 / status-good-bg #F1F8F3 | explicit status text; sage soft #E6EFE9 may be used after contrast validation |
| warning | status-warn-text #7A5A12 / status-warn-bg #FFF8E6 | deadlines and attention, label + icon |
| danger | danger-action #A8645D (white text on solid fill), status-danger-text #9B3A2A / status-danger-bg #FFF1EE | destructive action and errors only; keep confirmation |
| line | atelier-line #E5E4DC | decorative separator only; essential input boundary/focus requires verified 3:1 |

Known nominal solid pairs white/primary 4.51:1, white/secondary 4.77:1, white/danger 4.52:1; narrow margins, never assume hover/alpha/gradient passes. Audit J01: clay vs canvas 2.13 and 75% muted vs canvas 3.11 (calculated examples). Normal meaningful text >=4.5:1, large text >=3:1 (24px regular/18.67px bold), meaningful control boundary/focus >=3:1 against adjacent surfaces. Verify rendered pair including disabled/selected/hover/Theme Lab; disabled exemptions do not allow active controls to look disabled. Do not equate decorative border contrast with control contrast. Colors and contrast need runtime verification before global adoption.

## 3. Typography and layout
Use existing system Chinese sans stack, retain existing brand serif only where intentional (welcome/brand). No remote font requirement. Unitless line heights; relative rem typography; user zoom allowed. Suggested semantic roles, not blanket replacements:

| Role | Size / line height | Weight |
|---|---|---|
| page title | 24–28px / 1.3 | 600–650 |
| section title | 18–20px / 1.4 | 600 |
| card title / main body | 16px / 1.5 | 400–600 |
| secondary | 14px / 1.5 | 400–500 |
| metadata | 12px / 1.5 | 400–600 |
| amount primary | 28–34px / 1.2 | 600–700, tabular-nums |
| amount rows | 16–20px / 1.4 | 500–650, tabular-nums |
| text-entry control | >=16px mobile | retain accepted MUX input contract |

Numbers, currencies and changing counts align using tabular-nums. Never alter precision, currency, reporting periods or financial truth. Dates and place names wrap; no irreversible ellipsis; full value reachable by keyboard/touch. Long unbreakable strings wrap; min-w-0, shrink-0 icons and minmax(0,1fr) tracks. Do not require hover to read values.

Spacing proposal: 4 (icon/label), 8 (within row), 12 (inner group), 16 (mobile gutter/card), 24 (sections), 32 (major separation). Default page gutter 16, tablet 24, desktop 24–32; adapt to content rather than breakpoints alone. Compact 320px can use 12px gutter only where measured. Shared page header wraps action below title if required; fixed-height header prohibited. Retain safe areas and existing dialog/viewport ports. 320/390/844 short landscape/1440 desktop, 200% text, long Chinese strings, touch & keyboard; no user-scalable=no. No hiding overflow to conceal defects. Desktop sidebar stays; wide list columns/analytics use space, not merely oversized mobile cards.

## 4. Components
- Surfaces: L1 focused task/financial summary, restrained key shadow or light tone; L2 normal card 1px divider and little/no shadow; L3 ordinary rows grouped by spacing, separators only where useful. Current production card/dialog radius 24, control 16; prototype proposes 16 cards / 12 controls as a comparison direction, outer screen 24 solely presentation. Do not globally change Tailwind radius until comparative review. Radius outer = inner + inset where nested. Use existing atelier shadow and key/lift only for actual elevation. No dark outline on every section.
- Buttons: default min-h-11 (44px), touch 44x44 including filters and disclosure; frequent checkout min 48–52px. One filled primary per context, secondary outlined/neutral, danger separated, plain links for navigation. Loading/disabled retain label and busy status; focus-visible remains clearly perceptible; do not remove browser outline absent replacement. Lucide existing 16/20/24 icons, consistent stroke; icon-only accessible name; no emoji icon. Mockup SVGs are simplified diagram stand-ins, replace with existing Lucide in implementation.
- Navigation: preserve 今日/市集/商品/分析/更多 and current staff subset. Existing MUX-05b-2 pending tests are a separate dependency; mock dock is normal-flow only, not a fixed position implementation. Do not adopt hidden or responsive dock from unfinished PR. Maintain actual selected aria-current and role/plan.
- State: explicit loading, empty, no-results, error, permission/unavailable; copy says what happened, what is retained, safe next action. Do not expose raw errors or suppress truthful warnings. Verify live announcement ownership, avoid duplicate live regions. No bypass of security gating. Error retry invokes existing safe callback, never retries transactions blindly.
- Motion: use existing reduced-motion global guard; high-frequency operations instant feedback or short 100–150ms color transition, occasional overlay 150–220ms only after runtime evaluation. No added dependency, layout animation, autoplay or hover lift on touch. Maintain existing processing locks, accessible focus, confirm dialogs and keyboard.
- Copy: Traditional Chinese, polite and direct. Use existing business terms (待繳費、等待錄取、已收攤、今日營業、固定安排), verify actual phase labels; verbs + objects; avoid inconsistent role terms and technical jargon. Never change semantics to fit a label.

## 5. Concepts / design decisions
[Open static HTML](ux-evidence/fdr-01/concepts.html) locally: 3 panels on wide screens, stacked on narrow. Mock controls are inert illustrations, not functioning UI; no authentication/network/storage/writers. All fictional owner data; mock shows a permitted fixed-session start and a permitted operating owner with photo summary. Omitted interaction controls, exact current badges, other states and guard conditions are not removal proposals. Actual onStart vs onOpen, canRecord/canAnalyze, pending photos, sync/confidence, operation end, confirmation, staff privacy, cash/journal optionality must remain.
- Today: concise brand/date and today's primary task; contextual CTA uses existing TodayMarketCard; existing preparation overview and upcoming list; keep alerts, pending tasks, sync and no-market/ended states, never show unauthorized revenue. 
- Markets: searchable existing list, primary add action and active/preparing/ended state, preparation filters and payment deadline; preserve cancelled/fixed schedules, journals, return state, notes, location, amounts per role. No new stage semantics. 
- Operating: summary with tabular amount, count and permitted pending photo, secondary close-today, direct quick/product entry. Existing workbench, interactions, cash/receipts, pending warning, review/manage, field work remain intact; do not remove actual controls simply because concept omits them. Existing current MUX-04 geometry remains protected.

## 6. Design verification (static artifact only)
Local Chromium set_content with network-free HTML; viewport 320x568,390x844,844x390,1440x1000 plus 320/390 root 32px simulated 200% text. All 6 checks found doc scrollWidth=viewport and all 3 panels scrollWidth=clientWidth, no child overflow >2px. Visual overview inspected before final minor content refinements; screenshot captures updated mockup. This is not actual browser zoom, authenticated App, WebKit, WCAG certification, native device or product CI. Static mock illustrations have no actual keyboard paths; real controls must use native interactive semantics. User design approval pending.
