# MARKIT V3｜功能、入口與資料流對照

## 2026-12-29　表單與權限接續

| 編號 | 入口與行為 | 程式位置 |
|---|---|---|
| G01、G14 | 同一個已授權的主理人切回前景。角色與方案確認分段進行，方案未回覆時暫停付費操作。 | `hooks/useAccountCapabilities.ts`、`components/subscription/SubscriptionSurfaceGate.tsx` |
| G04、S07 | 商品清單新增與詳情編輯。確認中保留同一份輸入。新增表單可重開草稿，編輯既有商品僅保護當次畫面。 | `app/products/page.tsx`、`components/products/{AddProductForm,EditProductForm,ProductDetailScreen}.tsx` |
| M06、M09 | 市集 → 新增營業。固定營業可暫存據點、地區、地址、星期、日期、時間與共用預設。單次沿用原機制。 | `components/recurring-operations/FixedScheduleForm.tsx`、`hooks/useCreationDraft.ts`、`lib/creation-drafts.ts` |
| M18、S11 | 市集補登維持同一帳號和場次，重查期間保留當次編輯且暫停送出。 | `components/markets/MarketDetailScreen.tsx` |

## 2026-12-29　同帳號返回前景

| 路徑 | 處理方式 | 保護條件 |
|---|---|---|
| 共用頁面 | RoleProvider 觸發權限查核，SyncProvider 暫停已載入主理人的同步工作 | 先使舊工作失效。首次載入、登出、切換帳號或改變角色仍走原本的隔離流程 |
| 市集 → 新增營業 → 單次營業／每週固定 | 編輯器獨立於清單載入畫面，保留元件與輸入位置 | 查核完成前不可提交，失敗可由表單再次確認權限 |
| 市集 → 固定安排 | 編輯狀態綁定主理人，資料與寫入仍需確認權限 | 切換身分後卸載原表單 |
| 商品 → 新增商品 | 維持相同帳號已開啟的清單及表單 | 角色、方案、第二次確認均受限制，未授予新路徑存取權 |
| 市集詳情 → 補登收入 | 在同一主理人與市集保留已開啟的編輯視窗 | 原有交易權限、金額與核對邏輯不變 |

**Phase 0 · 2026-12-27 · `b99aee63`**  
盤點 28 個一般頁面檔、5 個 Web 專用頁面檔、1 個行動冒煙測試頁面檔，整理為 **65 條功能對照**。M01–M25 看場次，S01–S18 看交易與資料，G01–G22 看全站。跨區能力分別記下入口與處理責任，並非 65 個獨立服務。V3 欄皆為提案。可達性以源碼追蹤為主，只有[開發日誌](DEVELOPMENT_LOG.md)明列的項目做過執行驗證。

## 路由索引

路徑相對 `app/`，`/` 為首頁。表中位置指舊版入口，保留目的地與資料權限，手機版可重排流程。

| 入口 | 功能組 | 新版應保留的工作 |
|---|---|---|
| `/` | M01–04、M11、G01–02 | 登入、今日主次場、提醒、同步與收攤組 |
| `/markets`、`/markets/detail` | M01–25、S01–18 | 分組清單、新增及同一個場次工作區 |
| `/markets/schedules`、`/markets/regions`、`/markets/journals` | M08–11、M24、G05–07 | 固定安排、縣市整理及私人心得總覽 |
| `/products`、`/products/detail` | S03、S06–08、G04 | 查價、商品、封面、庫存、回本單 |
| `/analytics`、`/reports/settlement` | M19–25、G08–10 | 依方案分流本月紀錄與分析、完整報告、PDF |
| `/settings`、`/settings/account`、`/settings/sales`、`/settings/app` | G11–19 | 更多、品牌、互動、成交照、主題、同步與 App |
| `/settings/team`、`/staff`、`/join`、`/subscription` | G14–16 | 團隊、舊入口、邀請及權益狀態 |
| `/settings/account/deletion`、`/account-deletion`、`/settings/data`、`/recovery` | G20–21 | 公開說明、本人受控流程、隔離工具及救援 |
| `/about`、`/support`、`/privacy`、`/terms` | G19–20 | 保留公開及未登入路徑 |
| `/demo`、`/tools/market-text-import-lab` | G22、M07 | 展示與實驗室，維持原開放範圍，不能取代產品 |
| Web 專用 `/markets/[id]`、`/products/[id]` | G03、M12 | 舊網址轉靜態詳情，目標重驗身分與任務 |
| Web 專用 `/debug/flicker-test`、`/debug/sales-photo-evidence`、`/debug/staff-role-test` 及 `mobile-runtime-smoke/page.smoke.tsx` | G22 | 前三者為除錯檔，最後一項為特定建置測試檔，均不新增正式入口 |

另核對 `app/api` 的 17 個 route 檔。帳號權益與刪除 4、成交照片 3 與到期工作 1、商品圖 5、營運事件同步 1、開發用訂閱測試 2、健康檢查 1。獨立 `apps/admin` 與原生包裝維持隔離。此為依賴邊界清冊，未以實際請求測試後端。掃描到 `components/` 下 241 個 TSX 檔，以下依使用情境歸類，沒有宣稱所有元件都已逐一掛載。

## 既有架構與重複處

| 責任 | 主線目前怎麼做 | 建議共用邊界 |
|---|---|---|
| 場次及日期 | `useMarketsQuery` → 今日模型或清單分組 → `buildMarketDetailHref` → `MarketDetailScreen`。時段已有 `resolveMarketOperatingSession`，兩個列表先按裝置日過濾 | 保留資料取得與合法時段規則。選場、顯示日期與預設任務採同一判定，查閱日另存 |
| 身分及授權 | AppChrome、RoleGuard、SubscriptionExperienceProvider、各場資料範圍、員工能力與事件檢查分層。今日與工作區判定不一致 | 取交集，輸出各動作與資料可見度。不得用單一 canRecord 或 cache 判斷全部 |
| 任務及返回 | `task` 為自由字串，頁籤和模式常只在初始化讀取。商品與心得各建返回參數，報告另用 `lib/reporting/settlement-report-navigation.ts` | 保留六種 returnTo 及報告上下文。以受限任務清單接回場日、次級目的和一次性開啟 |
| 面板與輸入 | 手機 OperatingMarketWorkbench 掌握模式，桌機 TransactionWorkspace 自行選模式。兩模式各自管理處理中、輸入、通知與成功清理 | 將 UI 狀態移到已驗證的場次範圍，只掛一個可送出介面。兩種輸入各自驗證，交給同一成交服務 |
| 本機交易 | `recordDealWithOptionalSalesPhotoEvidence` → `recordDeal` → `recordEvent` → 同一 Dexie transaction 寫 events、更新市場、商品和 dailyStats，成功後觸發同步 | 保留快照、事件識別及原子性。UI 不另算或寫第二份營收。補登、互動、刪除仍走原事件 |
| 照片、待送、統計 | `sale-completion-flow` 管理拍攝狀態。待補、上傳、照片保留、帳務事件、現金草稿和心得有不同完成條件 | 共用狀態來源與原事件 ID，分開顯示待補／待傳／已記錄／已同步。首次同步未齊不顯示零 |
| 跨頁表單與平台 | 既有表單排程、現金與財務覆核草稿、清單 SessionStatePort、可視高度、平台相機與檔案各有用途 | 借用生命週期與平台介面，不混存不同草稿。平台依賴限 `lib/platform`，保留 PWA 更新、前背景及軟鍵盤處理 |

