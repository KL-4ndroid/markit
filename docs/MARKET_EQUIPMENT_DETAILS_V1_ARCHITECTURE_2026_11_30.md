# Phase 6 — 結構化報名與設備明細：ADR / 實作規格（待確認）

日期：2026-11-30（台灣時間）
基準：6a349b09b51886bc7247925cc84cc9e273698d01，CI 46450471705 三個工作全部通過。340 筆開發案例中 330 完整匹配、0 筆指定不安全套用；設備專項 40/40。既有十筆缺乏明確幣別的正向標註未修改。非獨立盲測。
狀態：設計提案，尚未啟用或實作新 schema；Phase 5B P2 需要另行確認後實作。不得視為授權正式 migration、合併 main、修改權限或部署。

## 1. 原始碼查核與限制

| 路徑 | 現況與影響 |
|---|---|
| types/db.ts:115,158–164,196,212–217 | Market / MarketCreatedPayload 固定設備租金及 free flags；registrationConditions 單一設備狀態 |
| lib/markets/market-registration-conditions.ts | free/rental/self/unknown；free 優先；不能表示混合 |
| lib/markets/market-form.ts:98–145 | changedMarketFeeFields 與 calculateMarketFixedCost 免費即歸零；編輯只處理桌椅傘 |
| lib/analytics/market-financial-summary.ts | tracked fixed cost 再次實作相同四組設備，保證金不納入；佣金另算 |
| lib/markets/market-booth-fee.ts | registrationFee 是 boothCost 舊別名，不可相加；歷史衝突不批次覆寫 |
| components/markets/MarketEquipmentSummary.tsx | 顯示單一 availability，沒有數量或額外服務 |
| lib/db/index.ts | Dexie markets 以物件保存，最新宣告 version(12)，現有 markets 索引不含明細；新增非索引屬性不必然需要 version 13，但若有其他資料表、遷移或清理則另決定 |
| lib/db/events.ts:615–725 | market_created 明確列出投影欄位；market_updated 合併 registrationConditions；新明細需明確驗證和投影，不能假設透過 spread 就完成 |
| lib/data-mappers.ts | 事件/row camel↔snake、create payload 明確欄位；需完整雙向 round-trip |
| supabase/migrations/097_add_market_registration_conditions.sql | 已有 jsonb、事件投影 trigger、owner_id/actor_id 驗證、owner accessible view 模式；新資料要另行設計，不可直接複製 merge semantics |
| supabase/migrations/086_enforce_event_actor_authorization.sql:169–181 | manager 的 market_updated 白名單沒有財務/設備明細；維持不擴權 |
| lib/permissions/PermissionGate.ts:78–121、053/042 migration | 現行有特殊例外：舊 table/chair/umbrella/tablecloth rental 原始金額可出現在 staff 投影與 replay；一般成本為 owner-only。本次不更動這個既有例外，新任意明細整份預設 owner-only |
| lib/sync/staff-projection-sanitizer.ts | 目前 replay 再脫敏只在 deal_closed/deal_deleted，不能假設市場新明細會自動被清理 |
| lib/db/snapshot.ts、lib/db/index.ts | 快照/匯出涵蓋 markets；需驗證 owner scope、舊備份、restore 與降權清理 |
| lib/recurring-operations/types.ts、scheduled-market-materializer.ts | schedule defaults 固定設備欄位，未來 occurrence 不應自動複製一次性的報名加購或把費用乘以週數 |

上述為指定開發分支靜態查核，非正式 Supabase 實際 schema 或全 repo 呼叫點普查。尚需查完整報表、SQL RPC/profit aggregation、快取與備份、owner/staff views、event sanitation、直接 table grant/RLS、已部署舊客戶端相容性；不得只依上述檔案判定已安全發布。

## 2. 決策：單一 Market 內 versioned owner-only snapshot

方案 A：繼續增加固定欄位（用電、帳篷等）。不採用；無法支援任意項、混合設備及重複加購。
方案 B：在 Market 新增 nullable JSONB equipment_details，local equipmentDetails，內含版本與完整項目；沿既有 event flow 保存。**推薦**，單市集原子更新、離線友善、可保留舊資料，初期無跨市集查詢需求。
方案 C：獨立 equipment line-item 資料表及多事件。暫緩；會引入新的交易/排序/同步/RLS/刪除與復原依賴。未來若真的需要跨市集設備庫存才再考慮。

草案（欄位命名待確認）：

