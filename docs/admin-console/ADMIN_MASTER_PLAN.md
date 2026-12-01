# 拾光日子 STALLIGHT DAYS — Admin Console v1.1
狀態：V0.0 規格及建置隔離已部分驗收；整體 V0.0 尚未結案，未授權正式環境啟用。基準 8cfba5226b51776f0e292df9d9e3f24571c33d44（2026-12-01）。
本目錄為營運後台規格入口，不能取代既有產品、同步、帳務與原生發布規格。若與 canonical source 不一致，先停止相關實作並更新 ADR／驗收，不修改既有使用者行為來配合後台。
## 目標及邊界
獨立 Web 管理台，管理平台營運，不是攤主 Owner／manager／operator／viewer 的工作台。維持使用者 App 的現有根目錄、Next.js 16.4.6、Node 24、Dexie、Supabase、Capacitor、R2 與共用 domain contracts。候選 apps/admin 獨立部署及 Cookie；不將管理路由、套件、秘密、權限寫入行動端輸出、PWA cache 或使用者 bundle。先通過 build spike；不先搬動根目錄或重構 monorepo。
## 現行商業規格
依 [2026-10-26 三方案](../subscription/SUBSCRIPTION_FEATURE_TIERS_2026_10_26.md) 與 lib/subscription/subscription-plans.ts、subscription-pricing.ts：
| code | 名稱 | 月／年起始牌價 TWD | 範圍 |
|---|---|---|---|
| free | 免費版 | 0 | 市集安排、報名、繳費、準備、私人心得 |
| pro | 輕量版 | 59／588 | 單人銷售、商品、庫存、基本成果、現金核對 |
| team | 高階版 | 249／2490 | 進階分析、PDF、成交照片、owner＋3 協作成員 |
價格版本仍為 candidate，不等同商店已啟用；不復用舊四級方案、10 場／10 商品限制或舊 Founder offer。額度未批准則保持未知。舊價／權益保留。
Native-first Apple／Google；Web ECPay deferred；NewebPay not_selected。依 [金流決策](../subscription/BILLING_PROVIDER_DECISION.md)。subscription_accounts 以 owner_id 為訂閱關聯，先查實際 schema 再定義品牌統計，不能臆造 workspace table。既有 Ledger、capability read model、retained-data rules 為唯一權威；不建立平行 ledger。billing/promotion disconnected 及 Apple runtime disabled 必須保持。
## 14 模組
| ID | 模組 | 第一個可交付切片 | 禁止／依賴 |
|---|---|---|---|
| M01 | 營運總覽 | 註冊／品牌／可證實的活躍及健康指標 | 無資料顯示 unknown，不把贈送列收入 |
| M02 | 會員管理 | 帳號及 owner 關聯、最小化查詢 | 不瀏覽私人交易或 impersonation |
| M03 | Billing & Pricing | 唯讀 ledger、價格與活動草稿、版本歷史 | 商店驗證與 writer gate 前不付款、退款、兌換、發布 |
| M04 | Growth | 方案分級啟用、cohort、來源 | 不收攤主營業明細 |
| M05 | Product Analytics | 事件 allowlist 與去重 | 不重用匿名維運事件作個人追蹤 |
| M06 | Beta | 邀請、資格、回饋 | 內測不等於付費授權 |
| M07 | Release | allowlisted 營運／產品開關與歷史 | 禁止切換 sync、刪帳、金流及資料修復安全 gate |
| M08 | Support | 案件、分類、處理狀態 | 有限資料／使用者授權診斷 |
| M09 | Marketing | 來源、活動、推薦、優惠草稿 | 未驗證 store 限制不可承諾兌換 |
| M10 | Communications | 公告草稿、預覽、排程、撤回 | 不將排程算作送達 |
| M11 | System Health | 現有 health／operational alert 整合 | 不將識別碼寫入維運 log；不執行修復 |
| M12 | Security | MFA、RBAC、稽核、受控操作 | fail-closed、逐請求授權 |
| M13 | Data Governance | 刪帳案件唯讀狀態及阻塞 | 復用原 saga／retention；096/097 candidate 不等同 deployed |
| M14 | Resource & Cost | Supabase、R2、Vercel 用量聚合 | 不讀照片內容／物件 key；成本來源未接通顯示 unknown |
## 必須保留的價格任務
[原始需求](../subscription/SUBSCRIPTION_PRICING_PROMOTION_ADMIN_REQUIREMENTS_2026_10_23.md) ADMIN-PRICE-01~06：新客牌價、優惠銜接價、舊客調價批次、訂戶價格明細、通知同意、限期保價。按平台/地區/幣別/週期版本化；禁止歷史條件原地覆寫。既有月繳至少 60 天可證實通知且符合商店要求後才可調價；年繳維持已付年度；新客調價不影響既有訂戶。草稿→驗證→核准→商店確認→生效；部分失敗、重試、停止、逐戶資格。初期人工商店設定與證據回填；不聲稱後台數字等於商店價格。
## Roadmap
V0.0 基準、安全模型、部署與 DB readback、build isolation spike；V0.1 獨立 shell／RBAC／MFA／audit；V0.2 唯讀會員總覽；V0.3 price draft/version/schedule；V0.4 Beta／allowlisted release；V0.5 growth/events；V0.6 provider-specific billing readback／reconciliation（寫入待 gate）；V0.7 support／announcements／governance；V0.8 health／cost；V0.9 marketing／integration；V1.0 分功能通過發布閘門才啟用。
V0.0 未全通過不進入帶正式資料的開發。可進行無秘密、無遠端 DB 的 isolated spike，但不能聲稱正式可部署。
## 運作制度
以 main 明確 SHA 為基準，獨立 PR；不自動合併或 promote。任務分開記錄 implemented、verified、released，證據必須綁 commit、環境、測試結果。以 [tracker](ADMIN_TASK_TRACKER.md)、[security](ADMIN_SECURITY_MODEL.md)、[gates](ADMIN_RELEASE_GATES.md)、[baseline](ADMIN_BASELINE_AUDIT.md)、[handoff](ADMIN_HANDOFF.md) 為準。

## 2026-12-01 驗收索引
A00-06 已通過 corrected SHA 738b5cb 的完整 CI。以 [V0.0 exit review](ADMIN_V0_0_EXIT_REVIEW.md) 為現行未結案條件，[V0.1 implementation contract](ADMIN_V0_1_IMPLEMENTATION_CONTRACT.md) 為後續候選工作規格。不得把建置證據視為正式權限或真實資料驗收。