### 任務相容表

| 任務／狀態 | 目前或擬議 | 可用落點與限制 |
|---|---|---|
| 無 task | 現有 | 以時段和角色取預設頁。若剛結束一天且尚有下次，V3 提供當日回顧與準備兩個明確目的 |
| `quick-checkout`、`products` | 現有 | 分別明確指定快速、商品。主理人手機接兩者，員工初值僅接商品。桌機須測明確快速的重入 |
| `pending-photos` | 現有 | 該場合法待補，按拍攝人和來源裝置重驗。不重開成交 |
| `performance`、`costs`、`journal`、`registration` | 現有 | 前三者對應回顧子區，最後一項對應管理。心得另驗開關與非付費路徑，固定安排不套一般報名 |
| `checkout`、`day-review` | 開發包提案，主線未實作 | 前者取成功偏好，後者需合法查閱日。員工只進可讀紀錄，未授權返回允許區域 |
| `today / markets / journals / records / analytics / account` | 來源白名單 | 未知來源回市集，不執行任意 URL。報告另存 fromReport、期間、展開數、排序、焦點及 reportDate。現有商品回程只帶場次、來源及 products |
| 同一頁更換參數、重新整理、歷史返回 | 整合必驗 | 以新的場次、日與任務重新判定。已處理意圖不自行重開，無效或過期任務不升權、不誤用其他場草稿 |

下表使用檔名縮寫時，TSX 可在 `components/markets`、`components/sales`、`components/settings` 等同名元件定位，領域函式放在 `lib`。所有行號對應上列 commit。

## 身分、方案與資料可見度

以下為 `b99aee63` 的原始碼審查。每次進場、提交、前景恢復、返回及身分改變，都應沿用有效授權。區分「可看這個場次」「能寫哪一個事件」「能讀到哪些金額」與「功能目前有沒有啟用」。

| 身分或狀態 | 可用範圍 | V3 必須保留的界線 |
|---|---|---|
| 主理人免費版 `free` | 今日、市集、更多。報名繳費、安排、準備待辦、日程與私人心得，可處理營業狀態 | 不開放銷售記錄、商品目錄、付費分析、團隊與成交照片。保留 `FreeMarketWorkspace` 的安排／心得與封存唯讀狀態。新手免建商品記帳須先有記帳權 |
| 主理人輕量版 `pro → light` | 增商品庫存與封面、成交、互動、單場回顧、選填現金核對、當月紀錄 | `/analytics` 落在基本營業紀錄，不能直達跨場進階分析、完整報告、團隊或成交照片。商品封面與成交照片分開授權 |
| 主理人高階版 `team → advanced` | 另有進階分析、報告、PDF、成交照片與團隊 | 仍驗活動權益、啟用開關、原品牌、所屬場次及資料完整性。Excel 標為 coming_soon，席次候選值不作新限制 |
| 有效團隊 viewer | 可見場次與商品，依實際資料層級顯示 | 不給成交、互動、勾待辦或編輯。一般 viewer 的資料層級為 0，不顯示銷售明細、財務摘要或把受限資料當 0 |
| 有效團隊 operator | 允許時可成交、互動、勾待辦。本人當日紀錄刪除受限。員工補照限該場、品牌、本人及本機來源 | 明細另驗授權新鮮且 `syncInfoLevel >= 2`。有權讀紀錄才顯示該路徑的分日明細，補登另須可記帳。無財務、私人心得、團隊管理及修復權 |
| 有效團隊 manager | 另可管理待辦和交接，編輯既有市集日期／營業時段／備註及商品售價／庫存／不限庫存／說明／上架狀態等開放欄位 | 不授予新增或刪除整場／商品、成本利潤、現金、私人心得或品牌管理權。開攤、修改及刪除的 UI 和寫入限制有落差，見下方 |
| 載入、拒絕、關係待接受、停權、撤權、過期、離線 | 僅保留已確認可見內容與安全重試／返回路徑 | 未取得有效依據前不交易，不以舊導覽、URL、模擬或快取提權。降級保留原資料和待送項，恢復高階後還須主理人逐一恢復成員。離線逐項沿用原有效性檢查，不延長租期 |

**判斷依據**

- `components/AppChrome.tsx:84–100` 串起登入、角色、方案、首次同步和各路由限制。`components/subscription/SubscriptionExperienceProvider.tsx:17–39` 只為已確認主理人讀方案，`navigationTier` 允許刷新期間保持導覽。員工使用原關係及能力，套主理人 `canRecord` 會誤封。反向用導覽值放行會在刷新時誤授權。
- `lib/subscription/subscription-plans.ts:53–129`、`experience.ts:7–12`、`surface-access.ts:7–16`、`subscription-access.ts:58–133` 與 `read-access.ts:22–38` 各有方案定義、體驗、頁面、能力與同步範圍。基礎範圍可續傳白名單事件，不能順帶送出或捨棄付費事件。舊照片讀／刪及既有 PDF 的保留操作不得推廣為建立與替換權，並須核對畫面、資料層和服務實際允許範圍。
- `lib/permissions/role-capabilities.ts:106–128`、`role-freshness.ts:45–98,196–270`、`cached-entity-access.ts:4–12` 搭配 `components/markets/StaffMarketDetailView.tsx:105–129,190–207,485–512,617–625`。角色與資料層級不一致時不可推定讀權，`staff-role-consistency.ts:3–10` 僅診斷。已售量另驗 `staffSalesProjectionReady`，見 `app/products/page.tsx:503–511`。

### 權限與入口落差

