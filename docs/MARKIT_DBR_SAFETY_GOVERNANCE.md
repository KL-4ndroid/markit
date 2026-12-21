# MARKIT DBR V2.2 — 安全治理基準與不可逆風險審查

- 報告編號：MARKIT-DBR-RISK-001
- 治理基準：DBR V2.2 Rev.001（Data Integrity & Safety First）
- 日期：2026-12-18（Asia/Taipei）
- 審查程式基準：`34681a82cfafb57e8cea7aa01dcbdc20e22da5b6`，PR #46，堆疊於 F-01 PR #45。
- 決策：V2.1 技術 PoC PASS；正式發布 NO-GO。V2.2 為後續開發安全治理基準，尚未實作或驗收。
- 使用者要求保存本報告作為未來 Agent 必讀基準。此核准僅限文件保存，不授權資料庫修改、正式部署、啟用刪除引擎、改動憑證或恢復暫停的 PERF 工作。

## 1. 權威及使用方式

所有涉及 Owner View、SQL 效能、歷史事件、權限、資料刪除、同步游標、本機資料重建、Preview/Production 憑證的 DBR 工作，開始前必須閱讀本文件及 `AGENTS.md`。本文件優先於舊 PERF 效能建議；既有更嚴格的安全契約仍有效。不得以效能數據、單一帳號 PoC、歷史 CI 或使用者要求改善速度，推定正式資料庫變更權限。

接手時核對 GitHub 實際 HEAD、PR/CI、正式部署版本、Supabase 目標專案和即時 Schema。每項 PASS 必須具備對應版本、測試證據及日期；缺少證據一律標記 PENDING/BLOCKED。不得把本文件中的候選設計當作已上線。任何未經核准的正式環境變更一律停止。

## 2. 執行摘要與實測基準

| 審查面向 | 狀態 |
|---|---|
| SQL 效能技術方向 | PoC PASS |
| 單一 Owner 完整欄位一致性 | 部分 PASS |
| 增量時間索引 | V2 改良候選初步 PASS |
| 存取契約相容性 | BLOCKED（既有 policy 差異） |
| 多角色、凍結、刪除及擴充性 | PENDING |
| 正式部署 | NO-GO |

PERF-BASELINE-02：使用者在 Preview `34681a8` 的單次 Console 診斷，按登入到最終初始化對話框消失 24.34 秒；完整同步 19.61 秒、歷史下載 11.60 秒、市集補齊 4.57 秒、重播 2.91 秒。782 筆事件，99 筆市集；歷史分頁 500/282/0 筆，其中空頁耗時 5.67 秒。四筆匿名 app.api HTTP 503；缺少 navigation-ready。此數據不代表正式站平均表現；UI milestone 非實際 paint 或可操作時間。

正式 Supabase 專案 market-pulse-collab：PostgreSQL 17.11，審查時 events 4,235、markets 268、products 100，subscription read guard 已啟用。pg_stat_statements 中完整歷史排序分頁 281 次，平均 3,948.54 ms、最大 7,431.93 ms；帶 created_at 增量 493 次，平均 10.87 ms、最大 177.87 ms。這些是不同查詢類型的累計統計，不是受控 A/B。

| 唯讀 SQL 實驗 | 現行 | 初版候選 | 改良 V2 候選 |
|---|---:|---:|---:|
| 完整歷史空頁（OFFSET 1000） | 4,025.32 ms | 54.98 ms | 47.51 ms |
| 增量歷史（另一輪同資料條件） | 15.69 ms | 13.49 ms | 5.81 ms |
| 增量事件掃描 | 8 | 4,235 | 8 |
| 時間索引 | 有 | 無 | 有 |
| 完整事件集合 EXCEPT ALL | 782 筆基準 | 0 差異 | 0 差異 |
| 市集 ID（99 筆） | 1,452.70 ms | 15.48 ms | 尚未安裝 |
| 市集完整資料集合 | 99 筆基準 | 0 差異 | 尚未安裝 |

SQL 實驗為唯讀、單一符合資料規模的帳號；候選以管理端 SELECT 執行，並非同權限角色下已安裝的正式 View。舊空頁查詢掃描 4,235 筆事件後排除 3,453 筆，shared buffer hits 52,916；初版候選 2,519。市集 ID 舊查詢 shared hits 15,182，候選 613。不得將 PoC 數字宣稱為正式部署成效或安全證明。