```ts
type EquipmentDetailsV1 = {
  schemaVersion: 1;
  revision: number; // server-confirmed monotonic revision, CAS update
  currency: 'TWD';
  items: EquipmentLineV1[];
};
type EquipmentLineV1 = {
  id: string; // stable opaque identifier generated once
  category: 'table'|'chair'|'umbrella'|'tablecloth'|'tent'|'power'|'lighting'|'service'|'other';
  label: string; // user-reviewed short display name, not pasted source text
  provision: 'included_free'|'rental'|'self_provided'|'purchase'|'unknown';
  quantity: number|null; // null = unknown, not 0 or 1
  unit: 'piece'|'set'|'day'|'meal'|'other'|null;
  pricing: { basis: 'flat_total'|'per_item'|'per_day'|'per_item_day'|'unknown';
    unitPrice: number|null; amount: number|null; // confirmed total, null = unknown
    billedDates?: string[]; // explicit scoped service dates; do not derive from envelope
  };
};
```

Mixed items are separate lines, not one mutually exclusive flag: table included_free ×1 + table rental ×1. Arbitrary extras use service/other and reviewed label. Stall type stored separately as owner-only optional selection (fixed allowlist + reviewed custom label), not a fee or equipment category. Admission/selection remains preview metadata until separately designed; no change to market lifecycle. Unselected options do not become persisted expenses; explicitly self_provided is distinct. No raw evidence text, email, identity, payment account, arbitrary nested keys or unreviewed pasted names persisted. The above is a design, not a final event contract.

### Validation and calculation
- Bounded array (proposed max 50), unique stable IDs, short labels (proposed 60 code points), exact version, strict known keys/enums. JSON validator and server validator share test vectors; reject duplicate aliases or unknown version. Quantity positive integer or null; amount integer TWD >=0 or null; proposed max per amount 10,000,000, checked safe integer sum; preserve existing legacy decimal/negative anomalies without coercion or silent migration.
- Explicit free/self can record confirmed zero rental but cannot hide paid lines. For purchase/rental, known flat amount permitted even if quantity unknown. Computed price needs positive quantity when relevant, explicit billed date set when daily, strict date keys, unique dates and subset of selected Market dates; changing dates never silently recalculates a confirmed historical charge. Mark conflict/review or require owner re-confirmation. No total inference from unknown currency. Unit price × quantity × billed days must match stated subtotal if present; no silent rounding.
- Unknown amount is null and triggers incomplete cost; do not display full total/net profit as final if there are unresolved cost items. Show known subtotal + 未確認費用, not zero. Separate original payable reconciliation (booth + equipment + deposit, discounts/refund/payment statuses handled as review) from operating cost. Deposit is not operating expense; commission remains separate; do not double count registrationFee alias. Payment/refund events and general expense accounting are out of scope; neither is merged into equipment.

## 3. Cost ownership & legacy compatibility

For Market with equipmentDetails absent/null: existing cost semantics unchanged (legacy read adapter, no write).
For valid version 1 snapshot (including explicitly confirmed empty items): structured equipment amounts are authoritative, not additive to legacy rental amounts. One shared calculator used by form, analytics, reporting, projections/RPCs and any estimated net profit call sites; report completeness is explicit.
For invalid/unsupported-version snapshot: fail closed, no silent fallback to stale legacy values, no save or destructive reset. Show compatibility/review required.

Legacy read-only adapter: one line per old equipment with evidence-free quantity=null; free flag -> included_free, rental positive -> rental, explicit self -> self; old contradictory free flag+positive rent must be shown for owner review, not dropped/normalized. Preserve historical effective amount until explicitly reviewed. Never synthesize old quantities or turn unknown zero into free. No bulk historical migration. Legacy fields remain unchanged on unrelated edits.

For confirmed v1 save, derived compatibility mirrors for supported old categories: sum paid rental amounts only; if paid plus free coexist, legacy free=false (old readers otherwise erase paid fee), new UI reads snapshot and accurately shows both. For wholly free, mirror free=true and rent=0; self -> free=false/rent=0. Unrepresented arbitrary extras cannot be encoded in boothCost or fake rental fields. Therefore legacy readers cannot give accurate full cost for structured markets. **Do not enable any production structured writes until old-client read/write compatibility is demonstrated or a reliable minimum-version/block mechanism is implemented** (including cached PWA and mobile). No assurance currently that such a gate exists. Rejected stale legacy fee updates must preserve offline pending events and surface explicit owner conflict. No implicit server replacement of authoritative structured detail by old fee field updates. New server validation must enforce snapshot/mirror atomic consistency and prevent direct-table bypass, even if old clients send full-row updates. For mixed or incomplete data, do not mark legacy financial display authoritative. No production enable if this is unsolved.