1. **今日捷徑缺角色與方案條件。** `app/page.tsx:297–307` 一律傳快速收款，`components/home/TodayMarketCard.tsx:79–94` 按營業狀態顯示互動、收款。`components/sales/InteractionButtons.tsx:84` 會呼叫互動寫入。用免費版、viewer、驗證失效做負測，兩入口均應避免無效動作，拒絕時事件、庫存和日計零變更。隔離元件已重現可點捷徑與互動替身呼叫，尚未證實正式越權。
2. **經理開攤按鈕與寫入欄位不一致。** `StaffMarketDetailView.tsx:152–166,370–372` 用 `canEditMarketBasic` 提前開始，`lib/db/hooks.ts:320–328` 寫 `market_updated` 的 `operationPhase` 和 `operationSessionDate`，兩者均不在 `role-freshness.ts:79–89,143–157,255–261` 的白名單。今日固定場另走 `app/page.tsx:196–201,222–237` 與 `hooks.ts:211–212` 的 `market_started`，該事件為主理人限定。按原寫入範圍規劃可用動作，勿自行擴權。
3. **員工更正與刪除不能用一個「可管理」開關。** `StaffMarketDetailView.tsx:122–129,412–416,485–491` 讀取編輯能力，但未見該變數掛至修改流程。刪除只有非經理傳本人 ID，兩者均要求當日。`lib/markets/event-deletion-service.ts:55–70` 依事件時間戳與當地日判定。與 `lib/permissions/staff-access-presentation.ts:14` 本人文案不同。分別驗本人、他人、跨午夜、補登和伺服端核准範圍，不直接把刪除日改為營業日。
4. **離線授權不等同離線可寫。** `lib/subscription/experience.ts:7–12` 要求 fresh，`subscription-capabilities.ts:152–178` 另有 offline_lease。`lib/db/events.ts:414–437` 取不到使用者時可能沿用 local，`role-freshness.ts:217–226` 對缺少或不符快取會返回。需隔離驗證既有角色守門與送出前失效，避免新 UI 單靠 writer 判權。未驗真離線重開或資料庫拒絕。
5. **帳號現金草稿缺指定日落點。** `components/settings/CashDraftList.tsx:25–30` 顯示日期，卻只傳場次和 `returnTo=account`。另有舊 Web 市集網址只轉送 task。V3 應用允許清單帶回指定日的原任務，失效只顯示安全返回，保留原草稿。
6. **背景驗證時，掛載中不表示可操作。** `lib/permissions/role-refresh-state.ts:70–99` 在刷新或失敗時可保留子樹，但有效授權為 false。`lib/role-context.tsx:79–85` 的 isLoading 只反映阻斷式等待，`components/auth/RoleGuard.tsx:14–32` 以 inert 鎖容器。須另驗 `OperatingMarketWorkbench.tsx:99–147` 等可能經 Portal 掛在容器外的面板、鍵盤與延遲回呼。不得僅靠遮罩防止送單或洩漏摘要。

## 全站功能對照

| ID | 舊入口與行為 | 權限與時機 | V3 去處和返回 | 共用服務或關鍵檔案 | 回歸要點 |
|---|---|---|---|---|---|
| G01 | 首頁、登入／註冊、記住信箱、工作階段到期、首次同步 | 公開頁與受保護頁分流 | 登入完成回原合法工作，驗證中不顯示舊帳 | `components/AppChrome.tsx:61–106`、`components/auth/LoginModal.tsx:96–203` | 登入慢、取消、失敗、切帳、首同步離線及恢復 |
| G02 | 底列及桌面側欄的今日／市集／商品／分析或紀錄／更多 | 依身分與方案，員工無全站分析 | 保留全站目的地，離場回原來源，覆蓋時底列不可聚焦 | `components/BottomNavigation.tsx:24–50`、`lib/navigation/app-navigation.ts:11–72` | 刷新不閃敏感項，返回與目前頁一致 |
| G03 | 市集／商品舊 Web 詳情網址 | 僅跳轉，目標頁重驗 | 同一靜態詳情，再回合法來源 | `app/markets/[id]/page.web.tsx:10–17`、`app/products/[id]/page.web.tsx:9–15` | 舊書籤、無效任務、缺來源、Web 與行動包 |
| G04 | 商品清單、搜尋、分類、停售、封面、庫存、查價與詳情 | 有權主理人，員工限開放品項與欄位 | 全站商品或場次捷徑，回原篩選和本單 | `app/products/page.tsx:126–157,206–234,335–387,483–527` | 員工不看停售、成本和未就緒已售量，不可由新增捷徑提權 |
| G05 | 市集縣市批次整理、預覽與補填 | 已確認主理人，依功能開關 | 更多 → 市集縣市整理，回原入口 | `app/markets/regions/page.tsx:42–55,169–221` | 版本衝突不部分覆寫，不能改地點與收入 |
| G06 | 心得總覽、日期搜尋、指定場次、續寫與衝突 | 各方案原主理人，私人資料 | 回顧 → 心得或全站心得 → 原場，再回心得清單 | `app/markets/journals/page.tsx:12–19`、`components/markets/MarketJournalWorkspace.tsx:38,131–153,354–368,546–568` | 員工不可讀，遺失來源、已刪版本、離線草稿可辨 |
| G07 | 從已保存心得另建待辦 | 主理人，功能啟用，無未解草稿 | 心得 → 選擇文字、目標場、預覽確認 → 原心得 | `components/markets/MarketJournalWorkspace.tsx:424,575–592`、`lib/markets/owner-followup.ts` | 不複製原文或私有識別到團隊，重送不重複 |
| G08 | 輕量版「紀錄」查看本月營業資料 | 輕量主理人 | 全站紀錄 → 單場成果 → 紀錄 | `components/subscription/BasicBusinessSummary.tsx:30`、`components/analytics/MonthlySalesRecords.tsx:13–48` | 保留 performance 與 records，空白、未齊、零收入分開 |
| G09 | 分析摘要、趨勢、商品、縣市、進階、跨場比較 | 高階主理人，依資料量和能力 | 全站分析 → 指定場 → 分析原條件 | `app/analytics/page.tsx:119–124,154–193,289–403,452–479,606–711` | 日期篩選、成本未齊、樣本不足、圖表與表格等值 |
| G10 | 完整報告、期間比較、閱讀器、預覽／儲存 PDF | 高階主理人，報告及 PDF 分權 | 分析 → 完整報告 → 原分析 | `components/reports/settlement/SettlementReportScreen.tsx:46–102,221–284`、`SettlementReportReader.tsx:175` | 五頁 PDF 與畫面金額一致、列數限制與全文、字型、預覽失敗與儲存取消。勿啟用 Excel |
| G11 | 更多、帳號與同步、上次同步、錯誤重試 | 登入者各自範圍 | 全站狀態 → 帳號與同步 → 原任務 | `app/settings/page.tsx:99–122`、`components/settings/AccountSyncPanel.tsx:43–54,145–182` | 待同步筆數不涵蓋照片、心得和現金草稿，零筆不可推定全部送達 |
| G12 | 帳號查看未送現金草稿、回場或捨棄 | 原主理人，按場與日隔離 | 帳號 → 指定日現金 → 帳號 | `components/settings/CashDraftList.tsx:17–30` | 來源無法讀、降級、跨日、捨棄不改已同步資料 |
| G13 | 登出、未送資料阻擋、取消與明確捨棄 | 本人，依各類待送保護 | 帳號 → 確認或取消 → 安全離開或續做 | `components/settings/AccountSyncPanel.tsx:56–95,185–210`、`lib/sync/local-pending-write-report.ts` | 不把草稿當已上傳，不以 UI 退版清除本機資料 |
| G14 | 方案中心、來源、有效期、重新檢查、待同步與成員恢復 | 依身分、權益和執行開關 | 更多／帳號 → 方案 → 原入口或團隊 | `app/subscription/page.tsx:41–48`、`components/subscription/SubscriptionAccountSummary.tsx:62–130` | 模擬不授權，過期與暫不可確認分開，未啟用購買／恢復不得開通 |
| G15 | 團隊名單、邀請、複製／刪連結、取消、角色、移除、逐人恢復。舊 /staff | 高階主理人驗協作與經理能力，員工看自身範圍 | 更多 → 團隊與權限，操作後保留名單位置 | `app/staff/page.tsx:15`、`app/settings/team/page.tsx:36–71,121–165`、`components/settings/StaffManagement.tsx:494–644,753–781` | 邀請待接受、關係不一致、停權復權、移除確認 |
| G16 | 邀請連結、接受、註冊、登入或切換帳號 | /join 公開流程，接受需正確身分及有效邀請 | 加入 → 驗證關係 → 今日。失敗留原狀 | `app/join/page.tsx:98–134,242–278`、`components/auth/LoginModal.tsx:159–203` | 過期、撤回、切帳前待送阻擋、註冊成功但加入失敗 |
| G17 | 品牌、互動按鈕與成交照片設定 | 主理人，互動需可記帳、照片需高階 | 更多 → 依方案呈現的營運設定，從現場來則回原任務 | `app/settings/sales/page.tsx:24–48`、`lib/subscription/ui-presentation.ts:5–8` | 品牌名稱與報告連動，照片設定不改舊成交快照 |
| G18 | 個人化外觀、預設與自訂、預覽、配色匯入匯出 | 本機個人化設定 | 更多 → 外觀與主題，關閉回觸發點 | `app/settings/page.tsx:30`、`components/dev/ThemeLab.tsx:181–247` | 霧藍沿用設計變數，保留舊主題、對比、還原與本機收藏 |
| G19 | 安裝 PWA、版本、關於、支援、隱私和條款 | 設定及獨立公開文件 | 更多 → App 與版本 → 原頁，公開網址可獨立開啟 | `app/settings/app/page.tsx:43–86`、`lib/navigation/public-route.ts:1–10` | 未登入、安裝不可用、離線、更新中斷不破壞草稿 |
| G20 | 公開刪帳說明、支援、條件式申請／確認／撤回 | 本人，須符合既有執行開關及再驗證 | /account-deletion 或帳號 → 受控流程 → 帳號 | `app/account-deletion/page.tsx:8–18`、`app/settings/account/page.tsx:23`、`lib/subscription/account-deletion-workflow-gate.ts:4–14` | 未開放保留支援，待送阻擋，不代取消商店訂閱，不跑正式刪除 |
| G21 | 測試資料工具、檢查、救援備份、統計／商品修復、清除本機 | 測試設定開啟且主理人，/recovery 另有付費門檻 | 原受控設定 → 救援 → 原頁，不放入一般管理 | `proxy.ts:7–25`、`app/settings/data/page.tsx:73–113`、`app/recovery/page.tsx:14–20,83–113` | 正式關閉時 404，保留預覽、備份、確認與阻擋，僅隔離驗證 |
| G22 | /demo、文字匯入實驗室、三個 debug 頁及獨立管理端 | 展示、測試與管理端彼此隔離 | 各保留原邊界。產品文字匯入仍在市集 | `lib/navigation/public-route.ts:1–10`、`app/settings/app/page.tsx:45–48`、`proxy.ts:7–25`、`apps/admin/README.md` | 示範身分不寫實帳，不公開測試工具，不把試用工具列植入產品 |