## 3. 已確認根因與候選設計限制

- `owner_accessible_events` 的現行執行計畫在排除其他帳號資料前執行大量昂貴的 subscription_read_paid、遮罩與 visible_row；空分頁也需完整運算。
- `owner_accessible_markets` 展開 jsonb_populate_record 後大量重複完整資料列轉換及權限運算。
- V2 改良方向：只在單次 SQL 內固定當前 actor 及權限結果；保留時間條件下推與原有所有權、JSON/NULL 遮罩、刪除保護。以條件控制昂貴檢查，不固定整批歷史資料。初版完整歷史 MATERIALIZED CTE 會阻止增量篩選下推，淘汰為正式候選。可另行評估 UNION ALL 分流及複合索引，但需證據，不預先增加複雜度。
- 市集候選每筆只建立一次遮罩後的 JSON，保留現有完整欄位與 visible_row 語意；仍需證明各類過濾、欄位選擇及增量行為不退化。
- Vercel 設定清單顯示 SUPABASE_SECRET_KEY 僅 production，Preview 缺必要伺服器設定可造成 capabilities 503；四筆匿名 503 的實際路徑未確認，不得假定正式環境同樣失敗。
- 不必要的角色、設定、訂閱請求及 speculative paging 已觀察到；第二次角色查詢觸發原因仍未證實。去重不得跨身份、登入世代、權限變更或資料範圍。
- 原有 cursor、重播、同步佇列與安全治理契約不可因效能改寫而變更。不要先做登入 UI 解鎖、保留登出快取、提高資源費用或盲目新增索引。

## 4. P0 現行治理阻擋：帳號刪除引擎契約不一致

正式資料庫現行 View 含 `deletion_engine_private.visible_row(...)`，訂閱函式含 `rpc_allowed` / `assert_rpc`。GitHub 早期 migration 092 並非現行完整安全契約。現行兩個 Owner View owner=postgres，security_barrier=true；非 updatable / insertable。ACL 與資料欄位順序、型別、NULL 語意須保存並審查，不得擴權。

已唯讀確認：
- `deletion_engine_private.assert_catalog()` 比對 `approved_access.contract` 與 `access_catalog()`，不一致會拒絕（engine_unreviewed_access_catalog）。
- `public.bff_account_deletion_engine`、`public.bff_reconcile_deletion_upload` 呼叫 assert_catalog。
- `deletion_release_private.installation` 保存 schema_hash 及部署核准紀錄。
- 現行 approved_access_matches=false：relations 45/45、routines 153/153、triggers 80/80 均一致；policies 90/90 但一項內容不同：`public.market_journals.market_journals_owner_read`。
- `supabase/migrations/098_restore_private_market_journal_owner_reads.sql` 包含相符 Policy 修改；完整部署歷史尚未核實。
- 審查當下 runtime_enabled=false、frozen=0、account_deletion_requests=0。無證據顯示已發生刪除事故；不得據此推斷未來永遠無請求，部署時必須重新檢查。

任何新增/變更 public View、routine、policy 等皆可能改變存取契約；即使結果相同也必須經核准的遷移治理。先獨立審查 098 差異，核對原有 096/097 安裝/回復/指紋腳本。不得將 approved_access 直接覆蓋成 live catalog，不得僅更新 hash 使未審查變更通過，不得停用 assert_catalog 或擅自啟用 runtime。治理鎖、核准前後指紋、精確差異與回復契約須在同一受控程序內處理。

## 5. FMEA：不可逆及連鎖事故

P0 為正式發布阻擋等級，不代表已發生事故。未通過的測試不能以風險評分豁免。

