# owner_accessible_markets 正式安裝台帳 — 2026-12-23

狀態：已安裝正式 DB（market-pulse-collab / main PRODUCTION），經 Mason 核准，先評估影響範圍後執行。本文件為 repo 台帳補記，避免 repo 與正式 DB 漂移；不是 migration，不得自動執行。

## 問題與修法

- 原 view 定義 19,674 字、47 欄，每欄重做 `CASE WHEN subscription_read_paid(auth.uid()) ...` 共 47 次付費檢查（外加 owner 過濾），即使只 select id 也無法修剪。
- 修法：內層 `CROSS JOIN LATERAL (SELECT (SELECT public.subscription_read_paid(auth.uid()) AS paid_flag) AS paid) p` 將純量子查詢集中計算一次（InitPlan），付費檢查 47 次 → 1 次；新定義 3,079 字。
- 遮罩 4 欄改 `CASE WHEN p.paid THEN m.<欄> ELSE NULL END::<原型別>`：`total_revenue`、`total_profit`、`total_interactions`、`total_deals`（未付費 → NULL，語意不變）。
- 其餘欄位直接取 `m.<欄>`；保留 `WHERE m.owner_id = auth.uid()` 與外層 `deletion_engine_private.visible_row(to_jsonb(visible.*))`。

## 驗證（安裝當下）

- 47 欄名稱/型別/順序簽章與備份相同；ACL 與備份相同（postgres/authenticated/service_role 原權限，未收斂）；reloptions `{security_barrier=true}`。
- `subscription_read_paid` 僅出現 1 次；`p.paid` 引用 4 次、ELSE NULL 4 次；visible_row 與 owner 過濾存在。
- 同一模擬 owner 改版前後皆 100 筆、paid=true、4 遮罩欄皆非 NULL。
- EXPLAIN (ANALYZE, BUFFERS)：Execution Time 1496.135 ms → Aggregate actual 16.310 ms（約 90 倍；兩次量測口徑略有不同）。InitPlan 1 / Result loops=1，純量只算一次。
- 正式 trace 同步總耗時 13.1s → 5.9s（與 events view 安裝合計效果）。
- 限制：subscription_read_paid 在 p_owner=auth.uid() 時回 true，真實 owner 無法觸發未付費遮罩情境；遮罩 CASE 邏輯以定義檢查確認保留。

## 備份與回復

- 原定義備份表：`deletion_engine_private.owner_accessible_markets_def_backup_20261223`（啟用 RLS、revoke public/anon/authenticated；含原定義 1 筆、reloptions、ACL、47 欄簽章）。
- 回復方式：以備份表 definition 重建 view（`CREATE OR REPLACE VIEW ... AS <備份定義>`），並確認 security_barrier 與 ACL 與備份一致。回復屬正式 DB 變更，須另獲 Mason 核准。

## 殘餘事項

- ACL 過寬（authenticated=arwdxtm 含寫入類權限）未收斂為唯讀，待核准後處理。
- repo migration 與正式 DB 現況（events + markets 兩處 view）不一致，本台帳與 docs/rca06/install-review.sql / rollback-review.sql 為現行記錄；install SQL guard 預期「未安裝」定義，對現行正式 DB 執行會被 guard 擋下（正確行為）。