部分測試未納入預設清單，產品測試索引見 `scripts/test-files.txt`。G01–G04 查 `role-refresh-state`、`app-navigation`、`p5-product-detail-staff-gate`。G05–G10 查 `market-journal-persistence`、`market-journal-routing`、`basic-business-summary`、`region-analytics`、`analytics-data-completeness`、`settlement-report-subscription-access` 與 PDF 系列。G11–G22 查 `settings-navigation`、`settings-information-architecture`、`staff-role-consistency`、`p5-4d-role-freshness-gate`、`theme-lab`、`public-legal-support`。列名表示可追溯測試，執行結果以本次日誌為準。

## 今日、市集與場次工作區

下表用 `D` 指 `components/markets/MarketDetailScreen.tsx`，`S` 指同目錄的 `StaffMarketDetailView.tsx`，`F` 指 `FreeMarketWorkspace.tsx`。「可記帳」仍受身分、品牌、方案、授權新鮮度與該日狀態限制。欄內行號依 `b99aee63`，V3 欄為提案。

| ID | 舊入口與行為 | 權限與時機 | V3 去處和返回 | 共用服務或關鍵檔案 | 回歸要點 |
|---|---|---|---|---|---|
| M01 | 今日主場、同日其他場、收攤組、近期與無安排 | 已確認身分，限所屬場次 | 今日選定場名 → 共用工作區，再回今日原位置 | `app/page.tsx:186–207,293–309,382–450`、`today-view-model.ts:65–123` | 同名不同 ID、無場、跨夜、刪除、取消及略過，空白不建假場 |
| M02 | 今日待錄取、待繳費、同日安排、報名提醒 | 主理人可讀，報名與固定營業分開 | 今日 → 已過濾清單或管理／報名 → 原提醒 | `app/page.tsx:329–343,463–466`、`market-planning-view-model.ts:66` | 明細按期限排，過期、延期、缺期限，日期重合僅提醒 |
| M03 | 今日快速收款、進現場、現場互動與復原 | 分別核對記帳、互動、復原能力 | 一般「記一筆」讀偏好，舊明確動作維持快速。互動走同一服務，完成留原處 | `TodayMarketCard.tsx:79–95`、`OperatingInteractionPanel`、`InteractionButtons.tsx:45–100` | 受限角色無誤導按鈕，防連點，復原只處理該事件，不改收入與偏好 |
| M04 | 今日待補照片、讀取警告、同步失敗與重試 | 圖片依方案、本人及來源裝置，恢復有額外限制 | 待辦按場分組 → 指定場唯一待補清單 → 原提醒。同步獨立 | `app/page.tsx:202–215,246–249,344–376`、`useHomePhotoReminders` | A 場 1、B 場 2，補 B 後只減 B，離線未傳保留。舊場由回顧可達 |
| M05 | 市集分營業、準備、結束、已取消，搜尋名稱／地點、進度、主辦備註與成本提示 | 按品牌與角色隔離，員工不顯示主理人財務 | 市集 → 指定場 → 回原分組、搜尋、篩選、捲動 | `app/markets/page.tsx:73–118,168–241,277–309,414–526`、`MarketListCard`、`market-list-return-state.ts` | 注意清單載入、錯誤重試、逾時、舊位置超界及換帳號 |
| M06 | 新增營業選單、一般市集、快速新增捷徑、關閉保留或捨棄草稿 | 主理人且資料庫可用 | 市集 → 新增 → 儲存後回清單，可進管理 | `app/markets/page.tsx:318–366,539–552`、`AddMarketForm.tsx:431–551,582–590` | 直接連結僅一次，日期可非連續，保留地點、提前進場、報到、營業時段、費用、設備、備註與期限 |
| M07 | 新增表單貼文字 → 選欄位、核對未確認費用設備 | 原有功能開關與新增權限 | 新增 → 匯入 → 原表單逐欄核對後才建立 | `AddMarketForm.tsx:432–448,555–568`、`MarketTextImportPanel` | V2.4.1 原 8 項實機條件、長文、時段與費用衝突、取消及重入，不公開實驗室 |
| M08 | 市集編輯縣市、更多／分析的市集縣市整理 | 主理人批次整理須開關與有效授權，單場編輯沿原權限 | 管理編輯／全站整理 → 預覽確認後回市集 | `MarketRegionField`、`app/markets/regions/page.tsx:37–61`、`market-region-backfill.ts` | 未分類、預覽與確認範圍相符，固定安排未來縣市不改歷史 |
| M09 | 固定營業據點、每週安排、新增、改未來縣市、暫停／恢復／封存 | 主理人，依排程狀態 | 市集 → 固定安排 → 回原清單 | `app/markets/schedules/page.tsx:40–90,138–181`、`schedule-operations.ts` | 區分整串和單次，規則變更不重建已營業場，補齊失敗可辨 |
| M10 | 編輯一次、編輯未來、略過這一次、恢復這一次 | 主理人，略過限無活動。恢復須有效規則、未過期、無活動 | 管理 → 明選範圍。固定安排下增「已略過」入口，恢復後回原次 | D:863–904,1804–1827,1995–2043、F:50–51、`schedule-operations.ts:161–205` | 跳離再找得到，過期、停用、規則移除、已開攤不可操作。略過不列現場 |
| M11 | 今日固定場次「開始今天營業」 | 今日按基本編輯權顯示，實際 market_started 限主理人，同日且 scheduled＋registered | 今日與指定場管理共用啟動動作 → 成功重判現場 → 原入口 | `app/page.tsx:196–201,222–237,303–308`、`scheduled-market-start.ts`、`lib/db/hooks.ts:211` | 僅限臺北當日，開始場次不越過交易時窗。多場中的非主場也要可找 |
| M12 | 詳情靜態頁、舊 Web 網址、載入過場、錯誤支援 | 核實所屬、角色、關係及資料完整性 | 來源傳意圖 → 共用工作區，錯誤提供重試及安全返回 | `app/markets/detail/page.tsx`、`app/markets/[id]/page.web.tsx:17`、D:152–156,286–295,1132–1241 | 無 ID、轉址、未授權、換品牌及同一路由換 ID 不見舊資料。離線權限未知不交易 |
| M13 | 現場、回顧、管理。員工現場、紀錄、待辦。無記帳方案安排與心得 | 角色及方案分開解析 | 同一意圖交對應子頁，權限不足回合法工作並說明 | D:654–683,1237–1242,1317–1328,1843、S:105–156、F:17–49 | 明確快速、商品、補照、報名、成本、心得、每日表現及未知任務，重整與返回不重開 |
| M14 | 詳情時間軸、提前開攤、正常、延時、手動收攤 | 主理人或原有授權動作。員工提前開始須可編輯，不新增收攤權 | 管理與現場狀態共用控制 → 開攤後現場、收攤後當日回顧／下次準備 | D:685–737,1371–1386,1532–1538、S:151–173,366–375、`market-operating-session.ts:180–285` | 開攤及延時邊界、隔夜、跨日後收攤、離散日期、失敗不跳頁，兩份草稿及送出中先處理 |
| M15 | 管理報名、錄取、繳費、延期、更正、取消。編輯場次 | 主理人依狀態，固定排程另管。獲准員工僅基本編輯 | 管理 → 編輯或確認 → 更新後回同場 | D:739–830,1301–1309,1403–1410、S:308、`MarketRegistrationPanel.tsx:10–24` | 待繳費不開放即時交易，如期舉行依原規則處理，不自動推論已繳，取消、改狀態與刪除各自確認 |
| M16 | 刪除一般場次與取消確認 | 主理人，依狀態，不把略過當刪除 | 管理底部危險操作 → 取消留原處，刪除成功回安全清單 | D:811–860,1816–1838,1912–1992、F:52、`lib/db/hooks.ts` | 取消不等於刪資料，失敗保留內容，既有事件及同步規則不變 |
| M17 | 現場主辦備註、交接筆記、準備清單與範本 | 個人待辦與團隊分開。勾選和管理分權，範本依開關，封存唯讀 | 管理為主，現場保留待辦捷徑 → 完成回原工作 | D:1542–1553、S:504–514、F:49、`MarketFieldOpsSection`、`ChecklistPanel:155`、`PreparationTemplatePanel:18–23` | 建編刪勾、重複項、範本選取、失敗復原，員工跨日封存與私人內容隔離 |
| M18 | 現場最近紀錄、查看全部、交易詳情、互動詳情、補登與更正 | 角色、可讀層級、本人及日期限制各自驗證 | 現場查看 → 回顧指定日期／員工紀錄 → 關閉回原項 | D:1044–1115,1471–1483,1642–1654,2047–2099、S:205–250,485–501,617–625、`DailyTransactionLog.tsx:89–109` | 換日不看錯單。歷史補登不記偏好。刪除失敗留詳情，驗回沖及重播 |
| M19 | 每日表現、整場收入、估計淨利、成本設備、費用衝突 | 主理人可記帳，員工另走獲准紀錄 | 回顧按營業日或整場 → 原日期與明細 | D:288–295,1353–1368,1413–1425,1642–1654,1717–1732、`DailyRevenueStats`、`MarketFeeConflictNotice` | 讀取中、未核對與零分開。攤費、設備、抽成、可退保證金不重複計算 |
| M20 | 成本覆核、零攤費、零收入、撤回與草稿 | 僅本品牌主理人、可記帳且功能啟用 | 回顧 → 本場費用／當日收入核對 → 原項或原結算報告 | D:288–293,1398–1400、`FinancialReviewPanel.tsx:21–84`、`financial-review-draft-session.ts` | 不新增零元交易。本機草稿、雲端結果不明、衝突與撤回分開 |
| M21 | 現場及回顧現金、開收攤盤點、調整差額、帳號待送草稿 | 主理人可用方案與開關，操作前授權有效 | 回顧 → 指定日現金，保留現場快捷及帳號回復 → 原入口 | D:1438,1539、`MarketCashPanel.tsx:17–58,102–122`、`CashDraftList.tsx:22–30` | 草稿明確送雲端，不能用一般同步代送。現金差額不直接改變銷售與淨利 |
| M22 | 互動明細、偏好圖、熱圖、行為洞察 | 基礎互動與進階分析分開 | 回顧 → 顧客互動 → 原篩選／原日 | D:1659–1708,1768–1795、`market-interaction-summary.ts` | 自訂按鈕更名、跨午夜、復原、零互動及降級，互動與成交不相加 |
| M23 | 成交照片要求開關、待補清單、相簿、圖片檢視與刪除 | 依主理人高階方案、場次狀態。員工僅授權本機待辦 | 管理設要求，回顧看相簿，現場只走共用待補 → 原任務 | D:910–1022,1564–1612、S:181–203、`useSalesPhotoEvidenceFlow` | 要求改變不覆蓋歷史快照，來源裝置與舊資料不可誤補，失敗不重記 |
| M24 | 場次心得、集中回顧與待辦連結 | 主理人，依心得開關，無記帳方案亦保留 | 回顧或安排中的心得 ↔ 心得總覽 → 原場心得或原清單 | D:1421,1441、F:23–29、`MarketJournalWorkspace.tsx:568`、`market-detail-route.ts:42–51` | 私人心得不成為團隊交接，保留原草稿、深連結、返回及編輯限制 |
| M25 | 商品管理、營業紀錄、分析、帳號與結算報告跳場 | 來源只決定返回，不授權 | 先回原任務，再回白名單來源。報表還原期間、展開量、排序及焦點 | `MarketReturnLink.tsx:11–15`、`market-product-return.ts:5–28`、`settlement-report-navigation.ts:54–79` | 保留 reportDate 和舊連結。換參數、無效日期、刪除場次、外部 URL、巢狀商品返回逐項測 |