| ID | 風險／事故路徑 | 等級／可回復性 | 必要防護與驗收 |
|---|---|---|---|
| R01 | 所有權 JOIN/CASE 語意改變，跨帳號事件、員工代為操作資料外洩 | P0／已下載資料不可逆 | 保留市集 owner、商品 owner、帳號 actor 歸屬；同角色新舊全欄位比較；負向測試零外洩；保留 security_barrier、ACL、匿名拒絕 |
| R02 | 重建或回復強制清除 IndexedDB，離線銷售、同步佇列、照片及草稿未曾上傳即遺失 | P0／可能永久遺失 | 不新增全量清除；區分已同步投影與未同步原始資料；保留原 pending-write guard，測試待同步 ID、內容與附件守恆 |
| R03 | 舊裝置重送或整庫備份還原，使合法刪除的個資、撤銷權限及凍結資料復活 | P0／可能不可逆 | 保留刪除、凍結與防重送契約；一般回復僅 View+治理；若必須資料救援另行核准，先處理刪除與後續交易，不做無差別 PITR |
| R04 | 事件遺漏、重播順序或 payload 改變，營收、庫存、成本及利潤錯誤 | P0／部分可回復，外部報表可能不可逆 | 完整事件與投影逐欄對照、依賴順序、重播中斷/重試/重複同步；禁止以相同 ID 就認定已修復 |
| R05 | hydration missing 或分頁錯誤排除事件，游標仍越過未落地歷史 | P0／需主動修復 | 明確區分暫時缺失與合法不可見；只越過完整且已處理/合法排除的連續範圍；不完整同步不能回報成功；重試與缺口測試 |
| R06 | View 變更使刪除治理契約失配，刪除/上傳校正拒絕；危險的盲目重簽亦可能擴大權限 | P0／視執行階段 | SAFE-01/02、精確差異審查、同一交易維護核准契約、回復演練、不可繞過 assert_catalog |
| R07 | 分頁間 Pro 降 Free、員工撤權、身份切換，混合權限結果或舊快取外洩 | P0／外洩不可逆 | 每請求服務端權限；同帳號/世代/範圍驗證；過期結果阻擋；按原契約隔離或清理已同步快取，保留待同步；不得以延長權限快取掩蓋 |
| R08 | 舊 PWA 與新 View 欄位、型別、NULL、排序、格式不相容 | P1（資料/權限錯誤升 P0） | 舊正式版、診斷版、新版同時讀取與同步；初期不改 API 或游標協定 |
| R09 | DDL 等鎖、PostgREST schema reload 或長查詢造成服務阻塞 | P1 | 有界 lock_timeout、statement_timeout、治理鎖；不殺正常查詢；交易式替換、失敗中止、讀回及回復演練 |
| R10 | 多帳號長期成長或併發使完整掃描及增量退化 | P1 | 隔離合成資料 10k/100k/500k/1m，並行讀寫及權限變更；多次量測中位數/較慢情境，CPU/IO、索引計畫與 timeout |
| R11 | JSON 欄位、NULL、數值、事件依賴等隱性格式差異 | P1（資料/權限錯誤升 P0） | 全欄位 EXCEPT ALL、型別契約、遮罩、NULL、重複與排序測試，投影 parity |
| R12 | 將 production 高權限 Secret Key 加入未審查 Preview 分支 | P0／可能不可逆 | 隔離資料、最小權限、專用受控測試環境，不複製正式憑證至任意分支，不在前端、Console、報告或 Git 中保存秘密 |

## 6. 已核對的同步原始碼風險

- `lib/sync/owner-pull-service.ts`：先讀 scope，再取市場與歷史、hydrate、canonicalize、replay、reconcile、cursor。canonical 排除 hydration.missing 對應事件，但 latestCreatedAt 從 newEvents 計算。可能跨過未重播事件；這是既有風險而非已證實事故或 DBR 新增錯誤。不能只改成 max(canonical) 就宣稱安全，較晚事件仍可能跨過較早缺口。SAFE/CORE 驗收時先證明不放大；若阻擋則提前修復 SYNC-01。
- `lib/sync/owner-event-replay.ts`：依賴排序、每批 50 筆交易，保護待同步事件；批次原子性不是整次同步原子性。部分批次成功後可能中斷；同 ID 已同步事件通常不重新 replay projection，單純 rollback View 或 reset cursor 不保證修復錯誤投影。
- `lib/sync/owner-market-hydration-service.ts`：查不到的市集標記 missing（deleted or unauthorized），真正查詢錯誤標記 failed；需測試暫時缺失與權限變更間競爭條件。
- `lib/db/clear-user-data.ts`：resetAuthenticatedCache 清除多張資料表與 pending queue/照片/部分草稿；現有 guarded reset/pending-write 防護不可繞過。雲端備份不能復原未上傳的本機資料。
- OFFSET 分頁可能受並發插入、刪除、權限變化影響。Keyset (created_at,id) 為另立任務，需處理微秒、穩定排序、上界/快照語意、去重與重試，不混入首次 View 部署。
- 伺服器權限每請求判斷；跨頁一致性仍要驗證，前端最後一次 scope check 不能單獨消除競爭條件。