Example: booth 1600, table free1+paid1=200, chair free2+paid2=100, umbrella free, power 150, lunch 240, refundable deposit 500. Equipment 690, fixed cost 2290, payable 2790, commission separate. Legacy mirror table200/free=false, chair100/free=false, other extras 390 not representable in old fixed fields. Historical legacy-only table200+chair100 remains 1900, unchanged unless owner upgrades.

## 4. Offline, event, sync and security boundary

- Add optional equipmentDetails to Market and create/update payload only after schema contract approval. Use one atomic full-snapshot replacement with baseRevision (CAS) and idempotent event ID, not merging arrays by position. Initial conversion uses null base; server validates revision under row lock, enforces owner/market scope and canonical alias, sets monotonic revision. Owner projection and event replay must converge, duplicate retry idempotent, conflict explicit (no last-writer-wins for financial arrays). Need design pending local revisions and rebase after rejection before cloud writes; failed writes remain recoverable. Never overwrite unrelated fee edits or silently drop pending changes. Validate current Market date scope at projection/write boundary.
- Dexie local object field can avoid new index/table; test old v12 snapshot, upgrade/downgrade, owner cache/replay, import/export/restore, account switch, deletion/tombstone and old event ordering. Only introduce Dexie upgrade if necessary; no destructive migrations.
- Supabase: future additive nullable jsonb column, strict validation and owner-only projection trigger similar in concept to 097, but atomic replace not shallow merge. Review direct table privileges/RLS and all owner/staff views, events/RPC, snapshot endpoints. Add migration + rollback strategy; rollback disables writes and retains original data, no automatic DROP. Stage in disposable test DB only after approval. Never apply to prod in this design phase.
- Owner only read/write full snapshot, stall choice and cost breakdown in MVP. Staff retains existing legacy equipment visibility only; no expansion of rental amounts/details or arbitrary add-ons. Do not hide only in UI: exclude whole new fields (camel and snake aliases) from staff market responses and nested event payloads, cache, snapshots, exports and direct routes. Add denylist and server projection tests; verify viewer/operator/manager, revoked/downgraded relationship, staff-to-owner switch and malicious payload. New staff nonfinancial checklist/quantity projection can be separate future decision, not implied by current plan. Existing staff permissions unchanged; update docs/staff-role-permissions.md with proposed contract and later actual implementation.
- Fixed/scheduled markets: legacy defaults unchanged; one-time add-ons not copied across recurrence. Future explicit reusable owner-only template may clone line IDs per occurrence, scope dates/fees to that occurrence, require owner review. No automatic historical rewrites.

## 5. Delivery order & hard gates

P6A: pure versioned validator, legacy adapter and single cost evaluator; test no history change, empty vs absent, unknown price, mixed free/paid, old decimal anomaly, deposit, alias conflicts and overflow. No DB or UI writes. Then enumerate every calculator/report/SQL call site and remove duplicate cost logic only after parity.
P6B: owner-only draft editor/preview and imports mapped to line items; feature remains off for persisted writes. Add/Edit/Detail mobile layout; per-item free/rental/quantity, confirmed cost completeness, independent checkbox, explicit unsupported and invalid. No default bulk overwrite or raw input persistence.
P6C: event/data mapper/local projection, CAS/replay and recoverable offline conflicts. Verify two-device divergence, retry, stale update, field changes, dates and recurrence. Local integration tests.
P6D: staged Supabase migration, authorization, staff sanitizer/role doc, rollback and legacy read/write gate. Validate test DB only. Existing roles unchanged.
P6E: connect full registration parser/preview to v1 persistence and all reports; expand corpus by at least 40 new equipment cases including mixed, incomplete, extra categories and partial dates, include format contrasts without claiming independent families; retain 340 previous gates. Browser mobile and desktop, real copy/paste examples, backup/recovery; full CI and financial parity.
P6F: only after safe deployment compatibility, explicit release review and approval; independent source-family blind evaluation, 500-case target, report known limitations. No production mutation as a side effect of development.

Acceptance: 40/40 existing equipment regression, 0 specified unsafe across 340+ cases; no previously successful regressions; exactly one accounting source per category; no fee erased when free+paid; no unknown presented as zero/final cost; no staff leak or broadened write; no history drift or lost pending events; cloud/local/export/restore and offline parity; no release without old-client handling. A passing unit test alone is not evidence of a production-safe migration.