### 入口審查的新增發現

1. **同一營業日要從選場一路對到日統。** `lib/home/today-view-model.ts:70–79` 先以自然日篩選，`lib/markets/market-list-view-model.ts:168–179,225` 先判最後日期、活躍日亦直接取今天。單日 22:00 至次日 02:00，在次日 00:30 可能仍可於詳情成交，今日已無該場且清單列為結束。就算選場修好，最近紀錄未傳 date 時用裝置日，互動寫入與刪除日統各取事件時間（`lib/db/events.ts:917–922,1142–1148`）。跨日歸屬需連同報表、刪除、補登與重播驗證，若要變動資料語意先停下另審。
2. **已收攤日期與下一營業日可同時存在。** `market-operating-session.ts:238–262` 在第一天的延長窗結束後可直接回傳下一日 upcoming。今日不宜只從最新 session 推導回顧日期。當日回顧、下次準備與整場摘要應能分開選取，非連續日期顯示實際下次日期。「今日」以現在日期呈現提醒，帳目則綁營業日。
3. **單次恢復需有可重新找到的入口。** 略過後 D:877–879 導回清單。`market-list-view-model.ts:243` 與 `occurrence-visibility.ts` 濾掉已略過，恢復單次的按鈕卻在詳情。現有固定安排的「恢復」是整串操作。補一個主理人限定查找途徑，禁止因可查找而進入一般交易清單。
4. **有些快捷入口缺少完整上下文。** 今日待補總數點擊只帶第一筆所屬場次（`app/page.tsx:246,357–365`）。帳號現金草稿僅帶場次與來源。商品管理與心得往返也沒有傳遞完整報表期間及原任務。保留受驗證的來源鏈，進入、返回都重查資格與日期。D:655,675 與 S:148 起始頁籤狀態不宜當成持續解析器。
5. **按鈕可見和可提交要分開驗。** 今日營業卡顯示快速與互動的條件沒有分別核對員工能力，詳情員工分支另有能力判斷。`lib/db/events.ts:415–438` 在取得使用者 ID 時才執行該處的員工新鮮度檢查。這是入口與防護覆蓋風險，尚未證實越權寫入。驗證受限角色、失網後失效與載入中均無新增事件。
6. **不要把不同的開始與結束操作併成一個寫入。** 今日固定場次先寫 market_started。提前開攤或收今日以 operationPhase 和 operationSessionDate 更新，整場結束另有 market_ended 事件，但 D:621–639 的 handleStatusChange 在此檔僅見定義，未確認可由畫面觸發，不應推定有可點擊的整場結束按鈕。D:685–737 與 S:151–173 可抽共用判定與結果處理，保留各自合法事件與角色界線。取消確認稱「無法復原」，但報名呈現說可更正（D:1929、`market-registration-presentation.ts:12`），先核實儲存與讀回實際規則再改說明。