## 7. 安全開發順序及 Gate

所有任務維持 PENDING，除明確標注的診斷證據外。只有使用者另行核准方可開始實作。SAFE → CORE → SYNC，避免一次多層變更。若安全測試阻擋，停止後續發布，必要時提前修復同步問題。原 PERF 仍暫停。

| 任務 | 交付及阻擋條件 |
|---|---|
| SAFE-01 | 現行 Schema、View/RLS、欄位型別、ACL/owner/security_barrier、依賴、刪除治理指紋盤點；目前已有部分唯讀證據 |
| SAFE-02 | 098 Policy 差異獨立審查與核准治理處理；既有差異未解決禁止正式發布 |
| SAFE-03 | 備份可用性、精確 rollback、資料與本機保護程序；備份實際可用性未確認 |
| SAFE-04 | 隔離合成資料環境，明確目標身分/角色，無正式資料破壞性測試 |
| CORE-01 | 歷史事件 V2 View 候選，保留時間條件下推及遮罩/刪除語意 |
| CORE-02 | 市集 View 候選，消除重複 JSON 運算，保留欄位與安全契約 |
| CORE-03 | 同一實際角色的完整新舊資料集合 parity、分頁排序/數值/NULL/payload 比較 |
| CORE-04 | Free/Pro/Team Owner、Viewer/Operator/Manager、無關帳號、anon、撤權與降級負向測試 |
| CORE-05 | 凍結、刪除申請、執行、重試、已刪除、舊裝置重送測試，治理契約 readback |
| CORE-06 | 完整及增量 SQL、10k/100k/500k/1m 隔離壓力；並發讀寫、超時與時間索引防退化 |
| CORE-07 | 舊 PWA/正式版/診斷版相容，完整事件 replay/庫存/營收/統計 parity，離線及中斷測試 |
| CORE-08 | 安裝及 rollback 演練；核准前後指紋與允許差異；Schema drift 即中止 |
| CORE-09 | 受控正式部署（必須另行核准，前述 PASS；不得主動部署） |
| SYNC-01 | 游標完整性、部分 replay/遺漏恢復；部署前先驗證風險，若阻擋提前修復 |
| SYNC-02 | Preview capabilities 503 / 安全請求去重 / 分頁改善；不共享正式憑證或降低權限 |
| SYNC-03 | 登入、離線、跨帳號、實機集中驗收，重新量測完整登入及 UI 狀態 |

### 安全及效能通過門檻

- 新舊授權資料完整欄位一致；對未授權資料零額外回傳；各方案遮罩及凍結結果一致；不依賴單一帳號、只比筆數或 admin 角色。
- 事件、庫存、營收、成本利潤、交易筆數、tombstone、市集商品投影、重複同步結果零差異；未同步事件、照片與草稿按原契約守恆。
- 增量同步不得顯著退化，且使用合理索引；完整歷史 SQL 目標 200ms 內，市集 ID 50ms 內，完整市集 200ms 內，增量 50ms 內。數值為工程目標而非已達成結果，需多次量測與壓力分布。
- 完整登入工程目標 7 秒內（理想 4 秒），訂閱 API 正常，權限與資料安全優先。Preview 與 production 環境及實際版本分開記錄。
- 任何資料遺失、跨帳號存取、錯誤權限、刪除保護失效、不可重試缺口、未知 Schema 差異，均 NO-GO。

## 8. 不可妥協紅線（RULE-01～10）