建議沿用 `tests/` 中的 `today-view-model`、`market-list-view-model`、`market-list-return-state`、`market-operating-session`、`market-workspace`、`operating-market-workflow-optimization`、`p5-market-detail-staff-route-gate`、`settlement-report-navigation`、`market-journal-routing`、`market-cash-comparison`、`financial-review-draft-access`、`recurring-operations-*` 與 `market-text-import-*`。這些是回歸定位，實際執行範圍以開發日誌為準。

## 交易、商品、互動、照片與同步

本表的「可成交」指該身分已核准查看這一場、目前方案與角色可記帳、營業時段允許、權限及本機資料庫均可用。主理人的 `canRecord` 為輕量或高階，`canAnalyze` 為高階。員工另驗有效關係、角色、資訊層級。記帳權、查看歷史、可補登、可刪除、可查看完整相簿須分開判斷。表內 V3 欄為建議去處，未開發。

| ID | 舊入口與行為 | 權限與時機 | V3 去處和返回 | 共用服務或關鍵檔案 | 回歸要點 |
|---|---|---|---|---|---|
| S01 | 今日快速收款、場次內手機收款面板、桌面卡片 | 可成交。一般入口和指定模式分開 | 現場 → 記一筆 → 同一頁切換。取消回原場，離場回來源 | `OperatingMarketWorkbench.tsx:51–69,99–139`、`TransactionWorkspace.tsx:54–55,142–218` | 初次快速。指定舊連結照原意。換寬度、旋轉、重掛不重開或重送 |
| S02 | 快速輸入數字、清除、確認金額 | 可成交。無商品亦可 | 快速記帳 → 上筆結果。顯示不扣品項庫存 | `QuickAmountCheckout.tsx:27–31`、`QuickInteractionButtons.tsx:48–78` | 正整數且為安全整數。空、零、極值、連按。空 items、手動收入與成交數 1，不當作歷史補登 |
| S03 | 商品格加入多品、加減數量、移除、總計 | 可成交且商品與價格可用 | 商品點單 → 看圖選貨 → 核對本單 → 原場 | `QuickTransactionGrid.tsx:60–131,163–284`、`lib/db/hooks.ts:393–423` | 價格與品名快照、同品累加、售罄、有限與不限庫存。停用、改價、降權、缺圖、查詢錯誤均單測 |
| S04 | 付款共用、金額與購物車分放在子元件 | 可成交。偏好僅取自該身分成功的現場單 | 同頁兩份草稿各留付款。成功只清該單，另一單可接續 | `TransactionWorkspace.tsx:54–56,92–104`、`lib/sales/payment-methods.ts:5–24` | cash／mobile／card／other。信用卡與轉帳同屬 card。壞偏好、儲存失敗、補照、補登不得重送或改偏好 |
| S05 | 成交後提示、收據、查上筆 | 可成交者看該次回饋。逐筆回看依可讀範圍 | 現場上筆 → 對應日期與事件 → 回原單。受限員工不得藉此看歷史 | `MarketDetailScreen.tsx:1025–1041,1392`、`lib/sales/sale-summary.ts:13–21,63–80` | 以 dealEventId 核對，兩筆同額皆保留。本機已記錄、待同步與照片狀態分開。跨日、撤權清除失效顯示 |
| S06 | 商品清單、分類、搜尋、含停用篩選、查價、已售數、商品詳情 | 限目前品牌。員工僅授權欄位，已售投影需就緒 | 全站商品。本單管理商品 → 清單／詳情 → 原場商品單，再回原來源 | `app/products/page.tsx:126–162,387–426,483–528`、`ProductDetailScreen.tsx:72–95,350–395`、`lib/navigation/market-product-return.ts:5–29` | 保留搜尋、分類與捲動。空目錄、無結果、未載入、失敗、無權限分開。返回重新核價 |
| S07 | 新增、編輯、定價、進貨成本、庫存、啟停、刪除 | 主理人完整。Manager 僅核准的售價、庫存、不限庫存、描述、啟停，無新增與刪除 | 商品管理表單 → 原清單或原單 | `AddProductForm.tsx`、`EditProductForm.tsx:100–136,255–261`、`lib/products/product-form.ts:17–25,62–94` | 改描述不蓋掉同步後庫存。刪除確認、舊單快照不變。員工無商品可回快速，不顯示無權新增 |
| S08 | 商品封面拍攝、選檔、讀取、上傳或排隊 | 依商品修改及封面讀取權。不等於成交照片權 | 商品編輯 → 原商品。點單使用既有封面與替代文字 | `ProductCoverPhotoField.tsx`、`ProductCoverPhotoImage.tsx`、`lib/products/product-cover-photo-pending.ts` | 同名商品須辨識。照片失敗不重建商品，重試不覆蓋新版，斷線、凍結與換帳號不混圖 |
| S09 | 自訂互動按鈕、記錄、撤銷。交接另有權限 | `canRecordInteraction` 且可記現場活動。設定依角色 | 現場 → 記互動／復原 → 原場。回顧按類別查明細 | `InteractionButtons.tsx:38–99`、`lib/interaction-buttons-store.ts`、`lib/db/events.ts:903–945` | 500 ms 防連按、原事件 ID 復原、預設與自訂分類、跨午夜，收入和庫存不變 |
| S10 | 最近五筆、當日交易與互動、日期明細 | 主理人可記帳。員工須授權新鮮且資訊層級至少 2 | 現場摘要 → 回顧當日／員工紀錄 → 原任務 | `DailyTransactionLog.tsx:89–165`、`DailyRevenueStats.tsx:68–146`、`StaffMarketDetailView.tsx:107,412–422,617–627,734–743` | 限日期／市場。成交次數與事件列數分開。員工不顯示利潤或誤開主理人詳情 |
| S11 | 現場補登捷徑、每日收入列 → 簡化補登 | 主理人可記帳。員工需紀錄可讀且 canRecordDeal。限可補日期 | 現場保留「去回顧補登」捷徑，表單在回顧 → 原日期 | `MarketDetailScreen.tsx:1383–1385`、`DailyRevenueStats.tsx:161–180,267–270`、`AddRevenueDialog.tsx:102–139` | 收入、成本、成交次數、付款與備註。員工成本／試算顯示需釐清。不改模式偏好 |
| S12 | 每日收入列 → 選擇品項完整補登 | 同 S11 | 回顧／可用員工紀錄 → 補登品項 → 原日期 | `AddRevenueDialog.tsx:158–235`、`lib/db/events.ts:987–1052` | 指定日期、付款、備註，增加已售與歷史收入，不扣現貨。補登刪除不加回庫存 |
| S13 | 成交詳情刪除、當日記錄刪除、互動復原 | 主理人依情境。Operator 限本人當天，Manager 當天，Viewer 禁止 | 回顧單筆確認或當日紀錄 → 原清單。失敗保留詳情 | `StaffMarketDetailView.tsx:122–129,412–416`、`lib/markets/event-deletion-service.ts:49–84,138–165`、`lib/db/events.ts:1204–1272` | 重複刪除、跨日、換操作者、DB 失效。只回沖可確認的一般有限庫存，歷史不明不擅增。同步後不復活 |
| S14 | 預設照片要求、每場要求、成交後拍照／略過 | 主理人依 canAnalyze 與場次設定。員工依指定場及拍攝人。還有執行環境閘門 | 成交已記錄 → 拍照／選檔／稍後 → 原工作 | `lib/sales/photo-evidence-settings.ts`、`photo-evidence-runtime-flags.ts:25–65`、`photo-evidence-post-sale.ts:75–139` | 以成交時需求快照判斷。缺上下文、停用、建待辦失敗各別回報，不重記成交 |
| S15 | 今日、現場待補照、預覽、重拍、上傳、失敗重試 | 品牌、場次及可處理者相符，保留本機照片來源限制 | 兩入口同一待辦 → 原事件 → 原任務 | `lib/sales/home-photo-reminders.ts`、`hooks/useSalesPhotoEvidenceFlow.ts:101–142,242–342`、`StaffMarketDetailView.tsx:176–207` | 手機相機取消、離線重開、跨裝置、撤權、上傳中返回。未知快照不猜，刪除或完成不再提示 |
| S16 | 回顧相簿、成交單張圖、受限刪照 | 高階主理人。刪除另驗能力 | 回顧 → 照片／對應單筆 → 原篩選 | `MarketDetailScreen.tsx:929–1018,1608–1654`、`lib/sales/photo-evidence-owner-*.ts` | 載入中、失敗、過期、已刪除、降級。刪照不刪成交，照片不可見不等於沒有成交 |
| S17 | 事件、每日統計、全場統計、已售與庫存 | 僅走原有授權事件流程 | 現場及回顧讀同一投影。統計依授權分層 | `lib/db/events.ts:493–521,987–1117`、`lib/events/event-read-model.ts:50–67` | 原子回滾、補登次數、同額不同單、手動金額與商品單交錯、刪除回沖、缺件或查詢中不顯示零 |
| S18 | 待送提醒、重連、身分變更、事件重播 | 有效離線權限才可本機成交。復線再驗角色與方案 | 全站同步狀態 → 未完成原因 → 原任務 | `lib/sync/sync-push-service.ts:25–55,85–141`、`owner-event-replay.ts:91–145`、`staff-pull-service.ts:86–98`、`local-pending-write-report.ts:23–43,124–134` | 本機一次、重連同 ID 一次。員工快照不重扣。待送事件、成交照、商品圖、心得與現金草稿逐類守恆。不可冒稱雲端成功 |