1. 不得刪除正式歷史事件以改善效能。
2. 不得停用 RLS、帳號刪除保護或治理檢查。
3. 不得擴大任何帳號的資料存取範圍。
4. 不得擅自清除 IndexedDB、未同步事件、照片或草稿。
5. 不得在資料不完整時錯誤推進同步游標或標記同步成功。
6. 不得復活已合法完成刪除的資料。
7. 不得自動核准未知 Schema 差異或盲目重簽契約。
8. 不得將正式 Secret Key 暴露於前端、任意 Preview、診斷、日誌或 Git。
9. 不得將 SQL 執行成功、PoC 或 CI 成功等同完整安全驗收。
10. 不得在精確回復演練及另行核准前正式遷移。

## 9. 安裝、回復與事故處理

部署前重新確認刪除 runtime/請求/凍結、Schema 指紋、基準 App 及依賴，遵守現有遷移治理鎖；交易式替換與治理更新，不 DROP CASCADE、不刪資料、不移除原有安全條件。以短鎖等待及執行上限失敗即中止；不以殺除正常查詢作為常態策略。保留完整原始 View 定義、ACL/owner、核准契約及版本指紋，回復必須檢查當前版本與差異，避免覆蓋第三方後續變更。PostgREST schema reload 和現行/舊客戶端驗收須納入。

若發現異常：停止後續發布及任何會擴大事故的操作；在授權範圍內先隔離風險，保存最小化證據，釐清受影響範圍。回復 View 不等於回復已下載的資料、已寫入的本機投影或已跳過的游標。資料外洩、遺失、刪除復活等須另立事故處理與核准修復；不得擅自整庫還原、全量清快取或重送事件。

## 10. 證據索引與接手狀態

原始碼（審查基準 34681a8）：
- `supabase/migrations/092_subscription_retained_data_reads.sql`
- `supabase/migrations/098_restore_private_market_journal_owner_reads.sql`
- `docs/subscription/candidate/096_account_deletion_candidate.sql`
- `docs/subscription/candidate/097_deletion_compat_production.sql` / readback / rollback
- `supabase/verification/096_account_deletion_target_readonly.sql`
- `lib/sync/owner-pull-service.ts`、`owner-market-hydration-service.ts`、`owner-event-replay.ts`、`sync-cursor-service.ts`、`bounded-cloud-reading.ts`
- `lib/db/clear-user-data.ts`、`lib/subscription/read-access.ts`
- `app/api/account-capabilities/route.ts`、`lib/subscription/account-capability-storage.server.ts`
- `docs/MARKIT_LOGIN_PERF_HANDOFF.md`

本報告引用 2026-12-17 至 18 的唯讀實測及原始碼審查，未保存個資、憑證或事件 payload。精確 SQL 執行計畫、候選實作檔、多角色測試輸出、備份/回復及部署核准尚待產生，不可宣稱已有。當前狀態：**DBR V2.2 治理基準已記錄；實作未授權；Production NO-GO。** 下一個獲核准的 DBR 任務應從 SAFE-01、SAFE-02 開始。

優先順序：資料不得遺失、不得外洩、權限正確、可回復；上述皆為必要條件，效能改善不得豁免。

## 11. SAFE-03 集中複審完成（2026-12-21）與適用界線決策

- 主理人陳冠麟改指定 Muse（毛毛）為本次 SAFE-03 集中複審者與後續執行者，取代原 Codex `bk08_independent`（Codex 無額度）。複審逐份核對本文件 §5/§7/§8/§9 與證據登記原文，六項缺口（快照後交易完整性、刪除/撤權排除、受管依賴復原、單一電腦損失、外部物件與未同步資料、App 退版/View/098 界線）全數 BLOCKED，證據部分成立範圍已逐項界定。
- 主理人明文核准縮小 SAFE-03 適用界線為「App-only 發布單位」閘門：無 DB migration、無治理契約變更、無資料倒帶。災難復原與結構回復（View/098/CORE）維持 BLOCKED 並記錄殘餘風險；此決策不是靠改名豁免 P0，缺口 01–05 的最少剩餘證據仍列管（快照分界與權威來源對帳、刪除/撤權權威紀錄可用性、受管依賴逐項分類、第二副本或風險接受與保留期 30/365 天裁決、R2 位元組驗證或維持不可見閘門）。
- App-only 閘門待 SYNC-01/02 證實（相容、本機持久化與待送守恆、登入效能量測）。BK08 維持 BLOCKED，CORE 暫置，Production NO-GO。合併、部署、正式資料修改仍須主理人逐批核准。