### 交易與資料邊界的審查發現

1. **營業日與補登旗標不可混用。** 兩入口的現場元件都沒有帶營業日，見 `components/sales/QuickInteractionButtons.tsx:61–69`、`QuickTransactionGrid.tsx:113–122`。`lib/db/hooks.ts:28–35,383–446` 會回退至裝置當日。若把營業日塞入第二參數，會設為補登並跳過有限庫存檢查與扣減。本機隔離測試已驗證 `data.dealDate=sessionDate`、第二參數維持未指定、保留實際記錄時間，本機已驗沖銷，還須比對遠端同步與報表。互動另按事件時間投影（`lib/db/events.ts:918–923`），當日紀錄未指定日期也按裝置日（`DailyTransactionLog.tsx:89–109`），員工當日刪除看事件時間（`event-deletion-service.ts:65–68`）。這些日期用途要分開，若需修改歸屬或同步契約，先停該部分另審。
2. **目前有多份可提交的狀態。** 主理人與員工各有手機和僅靠 CSS 隱藏的桌面區（`MarketDetailScreen.tsx:1450–1497`、`StaffMarketDetailView.tsx:398–447`）。手機 Dialog 依模式掛載，桌面兩子面板透過 hidden 切換。兩種提交各用自己的 isProcessing，不能當跨模式互斥鎖。建議一個作用中提交控制器，在第一次 await 前鎖住按鈕、鍵盤、返回與其他模式。兩份草稿以使用者、品牌、場次、營業日及模式隔開，放在跨路由仍存在的受保護範圍。偏好只存 quick 或 products，另依使用者、品牌、裝置隔離，用平台儲存介面。清單用的 SessionStatePort 不保證跨重開。未核准草稿持久化前，不把交易內容搬進網址或偏好。收攤、離開與身分變更要區分主動捨棄、待送及撤權封鎖。
3. **可靠成功與未知結果需有可查識別。** 寫入順序為兩種表單 → `recordDealWithOptionalSalesPhotoEvidence` → `recordDeal` → `recordEvent` → 同一 Dexie 交易寫入事件及投影 → 非阻塞觸發同步 → 按需建立補照。兩種表單都在同一段重複發出 `deal-closed`、重設付款、呼叫無參數回呼、處理照片。`lib/db/events.ts:411–412,493–521` 允許指定 ID，但 `lib/db/hooks.ts:383–386,445–446` 未讓呼叫者預先取得這個 ID。結果不明時不得用金額或時間猜同一筆，也不得直接再送。優先驗證原介面能否查回原 ID。缺乏證據時鎖單並引導核對，若須變更寫入契約另案。成功回呼應使用 result.dealEventId、實際模式、原身分與場日，只更新提交單。照片或儲存偏好失敗不改成交結果。
4. **商品查詢與回單的缺口。** 清單按品牌取資料，但點單與補登只呼叫 `useProducts({ isActive: true })`（`QuickTransactionGrid.tsx:60`、`AddRevenueDialog.tsx:55`）。`lib/db/hooks.ts:242–279` 只有傳入 ownerId 才過濾，相容介面亦沒有回傳載入與錯誤狀態。須用混合品牌快取驗證，未證實實際洩漏。購物車持有選定時的 Product 物件，返回商品管理後即使恢復草稿，也需重驗可見性、在售、可用數量與新價格並請使用者確認差異。不得以被遮蔽的 0 元成交。
5. **員工不只有原型的兩種狀態。** `開發包 source/Studio.jsx:405` 員工示範成交不加進示範事件清單。產品能在有效資訊層級下提供紀錄、補登及當日刪除，不能整區刪除。`StaffMarketDetailView.tsx:617–627,708–714` 讓有權者開共用補登表單，`AddRevenueDialog.tsx:345–375` 提供成本輸入與即時計算利潤，計算源自本次輸入，沒有證明歷史成本外洩。應釐清員工欄位並測開啟後降權、驗證中及提交前再驗，不代改既有規則。
6. **離線成交身分要逐案驗證。** `lib/db/events.ts:414–438` 若取不到 user，actor 預設為 local，僅有 authenticatedUserId 時呼叫員工權限新鮮度檢查。`lib/sync/sync-push-service.ts:25–55` 在檢查範圍及可送條件後可綁定 local 事件。測 A 離線已記、登出被阻、重開、同人復線、B 接手、權限過期及同樣金額連續兩筆的作者和筆數。這是需驗證的既有路徑，未判定已越權。

**建議沿用的回歸檔**（位於 `tests/`）涵蓋 `deal-mode-flags`、`deal-closed-projection`、`event-deletion-service`、`product-form`、`product-edit-patch`、`product-cover-photo`、`market-product-return`、`staff-product-snapshot`、`operating-market-workbench`、`operating-market-workflow-optimization`、`sales-checkout-photo-evidence-uiux`、`sale-completion-flow`、`sales-photo-evidence-runtime-enqueue`、`sales-photo-evidence-reminder-recovery`、`sales-photo-evidence-post-sale`、`replay-projection-batch`、`cloud-deal-projection`。部分只比對文字或元件順序，改版時逐一補行為證據。檔名列入此處不代表已執行。

> Phase 1A（2026-12-27）：功能對照未變更；基線測試覆蓋雙入口／同日多場／多日／免費負向／補登旗標。

> Phase 1B（2026-12-27）：今日/市集雙入口共用 workspace-resolver，功能對照不變、無刪功能。

> Phase 2B（2026-12-27）：交易提交/未知結果/照片重試/待送/回沖邏輯接線，未刪功能、未改契約。

- Phase 3A：今日「記一筆」直達、快速記帳/商品點單分段、收據待同步、待補照卡已霧藍化；其餘功能去處不變，3B 處理。

> Phase 3B 回填：65 項去處見 Phase3B 報告，未接回維持舊入口。

> Phase 4：65 項功能保全以全清單 529 PASS 佐證（邏輯/源碼層）；真機與 build 未驗不宣稱。

> Phase 5：65 項去處維持 3B 回填結果，整合前逐項抽驗。


## 2026-12-27　V3 本機整合進度

今日與市集 → 同一詳情，checkout 讀成功模式、quick-checkout 和 products 為指定模式。pending-photos 直達補照，day-review 傳營業日。交易兩模式 → useLiveSale → 既有照片與交易服務。商品加入待補貨篩選並保存返回條件。詳情權限依現有角色判斷，65 項尚待逐項核實。

## 2026-12-27　單人續接存檔

本次新增的本機證據對應 M01–M04、M13 和 S01–S05 的跨入口與插單情境，S17–S18 的本機寫入與部分隔離重試。G04、G08–G09 仍待 Preview 付費權限實測。完整對照維持 65 條，逐條人工驗收待回填。

## 2026-12-28　既有功能修復對照

| 既有項目 | 本機調整 | 證據 |
|---|---|---|
| S01–S05 | 收款面板標出市集與營業日。只在成交確認後記憶模式，兩份草稿和付款方式獨立 | `mux-mobile-sales-browser.mjs`、`mist-v3-phase2a-drafts.test.ts` |
| S17 | 整數、品項、角色與庫存驗證失敗時不新增成交。原單未決時跨日核對，拒絕晚到寫入 | `mist-v3-recovery.test.ts`、`mist-v3-live-writer.test.ts` |
| S18 | 本人待送單保留原身分，重複 ID 需核對內容，其他帳號無法接手。不同 ID 同日同金額的成交分開入帳 | `mist-v3-sync-safety.test.ts`、`mist-v3-recovery.test.ts` |
| 市集與互動 | 市集不存在時更新失敗。隔日刪除互動會回沖原發生日，保留既有曆日契約 | `event-handler-interaction-deleted.test.ts`、`mist-v3-recovery.test.ts` |

上述對應沿用原 65 項清單。

補登路徑補充（2026-12-28）。主理人與員工的市集詳情共用 `AddRevenueDialog`。簡易、完整與照片流程經 `recordDealWithOptionalSalesPhotoEvidence` 進入 `recordEvent`，驗證原身分後寫入，再由 `pushEvents` 以原 ID 同步。回歸證據見 `mist-v3-offline-backfill.test.ts` 和 `mux-mobile-backfill-browser.mjs`。

S11、S17、S18　員工簡易補登送達但回覆中斷時，`sync-push-service` 先核對可見原單。本人原單受員工檢視限制時，`staff-backfill-client` 呼叫 `POST /api/sales/backfill-receipt` 核對。只改原事件的同步狀態，不重播交易投影。現場與商品交易仍走既有完整比對。
