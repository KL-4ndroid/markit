# Féria｜MUX 全站手機操作穩定性執行計畫

2026-12-29 補記｜以已合併的 `f3e25da` 為基準，表單接續與方案確認整合修復位於本機 `codex/mist-v3-draft-continuity`。背景驗證腳本現含兩個瀏覽器各 17 個情境。保留 WebKit 初次時序失敗及修正後的驗證紀錄。未推送或發布，實機 PWA、付費環境與雙機聯合驗收待辦詳見 [開發日誌](mist-v3/DEVELOPMENT_LOG.md) 與 [驗收清單](mist-v3/ACCEPTANCE_CHECKLIST.md)。

2026-12-29 補記｜主線 `889dff0` 的同帳號回前景修復在本機分支 `codex/mist-v3-background-resume`。隔離版 Chromium、WebKit 共 14 個情境通過。尚未發布，實機及正式帳號情境待驗。見 [開發日誌](mist-v3/DEVELOPMENT_LOG.md) 和 [驗收清單](mist-v3/ACCEPTANCE_CHECKLIST.md)。

- 建立日期：2026-12-06（Asia/Taipei）
- Repository：`KL-4ndroid/markit`
- 起始穩定 main：`99cd28eddcbebb134a87cb9fe66c86d326d53340`（文字解析 V2.4.1）
- 使用者已授權逐批實作，並要求每批更新本文件以便跨對話交接。
- 現行工作（Rev.079）：已發布 MUX／全站 UI/UX 及 PDF 修復，已驗收正式基準 `f2499a0`。使用者核准 OSQ A–E 集中收尾；候選整合與待驗狀態見 Rev.079、Issue #40。下方歷史階段記錄保留，非現行完整驗收結論。
- 主責範圍：正式 Féria Web／iOS PWA／Android PWA；原生 WebView 相容性，保留桌面資料密度。Demo、測試救援、獨立 admin 與原生商店流程不納入本次改版。

## 1. 目標與安全邊界

避免非預期輸入放大、鍵盤遮擋、視窗位移、頁面橫向溢出、捲動位置遺失與操作中斷。既有資料、交易、庫存、統計、授權、同步及文字解析規則不變。禁止為消除自動放大而設定 user-scalable=no 或 maximum-scale=1。不要用全站 overflow:hidden 掩蓋溢出。手機介面可與桌面不同，但共用 domain、驗證與 writer。遵循 AGENTS.md 及 CROSS_PLATFORM_VIBE_CODING_GUARDRAILS.md。

V2.4.1 已由使用者回報 8/8 實機驗收通過，PR #28 合併。這是文字解析局部驗收，不是全站驗收。本輪以 28 個 app/page.tsx 類路由、234 個 components React TSX 元件的儲存庫盤點作為基準；此數不代表全數已實測。歷史稽核見 APP_UIUX_OPTIMIZATION_PLAN_2026_10_25.md、MOBILE_APP_UX_WALKTHROUGH_2026_10_21.md；保留舊成果，不重複開發。

## 2. 階段與通過門檻

| ID | 工作 | 狀態 | 主要通過門檻 |
|---|---|---|---|
| MUX-00 | 全站唯讀風險稽核、元件清冊 | 原始碼初步完成；持續補實測 | 路由、元件、證據缺口、優先順序明確 |
| MUX-01 | 輸入欄位標準化 | 01a／01b 自動化 PASS；PR #29 已合併、Production READY；正式實機待補 | 手機文字控制項至少 16 CSS px；大字、桌面與手動縮放保留 |
| MUX-02 | 共用視窗框架 2.0 | 02a–02d 自動化 PASS；PR #30 已合併；正式部署及實機待核對 | 共用 visual viewport port、單一主要捲動、安全區、焦點及堆疊 |
| MUX-03 | 新增／編輯表單 | 34/34 自動化 PASS；PR #31 已合併、Production READY；03-P1–P7 實機待補 | 市集、商品、固定營業、心得、備註；草稿與取消不退步 |
| MUX-04 | 現場成交與照片 | 04a 初步稽核完成；04b／04c-1／04c-2a 共 18/18 PASS；04c-2b 6/6 PASS；04d-1 6/6 PASS；04d-2 6/6 PASS；04e 36/36 PASS；PR #32 已合併、Production READY；04-P1–P7 實機待補 | 購物車、快速成交、補登、照片；付款／庫存／提交不退步 |
| MUX-05 | 導覽與操作連續性 | 05a 初步唯讀稽核完成；05b-1 6/6 PASS；05b-2 14/14 PASS；05c-1a 雙 CI／Preview PASS；05c-1b 6/6 PASS；05c-2a 雙 CI／Preview PASS；05c-2b 6/6 PASS；05d-1a/b 6/6 ×3 themes PASS；05d-2 6/6 PASS；05d-3a refresh scroll 12/12 PASS；05d-3b-1 12/12 PASS；05d-3b-2 photo geometry 6/6 PASS；05d-4a inert 6/6 PASS、Rev.063 階段性已合併；4a banner stack／4b 初次同步與 PWA 彈窗雙引擎各 6/6 PASS；批次 C PR #37 已合併 | 首頁、清單、返回、同步、背景恢復；不得跳過權限驗證 |
| MUX-06 | 圖表／報表響應式 | 06a 6/6 ×2 字級 PASS；06b 批次 C 報表／現金／進階矩陣 8 profiles ×2 字級 PASS；PR #37 已合併 | 320px 無文件級溢出；圖表尺寸、數字與表格可讀 |
| MUX-07 | 登入／團隊／設定／輔助功能 | 07a 登入等待；07b 團隊、帳號與互動設定、確認視窗；PR #38 整合待驗與發布授權 | 焦點、可觸及控制、角色與方案邊界不退步 |
| MUX-08 | 效能與渲染穩定 | 以團隊名單載入做前後量測，邀請操作維持位置與元件；候選全站實測待補 | 有前後量測，CLS 目標 ≤ 0.1，無不必要頁面重掛載 |
| MUX-09 | 全站最終驗收 | [驗收包](MUX_09_ACCEPTANCE.md) 就緒；正式基準唯讀抽查；候選正式版與實機未完成 | 尺寸、角色、平台、正式部署及實機證據完整 |

每階段分小切片；PR 與完整 CI 通過後才合併，不為趕進度降低 safety gates。正式環境限定功能依第 6 節獨立列為待補，不能據此宣稱完整實機通過。已驗收基準不得回退。

**2026-12-08 使用者授權（Rev.049，優先於舊逐批 Preview 要求）：** 開發以 GitHub 實際 commit／ref、精確 HEAD 常規 CI 與 browser CI、專項驗收為門檻；暫不主動觸發 Vercel deploy/redeploy、無需等待 Preview READY 才接續開發。保留既有 GitHub–Vercel 自動整合／設定，push 仍可能觸發；不要求升級方案。Preview 失敗／未驗須如實標記，不冒稱部署成功；CI 失敗仍先修。正式發布／合併前重新確認部署策略、實機驗收缺口與使用者授權，並記錄 production/alias 真實狀態；不將暫緩 Preview 等同正式發布授權。

## 3. 初步風險清冊

| ID | 已核對的程式碼 | 風險／後續工作 | 證據級別 |
|---|---|---|---|
| R01 | app/products/page.tsx; ChecklistPanel; FieldNotesPanel; PreparationTemplatePanel; OwnerBrandSettingsCard; DateRangeFilter | text-sm 可編輯輸入框；手機聚焦放大 | 原始碼確認風險，非實機重現 |
| R02 | AppDialog; FullScreenForm; app/globals.css | workspace 已 opt-in，其餘視窗尚未共用可視高度；內外捲動 | 原始碼確認 |
| R03 | CartDrawer; AddRevenueDialog; QuickDealModal; OperatingMarketWorkbench | 90vh／92dvh、獨立 overlay、autofocus、底部操作 | 原始碼確認 |
| R04 | DailyDealsModal; DealDetailModal; InteractionDetailModal; SalesPhotoEvidence* | 高度、堆疊與捲動不一致 | 原始碼確認 |
| R05 | LoginModal; StaffManagement; StaffInvitationDialog; SyncProgressDialog | 獨立視窗、短高度、鍵盤及焦點管理 | 原始碼確認 |
| R06 | AppChrome; AppBottomNavigationBar; market/product lists | 固定導航與返回位置；鍵盤及同步變化待實測 | 原始碼確認／待重現 |
| R07 | DatePicker; DateMultiPicker; TimePicker; lib/date-time-picker | 自訂日期時間選擇器及疊層；保留 Enter 防誤送出 | 原始碼確認／待實測 |
| R08 | Analytics; SettlementReportReader; MarketJournalWorkspace; MarketCashPanel | 圖表、表格、長字串、雙欄輸入 | 待測量 |
| R09 | MarketTextImportPanel; workspace viewport port | V2.4.1 已驗收基準，必須回歸 | 使用者實機 8/8；後續新版本另驗 |

## 4. MUX-01 執行切片

### 01a 共用基線及自動化清冊（CI／Preview PASS）

- app/globals.css：手機窄螢幕／粗觸控環境的文字輸入、搜尋、數字、密碼、日期時間、textarea、select 設置 16px 以上基準。規則包含 portal 與登入畫面，不靠 japanese-app wrapper。排除非文字型 input；保留常見顯式大字級；桌面原樣。min/max-width 約束僅作用於這些控制項。
- tests/mobile-input-baseline.test.ts：CSS 契約、zoom 可及性、全 app/components 的 JSX 控制項與日期時間 wrapper AST 清冊；輸出檔案／行號／風險類型，不列私人內容。清冊是候選而非 computed-style 或瀏覽器測量。已納入完整測試 manifest。
- 不改表單資料型態、既有 inputMode、DateTimePicker 行為、視窗框架、觸控尺寸或其他階段。自訂字級、inline style、動態 class 與強制樣式需在 01b 核對，不以 CSS 契約冒充全面生效。
- 01a 驗收：精確 HEAD 全 CI；清冊輸出；V2.4.1 回歸。

### 01b 實際樣式驗收與補強（本批）

- 01a CI run 47637708812、HEAD 96da50674673c4d766e6ed793c9507a9512d1ac6 已通過；清冊 283 檔、102 原生輸入、10 picker 使用點、42 small-utility 候選、0 直接 custom-style flag。42 包含響應式與非正式工具，並非 42 個實際缺陷。
- 01b：商品搜尋、待辦、交接筆記、準備模板、品牌名稱、分析篩選六區共十個控制項明確改為 text-base md:text-sm，觸控環境仍由基線保護。既有較大字級亦受寬度限制；不改值、寫入或鍵盤模式。
- 新增獨立 CI job：Chromium/WebKit 以 Tailwind 實際編譯 CSS 渲染隔離 fixture，測試 320/360/375/390/430、橫向、桌面、粗觸控平板、放大字級及非文字控制。固定 Playwright 版本、暫存安裝、不變更產品套件或登入正式資料。此 fixture 非正式登入頁、非實體鍵盤。自訂 class、混合響應式大／小字級與動態 props 仍須後續逐頁核對。
- 對照 CI AST 清冊與瀏覽器 computed font-size；320／375／390／430 CSS px、橫向粗觸控、桌面。測非文字控制、顯式大字、動態 type/class、portal、長文字及日期選擇器。
- 對高頻入口：商品搜尋、待辦、交接筆記、準備模板、品牌名稱、分析篩選、登入、數字輸入做 iPhone PWA 聚焦實測。維持原生選擇器及手動縮放。
- 合格：無自動放大、無非預期縮放、必要文字不截斷、主要操作可觸及、舊資料未變、V2.4.1 8/8 回歸。若無瀏覽器或實機證據，標記未驗，不偽稱通過。
- 44/48px 操作目標、數字鍵盤及長表單 layout 逐元件處理；不由 01a 全域改寫。

### MUX-02a｜共用 viewport frame 生命週期（本批）

- lib/layout/visible-viewport-frame.ts：可注入訂閱與 style sink；不直接讀取裝置 API，無焦點／捲動副作用；清理冪等、過期 listener 不再寫入、null 樣本回到 CSS fallback。
- hooks/useVisibleViewportFrame.ts：portal ref attach/detach 時訂閱及取消；保留 V2.4.1 CSS variables 與原有 workspace 樣式／狀態機。共用 viewport port 不變。
- AppDialog 新增預設 false 的 fitVisibleViewport；只啟用 center 試點「新增營業」（AddOperationDialog），其餘 center、sheet、FullScreenForm 保持原樣。短高度小於 320 CSS px 時改成外層可捲動，避免 header/footer 無法觸及。此試點沒有文字輸入，主要驗收高度／選擇按鈕／關閉及返回；不聲稱已解決全部鍵盤問題。
- tests/mobile-dialog-viewport-foundation.test.ts：兩層 frame 各自更新、縮放 fallback、過期事件、重複 detach、CSS 與 opt-in 契約；更新 V2.4.1 回歸測試以核對新共用位置。下一步加入隔離瀏覽器 layout fixture、測試短高度／safe area／恢復，並實際操作 Preview 可用入口。
- 02b：共用 center/sheet 的 layout fixture、短高度與焦點復原；選少量可逆短表單驗收。02c：FullScreenForm 與長表單框架，保持草稿及原日期選擇器。02d：巢狀視窗、picker、捲動鎖定與角色／正式環境實機回歸；後續高風險成交與照片依 MUX-04。
- 不改 domain、寫入、訂閱、原生套件或權限。MUX-01 正式環境待補驗收仍保留；精確 HEAD CI 與 Preview 尚待驗。

### MUX-02b｜置中視窗與底部面板（本批）

- 02a 精確 HEAD 58c1f8ecfd0ef199f1277f70b214bdfbbc72cbc0 常規 CI 47658522383 PASS（Lint/test/build、Windows、Hex）、browser fixture 47658522402 PASS、Vercel Preview PASS。PR #30 未合併、main 90d9d70 不變；實體鍵盤與登入後 E2E 未驗。
- AppDialog 保持 opt-in，fitVisibleViewport 現支援 center／sheet，workspace CSS 與狀態機不變。新增營業維持 center 試點；ContextHelp 補充說明採 sheet 試點（不改任何表單 writer）。窄螢幕底部定位、safe-area、短高度 CSS fallback 及 compact 單外層捲動；其餘 AppDialog 呼叫與 FullScreenForm 不變。
- scripts/mux-mobile-dialog-browser.mjs：沿用隔離 Playwright、實際 Tailwind 編譯，分 Chromium／WebKit，320、390、844×390；center／sheet 共 12 組，驗證正常／模擬縮短／極短／恢復／CSS fallback；量測 frame、panel、footer 幾何與內外捲動，檢查主要操作可觸及，另外短 layout viewport 無 JS 樣本與桌面保留測試。fixture 為具代表性 DOM，非 React／HeadlessUI E2E、非真實 OS 鍵盤；焦點復原、巢狀 picker 與真實頁面仍待後續驗證。
- 02b 先通過 CI（含新增 layout fixture）與可用 Preview，再評估 02c FullScreenForm。真實寫入／付費／正式限定功能依 6.1 追蹤，不放寬任何權限或功能 gate。

### MUX-02c｜全螢幕表單框架（本批）

- 02b HEAD 75365d04e8b04025bde26c108a7f0229945e4e69：常規 CI 47717087656 PASS、browser fixture 47717087704 PASS（job 146295796165，12/12 組 center/sheet ×6 狀態、桌面 2/2、MUX-01 16/16 組回歸）、Vercel Preview PASS；未合併、實機待驗。
- FullScreenForm 新增預設 false 的 fitVisibleViewport；共用 hook/binding 支援可選 compactHeight，既有 AppDialog／workspace 保留 320px 門檻，長表單使用 420px 門檻，短高度時以外層單捲動避免兩個 footer action 被裁切。保留原標題、說明、footer、安全區、桌面 max-width、Headless UI 關閉策略、form submit 與資料 writer。
- 試點 EditMarketForm（編輯市集）及 FixedScheduleForm（建立固定安排）；AddMarketForm 涉及文字解析／草稿確認多層 dialog，特別延至 02d 再導入及做回歸。商品 AppDialog 與交易／照片尚未修改。
- 跨引擎 fixture 新增 full-screen 6 組手機／橫向 ×6 狀態、2 桌面，測試雙按鈕 footer、代表性長說明、草稿 input 值與焦點於模擬 resize 後維持；屬 DOM/CSS fixture，不等於 React 草稿存放、Headless UI 焦點復原或 iOS 真實 OS 鍵盤。新增 419/420 邊界與 opt-in 契約測試。正式環境限定項仍按 6.1 處理。
- 02d 下一步：精確 HEAD CI、Preview 通過後，驗證 AddMarketForm 的 nested workspace、草稿確認、日期時間 picker、焦點與捲動復原；分批擴展，不改寫入或權限。

### MUX-02d｜巢狀視窗、日期選擇器及焦點（本批）

- 02c 精確 HEAD 91997aa0704a3db3b52e84a07502ec0f9d1134c8：常規 CI 47720514589 PASS、browser fixture 47720514488 PASS（job 146306863532：全螢幕 6/6 組 ×6 狀態、2/2 桌面、02b 及 01 回歸）、Preview PASS。main 90d9d70 不變。
- AddMarketForm opt-in FullScreenForm、草稿確認 critical AppDialog opt-in；保留 workspace、草稿讀寫、解析 gate、提交、取消及層級原有邏輯。
- FullScreenForm opt-in panel 加 data-mux-picker-host；legacy DateTimePicker 只在這些 host 內掛載，繼承可視高度，保留其他 callsite 原本 body mount 與 CSS。Scoped picker 具 dialog label、Tab 邊界、Escape 關閉、focus({preventScroll:true})、離場 inert；替換／destroy 不還原焦點。保留日期／時間 selection 與 writer。需以實際瀏覽器測試 HeadlessUI focus/outside-click 相容性，不能由靜態測試推斷。
- 新增 scripts/mux-mobile-nested-browser.mjs，以已安裝 esbuild bundling 實際 React／HeadlessUI FullScreenForm、AppDialog、DateMultiPicker、TimePicker；注入 viewport port 樣本，攔截全部外部網路，只測合成資料。兩引擎測試日期／時間、Escape、focus、nested workspace／critical close、父草稿與 scroll／無誤提交；不等同實際 AddMarketForm 資料庫 E2E 或實體鍵盤。新 CI 待驗，若失敗優先修正，未合併。
- 02d 之後：全階段 Preview 可用範圍實機檢查、正式限定 BLOCKED_ENV 依第 6.1 節、再確認是否合併 PR #30；MUX-03 真實表單逐頁回歸。高風險寫入／交易保持不變。

### MUX-03a｜商品新增／編輯表單（本批）

- PR #30 精確 HEAD 0ffc4e6ab16de78b513b1a3ea8c51dff9f17315a 常規 CI 47725084680 PASS、跨瀏覽器 CI 47725084713 PASS、Vercel PASS；相對 e82d520 僅文件變更。依使用者接續指示及 6.1 分層驗收政策完成 merge 98056b44ddbbe88ac6d03f507edf64aad9503de4；正式部署與 02-F1–F6 實機待驗，回退基準 90d9d70。
- AddProductForm／EditProductForm 採 AppDialog fitVisibleViewport，四個商品專用 ConfirmDialog opt-in（零庫存新增／儲存、停用、刪除）。ConfirmDialog prop 預設 false，其他呼叫點不變。ProductFormFields 輸入 text-base md:text-sm、min-w-0/max-w-full 與分類寬度保護。金額 decimal、庫存 numeric、數值轉換、步進、驗證及權限不變。
- 不改 writer、零庫存確認、啟停／刪除條件、成本隱藏、manager field allowlist、同步差異、照片佇列。既有新增草稿僅元件生命週期內保留，未新增持久草稿；編輯保留 initializedFor 防同步覆蓋。
- tests/product-form-ui.test.ts 加入 opt-in、字級／inputMode、初始化與角色契約。本批新增 scripts/mux-mobile-product-browser.mjs，以實際 ProductFormFields／AppDialog／ConfirmDialog 與共享 validateProductForm、合成 writer，測 Chromium/WebKit × 320/390/844×390 共 6 profiles：owner/manager、金額與庫存 inputMode、錯誤焦點、不限庫存切換、短高度、草稿、零庫存取消與確認。尚待新 CI 結果；不等於實際 Add/EditProductForm writer E2E。真實相機／資料庫 E2E 與正式限定功能另驗。

### MUX-03b-1｜市集／固定安排欄位穩定性（本批，交接 Rev.013）

- 03a 精確 HEAD `b4ebb2fa837c9eee5b69b467d0e5f4002458c7fc`：[常規 CI 47736805328](https://github.com/KL-4ndroid/markit/actions/runs/47736805328) 3/3 PASS；[跨瀏覽器 CI 47736805343](https://github.com/KL-4ndroid/markit/actions/runs/47736805343) PASS，job 146358640185 日誌確認商品 6/6 profiles（Chromium/WebKit × 320、390、844×390）及 MUX-01／02 回歸 PASS。Preview READY，部署 CU3WBpzhq8Qu4aQDknHgXoDHCwpb，精確 SHA。main 98056b44 的常規 CI 47728762565、browser CI 47728762553 均 PASS；Production READY，部署 EBmZgVjWh9cNZB8tEMHYjvqrfjEE，正式 alias markit-app-mocha.vercel.app。PR #31 保持未合併，03a 實機待驗，不將 fixture 視為正式寫入測試。
- 市集 MarketFormFields、MarketRegionField、FixedScheduleForm 與 FutureScheduleEditDialog 加上欄位寬度保護；固定安排兩處數字輸入補 decimal 鍵盤提示，不修改值、步進、資料型態、寫入或權限。
- 新共用 WeekdaySelector 保留週一至週日順序、aria-pressed、button type=button；窄版四欄、桌面七欄，避免七個星期按鈕在 320px 擠成過窄目標。新增／未來安排均使用；保留原選取、取消與提交行為。現有 nested 真實 React fixture 增加 7 個目標至少 44×44 CSS px、切換及無誤提交斷言（雙引擎 320/390），不減少原測試；靜態契約同步更新。新 HEAD 待完整 CI、Preview 及實機。
- 下一切片 03b-2：FutureScheduleEditDialog 可視高度與 scoped picker 專項驗收、固定安排錯誤定位、市集實際共用欄位／日期時間／草稿回歸。不得擅改 V2.4.1 或正式 writer。之後 03c、03d；仍依 6.1 驗收及整合。

### MUX-03b-2｜固定安排視窗、日期時間及錯誤定位（本批，交接 Rev.014）

- 03b-1 精確 HEAD `dc03d5b13fcd8ebe00878357a97d0fae6b6be71d`：[常規 CI 47739783528](https://github.com/KL-4ndroid/markit/actions/runs/47739783528) 3/3 PASS；[跨瀏覽器 CI 47739783609](https://github.com/KL-4ndroid/markit/actions/runs/47739783609) PASS，job 146368089903 日誌確認星期按鈕 4/4 profiles（7 個按鈕各至少 44×44、切換無提交），商品 6/6 及既有回歸 PASS。Preview READY，部署 FZ4Ex56DPVWP3dDpdRLqYDN1hSdX，精確 SHA。main 98056b44 不變、PR #31 open/mergeable；實機仍待補。
- FutureScheduleEditDialog opt-in 既有 AppDialog 可視高度框架，新增預設 false 的 scopeDateTimePicker；僅 fitDialog 且顯式 opt-in 才加入 picker host，沿用既有 adapter、CSS、焦點與 Escape 行為，不改文字解析 workspace、其他 dialog 或資料契約。
- FixedScheduleForm 使用局部 form ref 在驗證訊息提交至 DOM 後聚焦第一個 aria-invalid 欄位，星期群組聚焦第一個可用按鈕；TimePicker 轉發 aria-invalid。原驗證條件、錯誤文案、角色及 writer 不變。UI-only helper 不直接存取 window/document，不進入 shared domain。
- 擴充既有雙引擎 React fixture：星期錯誤焦點、未來安排 AppDialog 的 scoped TimePicker、縮短可視高度、Escape、值與草稿不變、取消按鈕可觸及、父表單無誤提交。保留所有之前斷言；新 HEAD 的完整 CI、專項及 Preview 待驗。fixture 不是登入後 FixedScheduleForm／FutureScheduleEditDialog 寫入 E2E 或真實鍵盤。
- 下一切片 03b-3：實際 MarketBasicFields 等共用欄位（非合成代用品）、日期／時間／付款期限／長內容與草稿回歸；03c 心得／備註／準備清單及 03d 全表單整合。V2.4.1 不改。依 6.1 保留實機證據缺口，不合併未通過的版本。

### MUX-03b-3｜實際市集共用欄位及草稿回歸（本批，交接 Rev.015）

- 03b-2 精確 HEAD `092ccf90d8bcc58703733b29b9898639320de3ba`：[常規 CI 47746059716](https://github.com/KL-4ndroid/markit/actions/runs/47746059716) 3/3 PASS；[跨瀏覽器 CI 47746059674](https://github.com/KL-4ndroid/markit/actions/runs/47746059674) PASS，job 146388029799 日誌確認 03b-2 4/4、03b-1 4/4、03a 6/6。Preview READY，部署 AYmhbNkfqJGpTqag6U7PzTEGNofG 精確 SHA。main 98056b44 不變；PR #31 未合併、實機待補。
- MarketBasicFields 文字帶入入口提升至 44px 目標並加窄版換行／寬度保護；MarketPaymentDeadlineFields 日期時間欄位補 max-w-full。保持原 gate、事件、日期值及 V2.4.1 workspace 不變。
- 新 scripts/mux-mobile-market-browser.mjs 使用實際 MarketBasicFields、MarketPaymentDeadlineFields、MarketTimelineFields、MarketCostFields、MarketEquipmentFields、MarketNotesField、FullScreenForm、AppDialog 及既有 core validation。隔離 esbuild bundle 僅注入 fail-closed capability 與兩組合成 rollout flags（開／關），攔截所有外部網路；不變更正式 gate、provider、資料庫、writer。雙引擎 320/390 × 開關共 8 profiles，驗證錯誤定位、日期選取與取消、期限日期／清除時間／提醒、金額與設備、時間保留、16px／寬度／觸控尺寸、縮短可視高度、草稿取消與文字解析工作區返回、manager basic identity 及零合成寫入。
- fixture 父層是合成 state，並非真實 Add/EditMarketForm 持久化草稿、解析引擎、權限或正式資料寫入 E2E；既有靜態、Gold、V2.4.1 與所有舊 browser 測試保留。新 HEAD CI、Preview、實機待驗。通過後進入 03c；若有問題先修，不合併未驗版本。03d 補真實流程與環境分層驗收。

### MUX-03c-1｜現場待辦與交接筆記（本批，交接 Rev.016）

- 03b-3 精確 HEAD `c224e4b33760a5a384ccf601ebf476824c41a526`：[常規 CI 47751095377](https://github.com/KL-4ndroid/markit/actions/runs/47751095377) 3/3 PASS；[跨瀏覽器 CI 47751095346](https://github.com/KL-4ndroid/markit/actions/runs/47751095346) PASS，job 146403860618 日誌確認市集 8/8（雙引擎 320/390 × rollout 開關）及 03b-1／2 各 4/4。Preview READY，部署 C39uM5Ewe7amoL4A8KZG9BGPrMKQ 精確 SHA；main 98056b44、PR #31 未合併，實機未驗。
- ChecklistPanel：新增、儲存、取消、完成、刪除按鈕 44px 目標；完成圖示維持原尺寸，外層 hit area 擴大，aria-pressed；窄版編輯輸入獨立一列、桌面維持橫排；長文字防溢出，補輸入標籤。FieldNotesPanel：文字區寬度及垂直 resize、主要按鈕／圖示 44px 目標、長無空白文字換行及操作列可換行。不改 create/update/delete/toggle writer、權限 props、同步、既有取消語意；未新增持久草稿。
- 新 scripts/mux-mobile-field-ops-browser.mjs 使用實際 ChecklistPanel／FieldNotesPanel，隔離替代資料查詢、writer、toast 及模板子元件，外部網路全部攔截。雙引擎 320/390/844×390 共 6 profiles；測觸控尺寸、縮短 layout viewport、未儲存輸入、取消不寫入、長文字／字級／溢出、manage/toggle/read props。非真實 OS 鍵盤、正式資料或角色授權測試。新增靜態契約，不移除既有 CI。
- 下一切片 03c-2：私人心得編輯、另建出攤待辦視窗及準備模板；保留私人／共享隔離、草稿保存與放棄語意。完成 03c 再進 03d；新 HEAD 完整 CI／Preview／實機待驗。

### MUX-03c-2｜私人心得、另建待辦與準備模板（本批，交接 Rev.017）

- 03c-1 精確 HEAD `594241cc259dbe0bc215ff8e9a66d84b2aa483d9`：[常規 CI 47758917490](https://github.com/KL-4ndroid/markit/actions/runs/47758917490) 3/3 PASS；[跨瀏覽器 CI 47758917427](https://github.com/KL-4ndroid/markit/actions/runs/47758917427) PASS，job 146428561680 日誌確認 field ops 6/6（Chromium/WebKit × 320/390/844×390）。Preview READY，部署 2comhEb8moST1XoXeZUfXZiqS74t 精確 SHA；main 98056b44 不變，PR #31 未合併，實機未驗。
- MarketJournalWorkspace：搜尋列可換行、日期／範圍／長文欄位寬度、心得字級、長標題與衝突內容換行。JournalReadingBody 長無空白文字防溢出。JournalChecklistDialog 顯式啟用既有 fitVisibleViewport；保留 busy 不可關閉、原預覽／返回／取消語意，長文與目標選單寬度補強。PreparationTemplatePanel 欄位寬度、垂直 resize、長項目換行。不變更私人草稿 stage/save/discard、權限／共享選擇、重試、雲端 writer、資料庫或 rollout。
- 新 scripts/mux-mobile-journal-browser.mjs 使用實際 MarketJournalWorkspace、JournalChecklistDialog、PreparationTemplatePanel，隔離身份／Dexie query／私人草稿與雲端 repository、Link，合成 flags，外部網路全部攔截；雙引擎 320/390/844×390 共 6 profiles。驗收長文 resize、說明返回、合成草稿續寫、選擇性分享預覽、短可視高度、返回調整、Escape、模板重複項目／放棄、零雲端寫入。不是正式資料或真實持久化／權限／原生鍵盤驗收，舊 CI 保留。
- 下一步 03d 整合驗收：精確 HEAD 完整 CI、各 fixture 矩陣、變更安全差異、Preview／正式環境限定流程與實機證據，依 6.1 決定整合。若 CI 失敗先修，不合併未驗版本。

### MUX-03c-2 修正／03d 整合預審（交接 Rev.018）

- HEAD `7734695cff22a8f99ed0257fc8355d3fc0ade59a`：[常規 CI 47765233877](https://github.com/KL-4ndroid/markit/actions/runs/47765233877) 3/3 PASS、Preview READY（BYuxCcc5Ns8ZQhHXPaqaumtPMzJV 精確 SHA）；[跨瀏覽器 CI 47765233870](https://github.com/KL-4ndroid/markit/actions/runs/47765233870) FAIL，job 146448761415 第 13 步，Chromium/320 心得另建待辦 role root hidden timeout，後續 profiles 未執行。此前 MUX-03a 6/6、03b-1 4/4、03b-2 4/4、03b-3 8/8、03c-1 6/6 皆在相同 HEAD 日誌 PASS。
- 根因假設：Headless UI role root 的子元素採 fixed 定位，root 本身可能無面積；不能把 root hidden 等同於實際 panel 不可見。修正 fixture 觀測實際 panel、保留非零尺寸、compact frame、可點擊及額外按鈕 frame 幾何斷言；預覽返回時重新展開重新掛載的 native details 再檢驗原選擇／改寫仍保留。新增失敗時幾何、listener、cloud write 診斷（不輸出私人正文）。沒有放寬既有隱私／草稿／零雲端寫入斷言，也沒有修改產品程式。需由下一次 CI 確認假設。
- 初審 compare main 98056b44...7734695：ahead 9、behind 0、30 個檔案；18 個 UI 元件／1 個 UI focus helper、5 個 browser scripts、4 個靜態測試、1 workflow、1 計畫（合計 30）。無 lib domain、writer、migration、權限、訂閱、V2.4.1 parser 或 CSS 檔案變更；商品確認層、固定營業星期與驗證焦點為顯式 UI 行為差異。這是差異審查，非正式 E2E 證明。
- 最新 HEAD 必須重新核對雙 CI、Preview exact SHA 與 03c-2 6/6；未通過不得合併。若可用 Preview 無登入條件，保留環境限制，不能代填通過。

#### 03d 正式環境分層驗收清單（未驗）

| ID | 項目 | 操作與通過標準 |
|---|---|---|
| 03-P1 | 商品新增／編輯 | 名稱、數字、分類、零庫存確認／取消；不送出、不刪除；直橫切換無遮擋或草稿遺失 |
| 03-P2 | 市集新增／編輯 | 日期複選、時間、費用、設備、縣市、期限、長備註；取消不寫入；文字解析 V2.4.1 返回／帶入不退步 |
| 03-P3 | 固定營業／未來安排 | 星期按鈕、驗證定位、日期時間、返回；不修改排程或既有紀錄 |
| 03-P4 | 現場待辦／交接 | 長文字、觸控、編輯取消；只檢視權限允許項目，不新增、勾選或刪除真實資料 |
| 03-P5 | 私人心得 | 僅檢視／說明、使用既有測試草稿或經核准的專用測試場次；輸入會自動 stage，不對真實私人心得任意編輯或捨棄 |
| 03-P6 | 另建待辦／準備模板 | 選擇、預覽、返回、取消；不得確認加入、儲存、封存真實模板；未開放功能標記 BLOCKED_ENV |
| 03-P7 | 通用手機 | iOS Safari／PWA、Android Chrome／PWA；鍵盤顯示／隱藏、手動縮放、旋轉、焦點及可達按鈕；記錄裝置、模式、版本與結果 |

- 依 6.1 先可用 Preview、正式限定功能待使用者同意合併後補驗；不改 gate 或使用真實資料測試寫入。回退基準 98056b44ddbbe88ac6d03f507edf64aad9503de4；若發布後發現新回歸，暫停後續受影響工作並依核准程序回退 PR #31。MUX-01／02 尚有實機待補，不得以 03d 自動化取代。

### MUX-03 FINAL｜發布候選封存（Rev.019）

- 精確產品候選 HEAD `e8867e31f8216e4bd434c46d238d3b296f4291f6`：[常規 CI 47768022270](https://github.com/KL-4ndroid/markit/actions/runs/47768022270) 3/3 PASS；[跨瀏覽器 CI 47768022310](https://github.com/KL-4ndroid/markit/actions/runs/47768022310) PASS，job 146457620462 實際日誌確認 03a 6/6、03b-1 4/4、03b-2 4/4、03b-3 8/8、03c-1 6/6、03c-2 6/6，合計 34/34 profiles。03c-2 原 role root hidden timeout 已由實際 panel、compact frame 及互動驗收通過解除。MUX-01 16 profiles×17 控制項＝272 項；MUX-02 center/sheet 12 profiles、fullscreen 6 profiles、桌面回歸 4 組、nested React fixture 4/4 同一 HEAD PASS。
- 常規 job 146457620993 實際日誌確認 Gold 83/83（Round A 23、B 30、C 30）、parser contract、Gate 5 營業時間 precision/recall 1.0、Gate 6 安全、私人心得 drafts/conflicts/idempotency/privacy/reset guards PASS。Windows mobile preparation 與 Hex token budget PASS。這些是自動化證據，非實機或已驗正式寫入。
- Vercel Preview READY，deployment 77kJprunt4yEedzHdJd4y8pfTH87 對應精確 SHA；[候選 Preview](https://markit-9qvgd69wt-masons-projects-1db534c5.vercel.app)。本輪 Browser list_tabs 返回需 originating browser context／extension，無法進行登入後互動驗收；未建立分享繞過連結、未改 gate、未觸碰真實資料。實際 Preview 互動及 03-P1–P7 為未驗，不代填 PASS；正式限定功能須依 6.1 標記環境限制，待部署後補。未變更任何產品程式。
- PR #31 仍 open／mergeable，30 files，base `98056b44ddbbe88ac6d03f507edf64aad9503de4`；回退基準同 base。上一節安全差異初審及七組實機清單有效；本次 Rev.019 僅修改本計畫。新 HEAD 雙 CI／Preview exact SHA 仍須核對，不能沿用舊 HEAD 證據冒稱通過。合併須使用者同意依 6.1 保留 Preview／正式環境未驗項，不以「繼續開發」直接替代正式發布同意。未合併前正式環境維持 MUX-02。
- 下一步：核對文件封存 HEAD；取得發布同意後才合併 PR #31，核對 main merge SHA、雙 CI 與 production READY／alias，移交 03-P1–P7；然後 MUX-04 現場成交與照片，先唯讀稽核，不動付款、庫存、交易 writer。

### MUX-03 正式整合及 MUX-04a 啟動（Rev.020）

- 使用者明確同意依 6.1 分層驗收合併 PR #31，保留實機未驗。精確 HEAD `2d5e1ef4ae4b7dd946f80c53658e0dc4cc2ad86f`：[常規 CI 47772111313](https://github.com/KL-4ndroid/markit/actions/runs/47772111313) 3/3 PASS、[跨瀏覽器 CI 47772111178](https://github.com/KL-4ndroid/markit/actions/runs/47772111178) PASS，job 146470755655 確認 34/34、03c-2 6/6；Preview READY（HT1hkZzjzayQ5Gqrjg83w5Jpx2KH 精確 SHA）。
- PR #31 merge `e478ac197c489f540e607d4bbe1a09bf20f7fd93`，main ref 已核對。合併前後 Git tree 完全一致 `bca5ad13904a36dc468937eb7e897b55c17238bc`。Production READY（bPnymeihi7ADUPmKxRfD6yooyudp，target production，精確 merge SHA），正式 alias markit-app-mocha.vercel.app 已由 get_alias 核對指向同一 deployment。main push [browser CI 47772773027](https://github.com/KL-4ndroid/markit/actions/runs/47772773027) PASS；[常規 CI 47772773031](https://github.com/KL-4ndroid/markit/actions/runs/47772773031) 查詢時 in_progress，未冒稱 PASS。回退基準 98056b44ddbbe88ac6d03f507edf64aad9503de4。03-P1–P7、01/02 實機與 Preview 互動缺口仍待補，並行後續低風險工作。
- MUX-04a 以新 main 唯讀檢查現行頁面入口、成交工作台、商品選擇及補登、照片對話框。搜尋顯示 TransactionWorkspace 由 OperatingMarketWorkbench、MarketDetailScreen、StaffMarketDetailView 引用；CartDrawer 僅搜尋到測試引用、QuickDealModal 未找到直接 JSX 引用。這是初步搜尋證據，不宣稱死碼、不刪除；下批需 pinned tree/import graph 逐一確認。
- 初步風險證據（行號以 e478ac1 為準，非實機重現）：
  - OperatingMarketWorkbench 97–141：獨立 Headless UI Dialog、92dvh sheet、內層 scroll、安全區 padding、processing 關閉 guard；沒有 viewport port 接入。QuickAmountCheckout 39–105：長金額、sticky bottom；QuickTransactionGrid 173–284：窄版商品格、數量 44px 按鈕、sticky 確認、長金額可能擠壓。保持付款 selector、模式／金額／cart state、現行 disabled/processing guard 與 payload。
  - AddRevenueDialog 250–597：90vh 自訂 sheet、flex scroll、收入／成本／成交次數／數量／單價 native number、notes；數量列 44+64+44px 加間距在窄版可能擠壓。簡化補登明示不扣庫存；完整模式語意、原 validation、writer、確認及錯誤恢復不改。
  - DailyDealsModal 49–108、DailyTransactionLog 348 起：既有自訂固定視窗，需核對短高度、捲動與刪除確認；不測真實刪除。
  - SalesPhotoEvidenceFlowDialog 100–277：92dvh sheet、自訂 scroll 及 locked guard；CapturePreviewDialog 52–122：自訂 portal、90dvh、上傳時 disabled；PendingListDialog 157–306：90dvh 固定高度；PostSalePrompt 22–49：自訂 portal。需檢查相機返回、旋轉、預覽、重試、稍後補拍與短視窗；不得改媒體壓縮、權限、R2、上傳、metadata claim、補拍任務或 expiry。
  - 舊 CartDrawer 194–346（90vh、24px 數量按鈕）、QuickDealModal 71–127（固定置中、金額自動 focus）；只有確認現行入口後才列入，不能假定現場主路徑。
- 切片：04b 現行收款 sheet／快速金額及商品格；04c 補登簡化／完整模式及歷史確認；04d 照片工作流／預覽／待補／相機返回；04e 整合安全驗收。每批新增實際 React fixture（隔離 writer、capability、媒體 port、全部外部網路攔截）、320/390/844×390 Chromium/WebKit；測零寫入取消、短可視高度、safe area、長數字／文字、狀態保存、processing 鎖定、合成成功／失敗回應及精確 payload。原交易和照片安全測試保留，不以合成寫入代表正式交易。
- 04b 開始前核對 main push 雙 CI；不修改交易、金額運算、庫存、付款、權限、訂閱、同步、相機／上傳／資料庫 writer。若發現疑似重複提交或資料安全缺陷，隔離記錄並另定核准修正，不藉 UI 改版擅改 domain。真實相機與正式營業流程需授權、專用測試資料及實機證據；不得建立真實成交或刪除既有記錄。新分支本批僅文件，不是 04b 實作。

### MUX-HF01｜未登入歡迎首頁捲動修正（Rev.020-HF1）

- 2026-12-07 使用者回報正式首頁手機不能上下滑動，內容超出畫面（底部關於／隱私／條款被裁切）。main `e478ac197c489f540e607d4bbe1a09bf20f7fd93` 已核對 PR #31 合併及正式部署 bPnymeihi7ADUPmKxRfD6yooyudp READY；main [常規 CI 47772773031](https://github.com/KL-4ndroid/markit/actions/runs/47772773031) PASS、[browser CI 47772773027](https://github.com/KL-4ndroid/markit/actions/runs/47772773027) PASS。PR #32 原 head 45c1821（Rev.020）保留不改。
- 原因：AuthGuard 未登入分支直接呈現 WelcomeScreen，該元件 main 固定 inset-0、flex items-center justify-center，內容不參與文件高度，短螢幕上下超出且無捲動容器。全域 html/body 只 clip 水平，不應改全站 overflow；AuthManager LoginModal 是獨立 Headless UI overlay。
- 修正：WelcomeScreen 改正常文件流、flex column、內層 my-auto shrink-0；短高度 auto margin 歸零，自然延伸，足夠高度維持居中；專屬 welcome-screen 100vh/100dvh fallback、上下安全區、長字換行、底部法務連結 44px hit target。保留原品牌配色、文字、連結、CTA callback、登入／離線 gate；不改其他畫面 CSS、AuthGuard、LoginModal、交易或任何 writer。無新增瀏覽器／原生能力。
- 新 scripts/mux-welcome-scroll-browser.mjs 真實 WelcomeScreen + 編譯正式 CSS、隔離 Link 與 CTA callback；Chromium/WebKit × 320×568、390×844、844×390、320×300、320×568 放大文字125%、1280×1000 共 12 profiles。驗收文件垂直捲動、首尾可達、legal href、44px、CTA callback、桌面置中、無橫向溢出；外部網路攔截，不是正式登入或原生滑動實測。CI 先跑此 fixture 並保留其他全矩陣。精確 HEAD CI、Preview／正式實機待驗。
- 獨立 hotfix PR，回退基準 e478ac1；完成後再將 main 同步至 PR #32 並整合兩份計畫進度。實機尚未驗收，不冒稱已上線。

### MUX-HF01 正式整合與 MUX-04 交接（Rev.021）

- 使用者明確要求繼續並合併正式版。PR #33 精確 HEAD `901069dd9a15316ff483a1cc8bccbbf924149ed2`：[常規 CI 47782298153](https://github.com/KL-4ndroid/markit/actions/runs/47782298153) 3/3 PASS、[browser CI 47782298189](https://github.com/KL-4ndroid/markit/actions/runs/47782298189) PASS，job 146503945489 日誌確認 MUX-WELCOME 12/12（雙引擎、短 viewport、放大字級、桌面）及既有全部 fixture 通過。Preview Aq7F3uEXTVMcKs43iyV2YDdNKgED READY、精確 SHA。
- PR #33 已合併 main `58f1c775b4ff92a3e2fbfc578e231c9528cbf51b`，merge 與候選 tree 相同 `9d80b7f640c1fe8d52c20b9406504f65c06514c6`；Production READY（E22czPr9BkzNR9pQ8NrCrUSramxk，target production、精確 SHA），正式 alias markit-app-mocha.vercel.app 已核對指向同一部署。main push [常規 CI 47784040536](https://github.com/KL-4ndroid/markit/actions/runs/47784040536) 與 [browser CI 47784040556](https://github.com/KL-4ndroid/markit/actions/runs/47784040556) 查詢時 in_progress，待核對。回退基準 e478ac197c489f540e607d4bbe1a09bf20f7fd93。
- HF01-P1（實機待使用者回報）：正式網址未登入首頁，上下滑動至頁首及關於／隱私／條款；開始使用應可操作、橫向及放大文字無裁切；記錄裝置與 Safari／Chrome／PWA 模式。未實測正式登入或原生觸控，勿將 fixture 視為實機 PASS。
- PR #32 原 HEAD `45c1821eeaccd0383ae1cc422da79fb579b09c6c`，以 main tree 為底、雙親 merge commit（保留既有 PR #32 歷史及 main hotfix），僅整合永久計畫差異，保留 Rev.020 MUX-04a 全部稽核和 HF1 歷史，不覆蓋產品檔案。新 HEAD 待 CI，未合併；下一步核對 main 雙 CI、再開始 04b。不改正式交易、付款、庫存、權限與照片 writer。

### MUX-04b｜現場收款與商品銷售（Rev.022）

- 使用者回報「首頁手機實機驗收 4/4 PASS，繼續 MUX-04b 開發。」對應正式 main `58f1c775b4ff92a3e2fbfc578e231c9528cbf51b`；HF01-P1 四項（上下滑動、Logo、開始使用、法務連結）已回報 PASS；不推定未回報的橫向、字級或平台實測。main [常規 CI 47784040536](https://github.com/KL-4ndroid/markit/actions/runs/47784040536) PASS、[browser CI 47784040556](https://github.com/KL-4ndroid/markit/actions/runs/47784040556) PASS。PR #32 Rev.021 HEAD 3745411 常規 CI 47784310672 PASS、Vercel status PASS；文件-only 未觸發 browser workflow，不冒稱該 HEAD 有 browser PASS。
- OperatingMarketWorkbench：既有 useVisibleViewportFrame(420) port 接入專屬 frame；短 viewport 改外層單一捲動，compact 時 checkout CTA 不 sticky，正常高度保留底部 CTA。CSS 僅 sales-workbench-* 命名範圍；fallback 無 sample 仍可捲。原 canRecordDeal、processing 關閉 guard、模式與完成順序不變。
- QuickAmountCheckout 長金額／CTA 換行、數字格 min-width；QuickTransactionGrid 商品名稱／價格／小計／總額與購物車數量控制排列適應窄版，保留 44px；PaymentMethodSelector 長標籤、grid min-width（共享補登介面也受益，04c 回歸）。不修改 QuickInteractionButtons、recordDealWithOptionalSalesPhotoEvidence、payload、金額運算、付款、庫存、權限、訂閱、照片流程或同步。
- 新 scripts/mux-mobile-sales-browser.mjs 實際 OperatingMarketWorkbench → TransactionWorkspace → QuickAmountCheckout／QuickTransactionGrid／PaymentMethodSelector，隔離 Link、產品讀取、toast、writer，synthetic viewport port、攔截所有外部網路。雙引擎 320/390/844×390 共 6 profiles；檢驗長金額不溢出、空單 disabled、短 frame／付款／CTA、取消零寫入、重新開啟 reset、processing 禁止關閉/Escape/輸入、精確快速收款及商品數量 payload、失敗保留 cart/payment、明確重試、成功 callback、canRecordDeal 關閉。合成 writer 並非正式交易；不會建立真實成交。新增靜態契約，保留所有既有安全 gate。
- 04b 最新 HEAD CI／Preview 未驗；先驗收 6/6 及完整回歸，再 04c 補登／歷史視窗。03-P1–P7 實機仍待補；本輪未合併 main。

### MUX-04b fixture 定位修正（Rev.023）

- 精確 HEAD `9563e4f3b2bca1e88ed164f713854df44a6a99f3`：[常規 CI 47790633902](https://github.com/KL-4ndroid/markit/actions/runs/47790633902) 3/3 PASS，Vercel GitHub status PASS；[browser CI 47790634018](https://github.com/KL-4ndroid/markit/actions/runs/47790634018) FAIL，job 146531702511 第 15 步，Chromium/320 在第 55 行 quickDone.isDisabled() locator timeout，尚未執行後續安全情境。之前 MUX-01/02/03 及首頁 fixture 已通過該 run 的前置步驟。
- 原因：實際 JSX template literal `NT${amount.toLocaleString()}` 的 $ 屬於插值語法，輸出 NT300，不含字面 $；fixture 三處使用了要求字面 $ 的 regex。修正定位符合現行文字，空單額外檢驗 NT0／現金、保持 disabled、付款、金額、購物車、處理中、取消、成功／失敗、精確 payload 等全部原條件。新增失敗診斷（只輸出合成畫面文字、幾何與計數），等待 capability gate 卸載；沒有改產品、寫入或交易規則。根因與其他情境仍待新 CI 證實。
- PR #32 繼續 Draft，正式 main 58f1c77 不變；最新 HEAD 雙 CI／Preview 待驗。先完成 04b 六組，再進入 04c。

### MUX-04b 商品定位校正與重試檢查（Rev.024）

- 精確 HEAD `e2ca82c000590b474926b723c1f904c211694895`：[常規 CI 47792242193](https://github.com/KL-4ndroid/markit/actions/runs/47792242193) 3/3 PASS、Vercel GitHub status PASS；[browser CI 47792242187](https://github.com/KL-4ndroid/markit/actions/runs/47792242187) FAIL，job 146537107358，Chromium/320 第 86 行商品卡片 locator timeout。診斷列出「測試商品超長名稱ABCDEFGHIJKLMNNT$300」、完成交易 NT0、calls=1、listeners=1；前序快速收款流程已走完取消、短 frame、processing guard、Escape、精確 payload、模擬成功 callback。尚未有完整 04b profile PASS，不能報為 1/6。前置首頁及 MUX-01/02/03 fixture 通過。
- 修正 Rev.023 過度泛化的判斷：CTA 使用 template literal（NT + 金額），商品卡片為 JSX literal NT$ 加 expression（NT$300）。商品定位改用合成商品名稱＋顯示價，獨立 assert 價格；新增快速收款 checkpoint 日誌、空商品 cart disabled、數量控制後總額、失敗後按鈕解鎖且不自動重新提交／不觸發完成 callback。保留原所有安全驗收，僅修改 fixture 與本文件，未修改任何產品程式或 writer。
- 6/6 profile 與最新完整 CI／Preview 仍待驗，正式 main 未改、PR #32 不合併。04c 待 04b 通過後開發。

### MUX-04c-1｜收入補登簡化／完整表單（Rev.025）

- 04b 精確 HEAD `2d75ea12f48a9e706b5652446c3e8d6fa4a216b6`：[常規 CI 47816414366](https://github.com/KL-4ndroid/markit/actions/runs/47816414366) 3/3 PASS；[browser CI 47816414419](https://github.com/KL-4ndroid/markit/actions/runs/47816414419) PASS，job 146619624156 確認 6/6（Chromium/WebKit × 320/390/844），快速收款／商品銷售、取消、processing lock、精確 payload、失敗重試與零真實寫入；Preview AUACX6m6nK69dWv8yiLya74emKGN READY 精確 SHA。正式 main 58f1c77 未變。
- AddRevenueDialog 接入同一 sales-workbench-* scoped frame 與 useVisibleViewportFrame(420)，原漸層 header、footer 與兩模式保留；正常高度內層 scroll，短高度外層單一 scroll；底部安全區、數量列 min-width／flex、長商品與金額換行、數值 inputMode decimal/numeric、備註 16px 與 resize-y。處理中補齊原本缺漏的模式、商品、數值、備註 UI disabled；不改既有 submit handler、金額計算、驗證、isBackfill/isManualEntry、資料日期、writer、照片 context 或後續 callback。此 UI 操作鎖定是有意的局部行為調整，不代表新增 domain idempotency。
- 新 scripts/mux-mobile-backfill-browser.mjs 實際 AddRevenueDialog＋PaymentMethodSelector，隔離產品讀取、toast、writer、viewport port；外部網路攔截；Chromium/WebKit × 320/390/844×390 六組。測取消零寫入、模式切換保留草稿、縮短 viewport、輸入字級／inputMode、數量、支付方式、disabled／Escape、導航恢復、簡化失敗保留及明確重試、完整模式成功、兩種模式精確 payload 與原選定日期；合成 writer，不是真實補登／庫存驗證或原生鍵盤。
- 04c 拆為 04c-1 表單及 04c-2 歷史紀錄／刪除確認，先驗收本批，再處理 DailyDealsModal、DealItem、DailyTransactionLog 等實際引用入口；不得真實刪除交易。PR #32 保持 Draft，尚未合併，精確新 HEAD 待雙 CI／Preview。

### MUX-04c-1 fixture 定位修正／04c-2 入口初審（Rev.026）

- 精確 HEAD `3c19a60192c77fdcbfc0b3fe953779712a7134b3`：[browser CI 47817931859](https://github.com/KL-4ndroid/markit/actions/runs/47817931859) FAIL，job 146624747364 第 16 步，Chromium/320，第 89 行 product.isDisabled() strict mode violation；商品名稱同時匹配商品卡片、移除、增加、減少四個按鈕。診斷 calls=3，已完成簡化取消／草稿／鎖定／失敗重試／精確 payload／成功及完整補登提交至 busy 狀態；未執行完整模式後續 payload assertion，不報完整 profile PASS。04b 六組及所有前序 fixture 回歸 PASS。Preview CBNH5rqhCTaKegjhksqwVRsa1bH4 READY 精確 SHA；常規 CI 47817931900 查詢時 in_progress（Windows、Hex PASS），需核對最後結果。
- 修正商品卡片 accessible name 首字錨定，獨立檢驗加入購物車前後唯一性；額外驗證移除按鈕 disabled 與完整模式提交期間 Escape 不關閉，增加簡化模式 checkpoint。僅測試及文件，未修改任何產品程式或 writer，不以 first() 掩蓋多重匹配，不減少安全斷言。
- 04c-2 唯讀入口稽核（3c19a60）：MarketDetailScreen 2050–2098 引用 DealDetailModal、DailyDealsModal、InteractionDetailModal，1471/1515 引用 DailyTransactionLog；StaffMarketDetailView 412/468/487、734–740 引用流水帳及 DailyDealsModal，員工不開 DealDetailModal；現行 canDeleteOwnRecord、deleteActorId、deleteSameDayOnly 必須維持。DailyDealsModal 54–108 固定 85vh/80vh，header/footer 無 shrink-0；DealItem 69–93 長金額/商品可能擠壓；DailyTransactionLog 344–426 自訂 portal 確認框沒有短視窗逃生捲動，遮罩在 deleting 時仍可關閉（待針對 UI dismiss guard 驗證）；DealDetailModal 98–264 60vh 內層列表及刪除按鈕；InteractionDetailModal 88–177 固定 80vh。後續將以 04c-2a 列表與流水帳確認、04c-2b 交易／互動詳情拆驗（實際引用、現行刪除權限、確認取消及 mock deletion，禁止真實刪除），不改刪除 service 或角色邏輯。此為原始碼風險，不是實機重現；04c-1 通過後才實作。
- 新 HEAD 雙 CI／Preview 未驗；PR #32 保持 Draft，正式 main 不變。

### MUX-04c-2a｜歷史列表與流水帳（Rev.027）

- 精確 HEAD `d2a5b54116c0bc0d5713de7f1a4a08e8b4f52940`：[常規 CI 47818765545](https://github.com/KL-4ndroid/markit/actions/runs/47818765545) 3/3 PASS、[browser CI 47818765488](https://github.com/KL-4ndroid/markit/actions/runs/47818765488) PASS，job 146627565528 實際日誌 04b 6/6、04c-1 6/6；Preview BmQ4UvmGMeb5UUaiRUQKksTsmDf5 READY 精確 SHA。合成 writer 測試，不是真實交易／原生鍵盤驗收。
- DailyDealsModal 接入既有 420px sales-workbench viewport frame，header/footer shrink-0、safe area、短視窗外層捲動、長字換行；DealItem 防長商品／大金額溢出，保留日期排序、highlight、付款和 onDealClick。
- DailyTransactionLog 列表 wrap、44px 刪除觸控、鍵盤 focus 可見；自訂 portal 換成 Headless UI Dialog（同原 z 層），可視高度及焦點管理，短視窗可捲至確認／取消；requestCloseDelete guard 避免刪除中 Escape／背景／取消關閉。此為有意的 UI 行為調整。原 canDeleteDailyLogEntry、selectedLog.id、allowDelete、ownActorId、sameDayOnly、delete service、loadDailyLog 和 callback 均維持；不改刪除 domain、tombstone 或資料庫。
- 新 scripts/mux-mobile-history-browser.mjs 實際 DailyDealsModal、DealItem、DailyTransactionLog，read-model 真實，mock active event service/interaction config/deletion service、阻斷外部網路、合成 viewport，雙引擎三尺寸共 6 profiles。測長商品及金額、highlight 選取、短視窗按鈕可達、無權限不顯示刪除、44px、取消／Escape 零刪除、處理中鎖定、失敗不自動重試、精確成交／互動刪除 options、模擬成功。無正式刪除，無新增 DB 或平台 API。
- 04c-2b DealDetailModal／InteractionDetailModal 待本批 CI 驗收後開始，PR #32 Draft 未合併。

### MUX-04c-2b｜成交及互動詳情（Rev.028）

- 精確 HEAD `e790633899a0d32fae611131b769d424dc1ead31`：[常規 CI 47825853807](https://github.com/KL-4ndroid/markit/actions/runs/47825853807) 3/3 PASS；[browser CI 47825853033](https://github.com/KL-4ndroid/markit/actions/runs/47825853033) PASS，job 146651886832 確認 04b、04c-1、04c-2a 各 6/6，共 18/18；Preview E14cUtADoDD5ZaLfoJoTRvv1BRR7 READY 精確 SHA。
- DealDetailModal、InteractionDetailModal 接入現有 420px sales-workbench frame、header/footer shrink-0、安全區及短視窗捲動；長商品名稱、大額、長備註與互動標籤換行；保留原排序、日期、付款、補登標示、照片 descriptor 及 expired 分支。成交詳情保留原生 window.confirm（本批不引入新瀏覽器 API），新增 isDeleting 時關閉／編輯 UI 鎖定；原 onDelete/onEdit optional gate、callback、handler 不改。
- 發現既存 MarketDetailScreen handleDeleteDeal 捕捉 service rejection 後 toast 但未 rethrow，DealDetailModal await callback 無法區分失敗／成功，且 dbStatus false early return 同樣可能 resolve。另列待評估缺口（須獨立核准 callback contract、錯誤呈現和 service/role regression）；本批未變更 parent handler 或刪除規則，不宣稱正式失敗重試已驗證。實際測試只涵蓋 modal 的合成 rejected callback。
- 新 scripts/mux-mobile-detail-browser.mjs 實際兩詳情及既有照片 AlbumImage；mock private image client 使用本地合成 blob、mock deletion/edit callback、viewport port、攔截外部網路。雙引擎三尺寸六組：只讀無操作入口、照片 preview／full variant 與 viewer 返回、過期不讀取、短視窗／長備註、原確認取消零刪除、處理中 close/edit/Escape/背景 lock、合成拒絕解鎖／明確重試、互動篩選與排序。未改照片檔案存取或全屏 viewer layout；全屏 viewport 與真實照片驗收留 04d。非正式資料刪除、授權 E2E 或原生觸控。
- 04c-2b 待精確 HEAD 雙 CI／Preview 及六組測試，再進入 04d 照片；PR #32 Draft，main 不變。

### MUX-04d-1｜成交照片主流程與待補卡片（Rev.029）

- 04c-2b 精確 HEAD `8c60400d68dcbb4a957003457ebcd4ef956db409`：[常規 CI 47846758899](https://github.com/KL-4ndroid/markit/actions/runs/47846758899) PASS、[browser CI 47846758932](https://github.com/KL-4ndroid/markit/actions/runs/47846758932) PASS，job 146724464209 04b／04c-1／04c-2a／04c-2b 各 6/6，共 24/24。Vercel GitHub status success，deployment 詳細核對服務當次連線失敗，不聲稱精確 Preview READY。正式 main 不變。
- 現行 owner/staff 入口使用 SalesPhotoEvidenceFlowDialog；舊獨立 PostSalePrompt／PendingListDialog／CapturePreviewDialog 不在這兩個現行路徑，保留原碼。主 Dialog 沿用原層級、狀態、blob URL 生命週期與 callback；接入既有 420px viewport port、sales-workbench frame/position/panel/body，窄高／短高可捲至 footer，安全區及長金額／商品名稱換行。上傳時返回鈕 disabled 對齊 reducer 已有 BACK/CLOSE 拒絕規則；不改 reducer、權限、相機／選圖、壓縮、上傳、R2、metadata、expiry 或本機資料。PendingTaskCard 長字及操作列換行，既有 actionable/status/payload read 不變。
- 新六組實際 React fixture 使用正式 reducer、假 payload read／camera／upload callbacks、外部網路攔截，檢查稍後補零 capture/upload、禁止處理項目、待補清單刷新、長文字、短高、預覽、重拍取消／相簿選擇、上傳鎖、失敗重試原 payload、成功返回、viewport cleanup。保留既有全 CI，更新舊固定容器契約為新 viewport 契約。未實測真實拍照、原生相簿、正式上傳、登入或雲端照片。
- 下批先核對精確新 HEAD 雙 CI／Preview、六組 fixture；再查現行相片檢視／其他照片入口與短高適配（04d-2），不刪舊元件、不啟用新功能。04e 全階段候選驗收及使用者發布同意；本批不合併。

### MUX-04d-1 fixture 初始掛載修正（Rev.030）

- 精確 HEAD `5dc0f10ca98166018f93f933ba421567dd627d99`：[常規 CI 47852324339](https://github.com/KL-4ndroid/markit/actions/runs/47852324339) 3/3 PASS；[browser CI 47852324420](https://github.com/KL-4ndroid/markit/actions/runs/47852324420) FAIL，job 146743967537，04b／04c-1／04c-2a／04c-2b 各 6/6 回歸 PASS，04d-1 第一個 Chromium/320 在入口「開啟拍照流程」等待 8000ms timeout，無完整 04d-1 profile PASS。Vercel Preview FinXGBwt9sN2ua5ScrWv1vAcuBxX READY、精確 SHA 核對。前一版本 8c60400 的部署詳細未核對不補寫歷史證據。
- 初始 fixture 沒有輸出 pageerror、未確認 React 初始掛載，且 esbuild 裸頁引入 next/image，可能依賴 Next runtime 設定。不能從 timeout 證明根因或判定產品故障。本次僅在隔離 fixture 用原生 img 替代 next/image wrapper（要求 unoptimized，保留 fill/尺寸/alt/class），保留真實 FlowDialog／PendingTaskCard／reducer／viewport port，使用真實 blob decode；不修改產品圖片元件、URL 生命週期、權限或任何 writer。
- 新增初始掛載 readiness、pageerror 即時輸出與失敗狀態診斷；強化縮圖及全圖解碼、禁止處理項目的相簿按鈕、上傳錯誤提示及無自動重試驗收。保留原 6 profiles、compact、取消、上傳鎖定、同 payload、成功返回、無真實寫入及訂閱解除檢查。若仍 FAIL，依具體診斷修正，不降低驗收標準。
- 此次兩檔（fixture、執行計畫）提交，精確新 HEAD CI／Preview 待核對，04d-2 尚未開始，main 不變。實機相機、相簿及上傳待後續授權驗收。

### MUX-04d-1｜WebKit 圖片解碼隔離修正（Rev.031）

- Rev.030 精確 HEAD `f59e54f11c171f94021ba856ccd7ecacd616b25c`：[常規 CI 47861278941](https://github.com/KL-4ndroid/markit/actions/runs/47861278941) PASS；Preview READY（2Yrq3prZUjMWyu9TeUDyoRj6QX67，精確 SHA）。[browser CI 47861278928](https://github.com/KL-4ndroid/markit/actions/runs/47861278928) FAIL，job 146775732986。既有 24/24 PASS；04d-1 Chromium 320/390/844 三組完整 PASS；WebKit/320 初始掛載、稍後補、待補清單及 compact frame 前序通過，停於 fixture line 56 img.complete / naturalWidth===160，畫面已有本機照片卡及操作。WebKit 390/844 未執行，不能宣稱完整 PASS。
- 失敗集中於 synthetic SVG blob 的解碼／載入；原全 URL route 可能攔截 WebKit 本機 blob，SVG 內在尺寸及 offscreen 載入亦為候選原因，未證明正式產品故障。改用 Node 內建 zlib 生成真實 160×120 PNG raster（不引入依賴），fixture 攔截全部 HTTP(S) 網路且僅允許 fixture 資源；blob URL 不走網路攔截。先使圖片可見並捲入，再嚴格驗證實際 complete／160×120／blob currentSrc；縮圖、首次預覽、重選後預覽均驗。解碼失敗記錄尺寸、完成狀態、來源 scheme、幾何、失敗請求，不刪除原回調／鎖定／權限／無重送斷言。測試真實元件及 reducer，媒體內容／callback／Next Image adapter 仍隔離。
- 本批只修改 browser fixture 與永久計畫，不改產品 UI、媒體、上傳或交易。新 HEAD 雙 CI／Preview 待核對；若 WebKit 仍失敗依新診斷定位實際原因，04d-2 待 04d-1 六組通過。正式 main 不變，PR #32 未合併。

### MUX-04d-2｜私有照片檢視與店主相簿（Rev.032）

- Rev.031 精確 HEAD `02bf395437283fc15edd71d834f3c254dc963733`：[常規 CI 47869470979](https://github.com/KL-4ndroid/markit/actions/runs/47869470979) 3/3 PASS、[browser CI 47869470886](https://github.com/KL-4ndroid/markit/actions/runs/47869470886) PASS（job 146804687138，04d-1 Chromium/WebKit 各 3/3，全 30/30）。Preview READY dpl_8rQ2UPwWoV1r9yWDV33S44TaYYSm 精確 SHA。先前 WebKit PNG/blob 問題已通過修正後 fixture，未測真實拍照／上傳。
- 依 [PR #32 preflight](https://github.com/KL-4ndroid/markit/pull/32#issuecomment-7489148887)：owner route 與成交詳情共用 OwnerAlbumImage。新增專屬 sales-photo-viewer-frame/panel + 既有 viewport port，安全區、短高 144px 最小 panel／外層 scroll、44px 關閉、圖片 contain、長錯誤獨立捲動；保留 z70、Dialog、thumbnail/full lazy access、fallback、blob cleanup。OwnerAlbumShell 長金額、日期、狀態與按鈕換行、窄版格、過期詳細資訊；ConfirmDialog opt-in fitVisibleViewport，保留 typed 永久移除、capability、onDelete/processing guard。未改權限、照片 reader/client、到期、刪除 service、交易、資料或平台契約；不碰舊獨立對話框。
- 新六組 Chromium/WebKit 實際 OwnerAlbumRouteSection/AlbumShell/AlbumImage/ConfirmDialog 隔離 fixture：staff deny、owner scope、只讀有效縮圖、full error fallback、短高、關閉、blob revoke、過期篩選不 fetch、capability disabled、輸入確認、取消零 callback、合成失敗與重試及精確 id。HTTP(S) 全攔截，使用真實 PNG blob、合成刪除，不接真實服務。保留之前 30 組與 nested detail viewer regression。
- 最新 HEAD 待雙 CI／Preview；04e 進行 diff、角色／資料安全、fixture 總驗、實機清單與正式發布條件。不得聲稱真實相機、登入、刪除或正式交易已驗；PR #32 未合併，main 不變。

### MUX-04e｜發布候選與整合驗收（Rev.033）

- 精確產品候選 `dc2d5543e8e0750dc8b6c0407bdba55f54d5e112`：[常規 CI 47871219962](https://github.com/KL-4ndroid/markit/actions/runs/47871219962) 3/3 PASS、[browser CI 47871220007](https://github.com/KL-4ndroid/markit/actions/runs/47871220007) PASS（job 146810903930，04b／04c-1／04c-2a／04c-2b／04d-1／04d-2 各 6/6，共 36/36）。既有歡迎首頁、MUX-01/02/03 browser 步驟均 PASS；常規 job 146810903941 Gold 83/83、Gate 5 32/32 precision=recall=1、Gate 6 Gold safety、private journal draft/conflict/idempotency/privacy、成交 completion reducer、權限及庫存相關契約 PASS。Preview deployment dpl_3ZgEidJRE32a7tHnyfFUjVQJWRaG READY、精確 SHA，[固定候選網址](https://markit-acthpm5r7-masons-projects-1db534c5.vercel.app)。main ref `58f1c775b4ff92a3e2fbfc578e231c9528cbf51b` 不變；比較 ahead 13 / behind 0、PR #32 mergeable。
- 安全範圍：比較 27 檔：14 個產品 TSX（11 markets、3 sales）、1 CSS、1 workflow、6 隔離 fixture、4 static contract 測試、1 文件。產品差異人工覆核集中在 viewport port、排版、控制項 inputMode/disabled、Headless UI dialog/close lock、確認視窗 opt-in。無 lib/domain、writer、API、migration、資料表、依賴、認證、角色、方案、照片 reader/client/storage 或 release gate 修改；新增 browser 步驟不移除既有步驟。實際交易計算、payload、付款、庫存、相片權限與到期行為的既有測試保留。
- 既存缺口：04c-2b 所記 MarketDetailScreen handleDeleteDeal 失敗 catch/early return 可 resolve，父 callback 不保證傳遞失敗；不是本 PR 新增，仍列獨立需核准的 contract 修正。不得將 mock rejected callback 當成正式刪除失敗處理證明；不測真實刪除。相機／相簿返回、已登入角色、實際資料及網路中斷需實機；本輪 Browser list_tabs 失敗（requires originating browser context），無法做實際 Preview 互動，部署 READY 不代表 E2E。依 6.1 需使用者明確同意本 PR 的環境受限發布，不能沿用 PR #31/#33 授權。
- 回退基準：正式 main `58f1c775b4ff92a3e2fbfc578e231c9528cbf51b`（HF01 已上線）。如有新增營業阻塞或資料安全回歸，停止後續推進，優先修正或依核准流程 revert PR #32 merge commit，保留既有資料，禁止 reset 或刪資料。尚未執行回退或正式發布。下列實機項目待補，若沒有可安全操作的場次／權限，標記 BLOCKED_ENV，不製造真實成交或刪除。

| ID | 實機操作（優先唯讀／取消） | 預期 | 狀態 |
|---|---|---|---|
| 04-P1 | 營業中快速收款：輸入金額、切換付款方式、直橫切換、取消；不按完成收款 | 可達所有控制、無縮放／裁切、取消零提交 | 未驗 |
| 04-P2 | 商品銷售：選品、調整數量、查看總額、切換付款方式後取消；不確認成交 | 可捲動、長字換行、原金額及購物車語意維持 | 未驗 |
| 04-P3 | 收入補登簡化及完整模式：輸入測試值、開關鍵盤、切換模式及取消，不保存 | 無遮擋，原模式與欄位驗證維持 | 未驗 |
| 04-P4 | 成交歷史／互動詳情：唯讀查看、返回、開啟刪除確認後取消（僅有權角色） | 只讀限制、原資料、排序及返回正常 | 未驗 |
| 04-P5 | 待補照片：只讀查看現有任務、照片預覽及關閉；如有專用獲准測試任務，可拍照選圖後取消，不上傳／不覆蓋現有照片 | 操作可達、取消不造成新成交、不改既有本機照片 | 未驗 |
| 04-P6 | 店主相簿：狀態篩選、原圖、關閉、過期標示；有權且現有入口才開刪除確認後取消，不確認 | 角色隔離、照片隱私、過期不讀取、長文及底部可達 | 未驗 |
| 04-P7 | iOS Safari/PWA、Android Chrome/PWA（記錄裝置、瀏覽器與版本），鍵盤、旋轉、手動 zoom、背景返回 | 不禁用 zoom、操作連續、無異常位移；原生拍照及上傳僅經專用測試資料與獨立同意 | 未驗 |

- 下一步：本次僅追加文件，精確新 HEAD 必須重新確認雙 CI／Preview；取得使用者同意後才合併 PR #32 至 main、核對 merge tree、production SHA/READY/alias 及 main CI，保留實機清單。MUX-05 先做 app chrome／底部導覽、頁面捲動及返回狀態唯讀稽核，再小切片；不得修改同步／權限。未開始 MUX-05 實作。

### MUX-04 FINAL／MUX-05a｜發布與導覽初步稽核（Rev.034）

- 使用者明確同意依 6.1 環境分層驗收發布 PR #32，保留 04-P1–P7；精確候選 `018cafde77f35221dbf1366a7b206b162aa3a551`：[常規 CI 47879734353](https://github.com/KL-4ndroid/markit/actions/runs/47879734353) PASS、[browser CI 47879734335](https://github.com/KL-4ndroid/markit/actions/runs/47879734335) PASS（job 146840891374 36/36 profiles）；Preview dpl_5MLdVt17QJqCq32SkEkqbhKLmt3X READY 精確 SHA。候選相對 dc2d554 僅文件差異。PR #32 已解除 draft 並以 expected HEAD 合併；main `01bde80779703adcd40cc3a4f4dadd7a5e42ac90` tree 45d80e6e12801624fb405234a41e659b54c0489d 與候選完全相同。
- Production dpl_97fXL3Ff6QM8UQjrGxaBxXoqhhK READY、target production、source SHA 精確一致，正式 alias [markit-app-mocha.vercel.app](https://markit-app-mocha.vercel.app/) 已對應此部署。main push CI：Web launch quality gates 47888054264: in_progress；MUX mobile browser fixture 47888054002: in_progress（觀測時狀態，後續核對實際結果）。不宣稱正式實機 PASS。回退基準 58f1c77；既存成交刪除 callback 缺口、04-P1–P7、MUX-01/02/03 實機待補維持。
- MUX-05a 以新 main 為基準，只讀 AppChrome、BottomNavigation、AppBottomNavigationBar、app/layout、app/page、app/markets/page、app/products/page、navigation-store、market-detail-route 及既有 navigation tests；搜尋 hide/show 使用點後核對五處來源。下列為 source risk hypotheses，不是已重現的手機故障：

| 切片 | 觀察／可能風險 | 實作與驗收範圍 |
|---|---|---|
| 05b-1 | navigation-store 已用 Set 管理 reason；5 個現行使用點仍共用預設 legacy。AddRevenueDialog isOpen false 時 showNavigation、未見 effect unmount release；跨視窗可能互相提前 show 或卸載後遺留 hide。 | 元件 scope 的唯一 reason 與成對 lifecycle cleanup；保留 visibility store 與既有角色/方案 navItems；真實 React nested open/close、route unmount、strict replay、重複進出 fixture。 |
| 05b-2 | AppBottomNavigationBar fixed bottom-0 與條件 -bottom-24/translate-y-24 並存，hidden CSS 仍可能保留 focus/click；AppChrome main 固定 6rem + safe-area padding，nav 實際高度受大字及寬度影響。 | 先量測 320/390/844×390、大字、safe area、hidden/restored、桌面 sidebar；只修 scoped nav/留白/可觸及，不修改 public/auth/subscription guard 或使用者縮放。 |
| 05c-1 | markets list 保存 stage/filter/query/scroll，固定 v1 session key，未依 actor/owner scope；還原靠 80ms timer，資料與篩選未完全就緒可能提前消耗。 | 先確認 session port 既有資料／切換帳號安全規則；不得讀取未授權資料。保留明確 returnTo allowlist；設計最小可驗證狀態隔離與恢復，單獨審查涉及私隱的 key 變更。 |
| 05c-2 | products list 已有 actor/owner/role scoped key、deferred query 等待；80ms timer、頁面縮短／背景恢復仍需驗證。 | 保留分類、搜尋、inactive 角色限制與 fromMarket；測試返回、空清單、延遲資料及取消，無全站任意 scroll reset。 |
| 05d | 05d-1a/b、2 雙 CI／專項 PASS；3a list refresh scroll 12/12 PASS；3b-1 12/12 PASS；3b-2 photo 6/6 PASS；4a banner stack 6/6 ×2 PASS；4c cleanup static PASS；4b/d/C overlay/sync fixture viewport、slow/actor gate 待驗；4e/5/05e 待最終整合；5 matrix。 | 使用既有 lifecycle port，測量連續性和 loading 版面，不更改 sync/認證/角色 gating。 |
| 05e | 整合 | 既有 V2.4.1、MUX-01–04 回歸、三尺寸雙引擎、桌面、iOS/Android 實機與發布門檻。 |

- 05b-1 優先：檢查 app/markets/page.tsx（add choice、單次/固定表單、deep link）、app/products/page.tsx（新增及 deep link）、AddRevenueDialog、ProductDetailScreen、MarketDetailScreen 的完整生命週期與既有 tests；不要改 onSuccess/writer、開啟權限或其他未授權功能。先核對 main CI 最終結果，若失敗優先處理，不推進新產品切片。05a 本批只寫計畫，無程式變更；新 Draft PR 待建立/驗證。每批依 6.1 及 AGENTS.md 維護精確證據。

### MUX-05b-1｜獨立導航隱藏原因 baseline（Rev.035）

- main `01bde80779703adcd40cc3a4f4dadd7a5e42ac90` 常規 CI [47888054264](https://github.com/KL-4ndroid/markit/actions/runs/47888054264) PASS；[browser CI 47888054002](https://github.com/KL-4ndroid/markit/actions/runs/47888054002) job 146870425216 仍在 Install isolated pinned browser test dependency，未報 failure 或 PASS。依 Rev.034 不先修改產品。PR #34 分支 codex/mux-05-navigation。
- 已逐一核對五處 legacy hide/show、render guard、成功及取消 callback。AddMarketForm / AddProductForm / EditMarketForm / FixedScheduleForm 成功先 onClose 再 onSuccess；EditProductForm 商品狀態切換會 onSuccess 但不關閉，故後續不得用 onSuccess 釋放隱藏。市場選單轉單次／固定表單屬同一流程，應保持隱藏；deep-link 權限 guard 保持。AddRevenueDialog 現有 useEffect reset 行為不改，只有導航生命週期需分離。所有父頁 early-return loading/error/role gate 的實際 surface unmount 亦必須釋放，不能只用可能殘留的 open state。
- 本批 tests/app-navigation.test.ts 新增既有 navigationStore baseline：獨立原因重疊、重複 hide/show、未知原因、legacy coexistence、只有實際可見狀態改變才通知、unsubscribe cleanup、finally 清除測試原因。測試已提交，尚未聲稱新 HEAD PASS；原 role-aware navigation assertions 保留，未修改 store 或產品。
- 下批在 main 雙 CI PASS 後：以 scoped lease / React effect cleanup 實作，每次 acquire 使用獨立 token（可選 Symbol，legacy string 相容），同一元件或同類多 instance 不互相釋放。以實際渲染的 surface 管理生命週期；市集選單／單次／固定切換保持同一流程 lease，勿更動 onSuccess 行為與 permission/route guard。專項實際 React fixture（包含 AddRevenueDialog、共用 lease、導航訂閱；mock DB/writer、外網封鎖），驗證 nested close、unmount、reopen、StrictMode cleanup；若不能真正 render 全頁，明記 fixture 範圍，以 static wiring 契約補強。05b-2 幾何／hidden focus 留下批。
- 正式 main 不變，無寫入或實機測試。本批僅測試與文件，不將 baseline 等同生命週期修正。

### MUX-05b-1｜獨立導航 lease 實作（Rev.036）

- main `01bde80779703adcd40cc3a4f4dadd7a5e42ac90` [常規 CI 47888054264](https://github.com/KL-4ndroid/markit/actions/runs/47888054264) PASS、[browser CI 47888054002](https://github.com/KL-4ndroid/markit/actions/runs/47888054002) PASS（job 146870425216，36/36 MUX-04 回歸）；Production READY 保留。Rev.035 `17c56b5fda322f0f6006ee6e864dd11d9a4136b3` [常規 CI 47889283395](https://github.com/KL-4ndroid/markit/actions/runs/47889283395) 3/3 PASS，role-aware 與獨立原因 baseline log PASS；該 tests/docs-only commit 不觸發 browser path filter。
- navigationStore 保留 string reason 與既有 API、Set 及通知契約；新增 acquireHideLease，每次獨立 Symbol token，cleanup 重複呼叫也不能釋放別人的 lease。NavigationVisibilityLease / useNavigationVisibilityLease 使用 React effect cleanup，不新增 browser API 或 platform contract。五處原 legacy 手動 hide/show 全移除：markets list 實際 render branch 內一個 OR lease 保持選單→單次/固定交接；products list actual branch lease；MarketDetailScreen/ ProductDetailScreen 依現行表單渲染條件；AddRevenueDialog isOpen hook（保留原 reset）。MarketDetailScreen 只移除原 onSuccess 的導航副作用，其餘 callback、交易、表單、deep-link/role/plan gate 不改。ProductDetailScreen onSuccess 更新封面仍保持開啟時 hide。
- 加強既有 app-navigation test：獨立 token、重複 release 與 legacy coexistence、五處 wiring source contract。新增 scripts/mux-mobile-navigation-browser.mjs 六組 Chromium/WebKit 320/390/844×390，以實際 BottomNavigation/useSyncExternalStore、lease、AddRevenueDialog 與合成父頁狀態，development StrictMode、隔離 Next link/role/subscription/DB/writer，不連外。驗證選單→表單切換無額外通知、兩獨立視窗、實際補登開關及父頁／補登卸載、重開、root cleanup、導航 item/active 基準與零交易。未 render 真實登入後五個父頁，static wiring 補證，未實測手機。
- 不更動導航幾何、hidden focus/aria、AppChrome padding（05b-2）；未更動同步、權限、資料、付款、資料庫。最新 HEAD 雙 CI／Preview 與六組 fixture 待核對，main 不變，PR #34 未合併。

### MUX-05b-2｜導航布局及不可操作隱藏（Rev.037）

- 精確 HEAD `6a3666870260a3a15e88e1e806825f83d2c391c2`：[常規 CI 47890941735](https://github.com/KL-4ndroid/markit/actions/runs/47890941735) PASS、[browser CI 47890941634](https://github.com/KL-4ndroid/markit/actions/runs/47890941634) PASS（job 146880686120；05b-1 六組全部 PASS）；Preview dpl_CUDrXGwqYVxLvVNsDYHswBdtNR3W READY 精確 SHA。
- AppChrome authenticated branch 使用 app-chrome-layout/content，共用 CSS 尺寸：直向 5rem + safe bottom，短橫向 3.5rem + safe bottom，main reserve 同尺寸 + 1rem，hidden 不改 reserve；桌面 sidebar／public/auth flow、Demo 舊樣式保留。正式 BottomNavigation opt-in fitMobileShell；不新增 viewport 或 resize 監聽器。左右安全區及放大文字、44px min targets；短橫向 icon+label 橫排。移除原 -bottom/translate 疊加，hidden 使用 visibility、pointer-events、inert、aria-hidden，data-navigation-visible 為明確測試狀態；不變更 role/plan/path/navItems 或 lease store。正式 main 不變。
- 更新 responsive shell 靜態契約與原 05b-1 lifecycle fixture（改檢查 data-navigation-visible，不降低狀態斷言，保留六組）。新 05b-2 fixture 兩引擎各 7 profile：320/390/844，16/20/32px root、合成左右40px及底部34/21px、1280 desktop；實際 BottomNavigation/AppBottomNavigationBar/desktop 與 production CSS、合成 app shell、role/Next adapter，查 44px 雙向 hit target、safe-area/高度/底部可達、hidden 無焦點/誤觸、無捲動跳動、staff nav、desktop、Demo opt-out。非登入後 AppChrome 全頁／實機；root font 與 safe-area 為合成。最新 HEAD 待雙 CI／Preview，05c-1 不提前開始。
- 保留 MUX-01/02/03/04 及 HF01 驗收狀態，不改同步、交易、權限、資料、平台或 viewport meta。

### MUX-05b-2｜React 18 native inert 相容修正（Rev.038）

- 精確 HEAD `f2eb96d9db51e7331d77a89512a9ae5acf633c8f`：[常規 CI 47894656729](https://github.com/KL-4ndroid/markit/actions/runs/47894656729) 3/3 PASS；[browser CI 47894656746](https://github.com/KL-4ndroid/markit/actions/runs/47894656746) FAIL（job 146893829042）。05b-1 6/6 回歸 PASS；新增 05b-2 Chromium/320/16 到 hidden 斷言第 63 行第 115 欄，native inert property false !== true；先前 80px dock geometry、safe-area、44px target、padding 和 last action reachability 已通過該組先行斷言，其他 profile 未執行，不報 14/14。Vercel GitHub status failure 指向 build-rate-limit，非已驗證的程式建置失敗，標記 BLOCKED_DEPLOY_QUOTA；參見 [PR #34 記錄](https://github.com/KL-4ndroid/markit/pull/34#issuecomment-7492572689)。本輪仍為同一 quota status。
- package.json React 18。原布林 inert={!visible} 未成為有效 DOM inert；使用 React 18 相容的空字串 attribute（僅型別橋接，visible 時 undefined 移除），保留 aria-hidden、visibility、pointer-events、stable padding。無新增 DOM API、dependency、業務或安全邊界變更；React 19 升級時重新檢查此橋接。新增明確 DOM attribute/property 診斷與重新開啟移除斷言，不略過原鍵盤焦點及 14 profiles。
- 本批必要產品 bug 修正、fixture／static contract／永久計畫同一 commit；最新 HEAD 完整雙 CI／Preview 待確認。若 Vercel quota 持續，不反覆重試、不變更方案、不繞過 release gate；先保留 main 01bde80、PR #34、實機待驗，05c-1 未開始。

### MUX-SKILL-01｜Jakub’s Skills 導入（Rev.039）

- 使用者要求先插入安裝與利用。固定 https://github.com/jakubkrehel/skills @ `102958398bc713f27ac352d84c0d3efce0544e95`、MIT；13 skills、70 個技能文件及 agent YAML、1 原 LICENSE，71 upstream blob SHA 與來源一致；安裝 .agents/skills。保留 [導入規範](JAKUB_UIUX_SKILLS.md)、[manifest](third-party/jakub-skills/manifest.json)、原 LICENSE；AGENTS.md 路由更新。未執行 npx、未改 npm lock/dependencies/runtime/CI 權限；非全域安裝。未宣稱完整安全審查。
- 採用 better-interface、7 domain skills、interface-review、break、state-machine、variant、build-design；afk/upskill/explain-interface 不裝。user-invoked 邊界保留，既有 fixture 隔離與安全門檻優先，禁止公開測試路由及真實寫入。後續對話主動載入相關 SKILL.md／references。
- 05b-2 精確產品 HEAD `1f497281d818a57ed2672927834a82c4dacb8658`：[常規 CI 47948271757](https://github.com/KL-4ndroid/markit/actions/runs/47948271757) PASS；[browser 47948271770](https://github.com/KL-4ndroid/markit/actions/runs/47948271770) FAIL 於 fixture line 73:184 Demo 判斷 true !== false；05b-1 6/6 回歸 PASS。Chromium/320/16 原 inert attr/property、focus、reopen 及 staff 先行斷言通過；其他 profiles 未完成。精確 Preview dpl_Q93Q3NWF8KHwq7ao8T77C759TX44 READY，前次 quota 至此 HEAD 已解。新 skills/docs HEAD 仍須核對。
- 首次 accessibility/layout 部分證據審查：Demo 共用 selector 可能在 React commit 前命中 formal dock，下一批先修 fixture 等待明確 Demo branch／formal detach，維持全部 14 profiles；固定高度於 200% 文字是否裁切仍需實測。非七領域完整 review、非實機。05c-1 未開始，本批只技能／文件，main 不變。

### MUX-05b-2｜恢復原計畫與主題相容同步（Rev.041）

- 使用者授權 PR #36 合併後恢復原 MUX。精確主題候選 273c9f5 雙 CI PASS（47978862531、47978862459；11 presets core/interaction/gradient、原匯入/匯出契約、36/36 MUX-04、Gold 83/83），Preview dpl_2uqF4p5k7ah798dek2kUdfqdxGGT READY；已合併 main `c5a4f36768f55d0c76cfb31adc8b15adc63361d6`，tree 8e300d42e3d8d8b1a3e65f64476d4f56aafea3cb 與候選相同。Production dpl_91jzUsbcq14fuAJYi7MWDFPwgTvN READY、精確 SHA 與正式 alias 核對成功。main push [47979988314](https://github.com/KL-4ndroid/markit/actions/runs/47979988314)、[47979988372](https://github.com/KL-4ndroid/markit/actions/runs/47979988372) 觀測中。主題手機切換、重新整理、舊收藏與進階調整待實機；既有 MUX 實機待驗保留。
- 本次從 main tree 加入 MUX 專屬變更，雙方共用的 74 個 skill/文件 blob 必須一致（以實際檔案清單核對），只有 CSS 與 AGENTS 有需整合的差異。兩邊 CSS 均為舊 base 的純追加，保留主題規則及原 MUX dock 規則；AGENTS 以最新主題策略為準，恢復 MUX，禁止大改版。PR #35 保留為未採用實驗，不合併。兩父 commit 保留原 MUX 歷史與新 main。
- 原 MUX 05b-2 browser 47964412257 FAIL：Demo selector 在 React commit 前可能命中 formal dock（line 73）。本批只修 fixture，先等待 formal dock detached，再以排除 .app-bottom-navigation-fit 的 selector 確認 Demo 可見、唯一、五連結；不刪原 inert／focus／geometry／staff／desktop 檢查。不稱已通過其他 profile。新 HEAD 雙 CI／14+6 profile／Preview 待驗；不提前 05c-1。保留現行 UI，不新增資料操作或平台 API。
- 後續：核對 main CI 終態；若有失敗優先處理。再核對本批精確 CI／Preview；05c-1 市集清單返回、05c-2 商品清單返回、05d 首頁與背景恢復、05e 整合驗收。Jakub's Skills 用於局部品質提升，不再整體 redesign。

### MUX-05b-2｜WebKit 可用視窗量測（Rev.042）

- 精確 main c5a4f36：常規 CI [47979988314](https://github.com/KL-4ndroid/markit/actions/runs/47979988314) 與 browser [47979988372](https://github.com/KL-4ndroid/markit/actions/runs/47979988372) 均 PASS。PR #34 Draft，精確 d041377842914130cd4b80add256213a99b1f61a 較 main ahead 8／behind 0，常規 CI [47980248701](https://github.com/KL-4ndroid/markit/actions/runs/47980248701) PASS，Vercel commit status success；browser [47980248505](https://github.com/KL-4ndroid/markit/actions/runs/47980248505) FAIL（job 147187535195）。MUX-04 36/36、05b-1 6/6 PASS、05b-2 Chromium 7/7 PASS（Demo 等待已通過）；WebKit 第一組 320/16 高度先通過，dock frame 失敗：innerWidth 320、nav rect x=0 width=312 bottom=568 height=80。剩餘 6 WebKit profile 未執行。
- app/globals.css 原有 ::-webkit-scrollbar width/height 8px。假設 classic scrollbar 占用可用 viewport，原 fixture 比較外部 width 不夠精確；非已證明產品缺陷。改測 documentElement.clientWidth、scrollWidth、innerWidth 及左右邊界；gutter 必須 0–9px、外部 viewport 仍符合 profile、禁止文件水平 overflow，dock 必須完整貼合可用布局寬度，hit targets 以可用寬度及 safe area 驗證。新增失敗診斷，不放寬高度、44px、focus/inert、文字、底部保留、角色、Demo 或其他斷言，不隱藏捲軸或改產品 CSS。需新 CI 實證，若 clientWidth 不支持假設，依實測修正產品或 fixture。
- 依 Jakub better-layout/accessibility/typography 與跨平台 guardrails 做局部 source/evidence review；其他領域、真實登入、實機、200% 實際系統縮放仍未驗。05c-1 原始碼初步核對確認固定 v1 session key 與 80ms restore；不提前修改。PR #34／main 不合併，先驗精確新 HEAD 雙 CI／Preview 與 14+6 profiles。無產品、權限、資料、依賴變動。

### MUX-05b-2｜獨立固定定位與捲軸因果驗證（Rev.043）

- 精確 dbada456289b6006b27ae68b2eb64527b95070cc：常規 CI [47981109350](https://github.com/KL-4ndroid/markit/actions/runs/47981109350) PASS，Vercel status success；browser [47981108876](https://github.com/KL-4ndroid/markit/actions/runs/47981108876) FAIL（job 147190369866）。04 36/36、05b-1 6/6、05b-2 Chromium 7/7 PASS；WebKit 320/16：innerWidth/clientWidth/scrollWidth 均 320，dock rect x0/right312/height80/bottom568，五按鈕 59.203×63px、文字圖示 fits；剩餘六組 WebKit 未執行。Rev.042 以 clientWidth 解釋固定區域寬度的假設不足，不能放寬為 8px dock 誤差。
- 新增隔離 fixture 原生 fixed inset:0 對照，不使用產品 class/style；若 fixed 與 document clientWidth 不同，必須證明差距與原始根捲軸 computed width 相符、document 確實可捲動、暫時僅在測試 DOM 將根捲軸寬度設為 0 後原生 fixed 回復完整 clientWidth、移除測試樣式後回到原本 fixed width。若任一因果檢驗不成立即 FAIL。dock 仍需吻合原生 fixed 全寬、底部、左右邊界，維持原高度、44px target、safe area、focus/inert、文字、底部保留、角色、Demo 與零 document overflow 標準；沒有產品 CSS 變更。記錄對照及前後診斷，不能以 8px 無條件豁免。
- 此為可證偽的 fixture 修正候選，未本地執行 WebKit（目前工具環境無其執行檔），未證明原生 fixed 行為，需精確新 HEAD CI。若原生對照或因果失敗，先針對產品 CSS／WebKit layout 查證；不得再單純擴大容忍值。維持 Draft PR #34、main c5a4f36、正式實機待補。05c-1 唯讀審查確認既有 useMarketsQuery 可辨識 loading/error、session port 與商品 scoped key 可重用；市集逾時清單位置未恢復。尚未修改產品程式，等雙 CI／Preview PASS 後開始。

### MUX-05b-2｜以獨立原生 fixed 邊界驗收並完成全矩陣診斷（Rev.044）

- 精確 6cdecadd0efee421b114e0d0b87942e5ab562b64：常規 CI [47982601874](https://github.com/KL-4ndroid/markit/actions/runs/47982601874) PASS；Vercel status success；browser [47982601865](https://github.com/KL-4ndroid/markit/actions/runs/47982601865) FAIL（job 147195242368）。05b-1 6/6、05b-2 Chromium 7/7 PASS。WebKit 320/16：獨立 classless native fixed inset:0 與 dock 完全同寬 312、left0/right312/bottom568；innerWidth/clientWidth/scrollWidth 320；root scrollbar computed 8、scrollable true；暫時移除根捲軸寬度與還原均 312。故原生 fixed 對照成立，捲軸因果假設未成立。不能將未證實的因果當成通過條件或聲稱已證實捲軸原因。
- 查核產品 CSS：mobile dock 使用 fixed 左右邊界與既有 safe-area/padding，高度與 document reservation 獨立；root 有 max-width:100vw、overflow-x:clip 及既有 8px 捲軸規則，未發現 dock 自身額外 8px 寬度限制。測試契約改為兩項獨立幾何：document scrollWidth 不得超過 clientWidth（1px rounding），dock 必須精確吻合每次角色量測重新建立的 classless native fixed 之左右邊界／寬度／底部（原 <2px rounding）；原生 fixed 必須貼左及底、不得超出文件，與外部 viewport 的差距不得超過實測 computed scrollbar width 加 1px rounding，存在差距需 document 可捲動。這是有界的原生對照，不是給 dock 任意 8px 豁免；若 native 參照本身異常或 dock 不吻合即 FAIL。保留高度、觸控、safe-area、inert/focus、角色、Demo、last action reachability 與原 document overflow 斷言。
- 移除未能證明因果的臨時 stylesheet mutation，保留 Rev.043 歷史數據。所有 14 profiles 各自執行，單組失敗收集 message、DOM 診斷並繼續，最後必須 14/14 PASS 才允許 CI 成功（不吞失敗）。尚未本地 WebKit 執行；本輪沒有產品 CSS、資料、角色、依賴或正式 main 變更。保持 Draft PR #34、精確新 HEAD 雙 CI／Preview 驗收門檻，05c-1 待開始。實機 iOS/Android 仍待補。

### MUX-05c-1a｜市集清單隔離與還原實作（Rev.045）

- 精確 47c5534f2548158a2d413b70b748fb43cf5540cb：常規 [47984585340](https://github.com/KL-4ndroid/markit/actions/runs/47984585340) PASS；browser [47984585326](https://github.com/KL-4ndroid/markit/actions/runs/47984585326) PASS（job 147201792175），05b-1 6/6、05b-2 matrix summary passed=14 failed=0，Vercel commit status success。WebKit 各 mobile profile 原生 fixed 與 dock 同邊界；捲軸因果仍未證實。正式 main c5a4f36，Draft PR #34 mergeable。
- 依 AGENTS、cross-platform guardrails、Jakub better-layout/accessibility/typography 做局部審查：固定 v1 session key 無 actor/owner/role 邊界；原 80ms timer 與 useMarkets 空陣列不能區分 query loading/empty/error；詳情逾時 shell 縮短頁面未恢復。其他 UI 域未全面審查。
- 新 lib/markets/market-list-return-state.ts：沿用 session-state port，JSON tuple scope key actor/owner/role（staff 細分），不讀取/遷移舊 v1；容錯解析、儲存失敗不阻斷操作、clamp 純函式。app/markets/page.tsx 使用 keyed scope remount 隔離真正切換、同 actor background refresh 保留元件且既有 ready gate fail closed，初始化 async cancellation；URL view/progress 明確優先，不在 URL replace 後重讀；useMarketsQuery 分辨載入、錯誤、真正空清單，錯誤不覆蓋舊記錄；兩個 RAF 等已渲染 layout、夾限可達捲動範圍、使用者變更篩選取消待還原、8s timeout 回到開啟前位置。無資料寫入、同步／業務權限或 returnTo allowlist 變更。DOM 捲動限於頁面 presentation，session 透過 port。
- 更新 market-list-ui 靜態契約、加入 market-list-return-state unit 至既有 manifest（scope、無 v1 migration、破損儲存、role、clamp、port failure）。本地未執行完整 CI 或 WebKit。下一批 05c-1b 用真實 React page fixture 驗證跨帳號／role refresh、慢載入與空／錯誤／篩選／返回、逾時、URL 優先及捷徑、320/390/844 Chromium/WebKit，再啟動 05c-2；先確認本 HEAD 雙 CI／Preview。正式登入與實機待補；保留現有 UI。
 
### MUX-05c-1b｜真實 React 市集清單返回 fixture（Rev.046）

- 精確 0ccf73b9a326e8d1e6a55bd162840e27d7bc0356：常規 [47986084558](https://github.com/KL-4ndroid/markit/actions/runs/47986084558) PASS、browser [47986084639](https://github.com/KL-4ndroid/markit/actions/runs/47986084639) PASS、Vercel commit status success；PR #34 draft mergeable、main c5a4f36 未變。上一批新增 unit/static 通過；此前 browser CI 未包含新清單實際操作驗收。
- 新 scripts/mux-mobile-market-list-return-browser.mjs：esbuild 實際 app/markets/page.tsx、MarketListCard、MarketSearchField、Tabs、MarketDetailLoadingShell、MarketReturnLink、view models、session-state Web adapter 與 production Tailwind CSS；隔離 Next route、auth/role、db readiness/query、finance、無關寫入表單及 toast；合成 owner a/b 資料，拒絕外部 request。測試 v1 不採用、分類/篩選/搜尋/長清單 scroll、詳情返回慢查詢和 error 不消耗存檔、真實 8s timeout 恢復、資料縮短 clamp、背景角色 refresh 保留搜尋、帳號／staff role 隔離、URL 優先、owner/staff add shortcut gate、document 無水平溢出。測試 form 本身為 stub，不宣稱真實表單寫入或 auth/router E2E。
- Chromium/WebKit 各 320/390/844，三個 viewport × 兩引擎 = 6 profiles，各組獨立 diagnostic、末尾全數通過 gate；加入 workflow PR/main paths 與執行 step。依 Jakub layout/accessibility/typography 審查實際控制、名稱、返回連續性；其他域未全面 review。無產品程式／DB／權限／依賴更動。背景 refresh 的 scroll 本輪未驗（僅搜尋保留），真正無資料/無篩選命中及正式實機仍需額外證據；本地無瀏覽器執行，待精確新 HEAD 雙 CI／Preview、6 profiles，再開始 05c-2。

### MUX-05c-2a｜商品清單狀態與操作連續性（Rev.047）

- 精確 cb020901907cd7804bf765023251507d31ba1884：[常規 47992524450](https://github.com/KL-4ndroid/markit/actions/runs/47992524450) PASS、[browser 47992524328](https://github.com/KL-4ndroid/markit/actions/runs/47992524328) PASS（job 147227932496），05b-2 14/14、05c-1b 6/6（Chromium/WebKit 320/390/844），Vercel status success，PR #34 draft mergeable，main c5a4f36 未改。背景 refresh scroll／真實空資料／正式實機仍待補。
- 依 AGENTS、guardrails、Jakub layout/accessibility/typography 局部審查：商品原 v2 只區分 staff/owner，role 切換可能共用 state；useProducts 將 loading/error 變空陣列；80ms timer 未依實際 layout；開啟商品卡無逾時解鎖。保留現有 sticky 搜尋、分類、商品顯示、role/plan 能力及 fromMarket allowlist。
- useProductsQuery 新增明確 loading/error 及結果 scope 檢查，原 useProducts 仍提供陣列 API，原查詢條件／排序／權限不變；沒有寫入、migration 或同步變更。商品 key 保留既有 owner v2（已 actor/owner scoped）；staff 改 v3 tuple 包含實際 staffRole，不遷移不明角色 v2。keyed child 隔離 identity/role，same actor refresh 保留 state 且維持 ready gate；async db 初始化取消。等待 query ready、deferred search 一致及雙 RAF 後 clamp；抽出共用純函式 lib/navigation/list-scroll-position.ts（市集原 export 保留）。操作篩選取消 pending；未完成 restore／query error 不覆蓋暫存。photo metadata query 等有效清單、既有固定縮圖與 scope/cancellation 保留；不等待遠端照片服務才能使用清單。商品詳情 8s timeout 解鎖，不強制全頁 reset。
- 新 product-list-return-state unit（owner compatibility、staff role 隔離、舊 staff 不讀取、破損記錄、共用 clamp），更新靜態契約及 manifest。未本地執行完整測試；精確新 HEAD 雙 CI／Preview 待驗。05c-2b 下一批真實 React fixture：owner/staff、deferred、slow/empty/error、短清單、fromMarket、照片讀取失敗、逾時、shortcut，320/390/844 × Chromium/WebKit；背景 refresh scroll、遠端照片提示改變高度的實機行為仍待驗。其他 UI 域未全面 review，無正式資料操作、無套件或主題更動。

### MUX-05c-2b｜真實 React 商品清單返回 fixture（Rev.048）

- 精確 79bb56c325b7ee3afa0ff9d67fea30e37d03c2fa：[常規 47994467806](https://github.com/KL-4ndroid/markit/actions/runs/47994467806) PASS、[browser 47994467886](https://github.com/KL-4ndroid/markit/actions/runs/47994467886) PASS、Vercel status success，PR #34 draft mergeable，main c5a4f36 未變。05c-2a unit/static 與原有 browser 回歸已通過；新商品清單操作仍需驗證。
- 新 scripts/mux-mobile-product-list-return-browser.mjs：真實 app/products/page.tsx、ProductCard、Tabs、session port、商品分類／搜尋及照片 metadata merge、production CSS。合成商品、隔離 auth/role、query、photo client、Next router、add form、toast 與 detail destination（使用 production route helper，不宣稱真實詳情頁 E2E）；拒絕外部 request。
- 6 profiles Chromium/WebKit 各 320/390/844。驗證 deferred search／分類／inactive owner、長清單返回、loading/error 不覆蓋暫存、遠端照片未回應時可恢復／失敗及重試、8s busy timeout、短／真正空清單 clamp 且不 replay 舊位置、背景角色 refresh 保留搜尋與分類設定、actor/owner/staff role 隔離、舊 staff v2 不採用、manager/viewer 編輯能力、owner/staff add shortcut、fromMarket/marketReturnTo allowlist 與實際清單返回連結、無水平 overflow／browser error。六組收集失敗且末尾全數 gate；workflow PR/main path 與執行 step 已加入。
- 無產品 UI／資料庫／權限／套件變更。背景 refresh 捲動位置與照片狀態提示變高度時精確 scroll 尚未驗，真實 auth/DB/路由及實機待補。未本地執行新 fixture；以精確 HEAD 雙 CI／Preview 與 6/6 matrix 為準，通過再開始 05d。保留 Jakub layout/accessibility/typography 局部審查範圍，其他域不宣稱驗收。

### MUX-05c-2b｜空清單實測判準修正（Rev.049）

- 精確 65649468be1d4fd521f9b2ffe38dbdafefbe0775：[常規 47997191993](https://github.com/KL-4ndroid/markit/actions/runs/47997191993) PASS、[browser 47997191918](https://github.com/KL-4ndroid/markit/actions/runs/47997191918) FAIL（job 147243328477、step 24）。05c-2b Chromium/WebKit 320/390 各 PASS，共 4/6；雙引擎 844 均在空清單重新展開的 scrollY<300 斷言失敗，日誌實際 scrollY=375、原保存 2078。前一個空清單 clamp 斷言已通過；不能從日誌推定空清單展開前精確位置。Vercel commit status failure，target 指向 build-rate-limit，暫緩，不主動重新部署。main c5a4f36 不變、PR #34 draft mergeable。
- 移除不具跨尺寸依據的固定 300px 判準，保持原 clamp 斷言；額外量測空清單 scrollY/scrollHeight/clientHeight，要求原保存位置與量測值不同，展開後與實測 clamp 位置誤差 <=3 CSS px，且不可回到舊長清單位置；輸出每組實際數值。沒有放寬至任意閾值、減少 profiles 或修改產品程式；新 HEAD 仍須完整 6/6 及雙 CI。
- 05d 唯讀初審：app/loading.tsx 舊首頁骨架與 app/page.tsx 現行首頁結構不同；首頁 now 只用 60s interval，既有 lifecycle port 可用；初次載入/錯誤 whole-page fallback、same actor 背景 scroll、GlobalOverlayHost priority / focus 需實際驗證；SyncProvider/RoleGuard 安全 gate 不改。SyncProgressManager 是否實際掛載待確認，不因檔案存在推定 runtime 問題。規劃 05d-1 首頁 loading、05d-2 foreground clock、05d-3 list refresh、05d-4 sync/overlay、05d-5 matrix。05c-2b PASS 後才開始實作。
- 新使用者決策記錄於第 2 節；後續交接以 GitHub 雙 CI 為逐批開發門檻、Preview 可待補、正式發布另驗。未本地執行新 fixture，正式資料／實機未驗。

### MUX-05d-1a｜首頁共用 frame 與載入呈現（Rev.050）

- 精確 fec6ad25a58f8aaa6958c618e44325004c3e53f3：[常規 47998466576](https://github.com/KL-4ndroid/markit/actions/runs/47998466576) PASS、[browser 47998466541](https://github.com/KL-4ndroid/markit/actions/runs/47998466541) PASS（job 147247523392）；05c-1b 6/6、05c-2b 6/6。空清單實測 Chromium 320/390/844=197/96/375、WebKit 相同，展開後每組原位不變；844 原長清單2078→375；證實 Rev.048 固定300px 斷言不合理。PR #34 draft mergeable，main c5a4f36 未改。依 Rev.049 不主動 deploy 或檢查 Preview 當作阻塞。
- 依 AGENTS／guardrails／Jakub layout/accessibility/typography 局部審查：舊 app/loading.tsx 使用本月概覽、max-w-lg／px-6／舊 header；app/page.tsx query/restore/error 另一套 whole-page 文字。實際首頁已是今日營運，存在結構不一致（本輪來源證據，尚無實機量測）。抽出 HomePageFrame 共用真實首頁原有 safe-area header、max-w-3xl、padding 與 tokens；保留原首頁內容、role/query/first-sync gating、retry sync callback、HomeAppearanceAccent 與兩個可選主題。HomeLoadingState 由 route fallback 和 data fallback 共用，無帳號資料、假按鈕／假進度、額外動畫；保留 role=status、可用重試按鈕及已知 staff 高度提示。其他頁面、原有同步/權限／DB 未改。
- 更新 today-home-ui 靜態契約，未本地執行完整 CI 或 browser。05d-1b 用隔離真實首頁與 fallback、正式 CSS 驗證兩引擎三尺寸、各外觀、owner/staff、query loading/error/first sync/true empty／已有資料、retry、header/content 位置與 overflow。內容高度依真實資料變動，不宣稱零 layout shift；route loading 未知 staff 高度、背景 refresh scroll、跨日與真實同步／原生實機另待驗。其他 UI 域未全面 review。無新增依賴、平台 API 或業務寫入。下一步先精確 HEAD 雙 CI，補 1b 後接 05d-2。

### MUX-05d-1a｜靜態契約修正與集中驗收政策（Rev.051）

- 精確 98a5feb8730383111471e5d95fac34dea7ce2ed6：[常規 48000880652](https://github.com/KL-4ndroid/markit/actions/runs/48000880652) FAIL，job 147255402701 step 6 complete test manifest，tests/atelier-visual-pilot.test.ts:42 仍期待 app/page.tsx 直接包含 bg-atelier-canvas，實際移至共用 HomePageFrame；ESLint 先通過。browser 48000880633 查詢時 in_progress，不冒稱 PASS。修正測試檢查首頁引用共用 frame，並對 frame 驗證原有三個樣式（canvas/shadow/warm-header），未刪除要求或改產品。新 HEAD 仍須精確雙 CI，才進 05d-1b。
- 使用者授權先完成大部分任務再打包 Work 與實機驗收；第 6.2 節記錄集中 MUX-09、每批自動化不變、真實設備區分及安全例外、回傳格式。計畫在 MUX-08 大部分開發完成時產生單一驗收包，現階段只記錄規則及累積未驗項，不虛構完整清單／執行結果。PR #34 draft mergeable、main c5a4f36 未改，未主動部署。

### MUX-05d-1b｜真實首頁載入 fixture（Rev.052）

- 精確 98a5feb browser 48000880633 PASS，常規 48000880652 FAIL 已於 e83d2e3 修正；e83d2e3 常規 48001805738 / browser 48001805609 查詢時 in_progress，未冒稱 PASS。為減少無效等待，在同一 draft PR 加入同切片獨立 fixture，非跳過 gate 或進入後續產品改動；精確新 HEAD 須完整雙 CI，若前置失敗同樣修正。
- 新 scripts/mux-mobile-home-loading-browser.mjs 使用真實 HomePage、HomeLoading、共用 frame、theme accent、today/planning view models、card、staff badge 與正式 CSS；隔離 auth/role/query/sync/brand/photo/router，startMarket stub 明確拒絕寫入。雙引擎 320/390/844 各三個外觀（default/coastal/forest），6 profiles 共 18 theme cases；驗證 route/data 同 frame、first sync 空 query 不顯示真空、error/retry 鍵盤及 44px、offline 初次未載入、ready empty、已有 local data 離線仍可導航、staff badge 空間及 owner planning 不可見；header/section 幾何、水平 overflow、瀏覽器錯誤；輸出各組測量。無新增產品改動、套件或主題，未本地執行。
- 幾何斷言為合成 fixture 內指定狀態，不等於正式 CLS、所有長文字、真實鍵盤、跨日或背景恢復。05d-2 前須核對本 HEAD 常規／browser 完整通過及專項 6/6；人工／實機集中 MUX-09，無主動 Vercel。PR #34 draft，main c5a4f36 未改。

### MUX-05d-1b｜員工載入頁首幾何修正（Rev.053）

- 精確 62e39d7dc37203ca1ec021a773a128311528499a：[常規 48002140801](https://github.com/KL-4ndroid/markit/actions/runs/48002140801) PASS、[browser 48002140864](https://github.com/KL-4ndroid/markit/actions/runs/48002140864) FAIL（job 147259576820、step 25）。前版 e83d2e3 常規 cancelled、browser PASS；本版完整常規 PASS 證明舊 atelier static 契約修正有效。六 profiles 在 default 主題均到達 staff loading/ready header 斷言才失敗：loading 132.75px，Chromium ready 135.75px、WebKit ready 135px；差 3 / 2.25px。此前 default owner／route／data／error／offline 流程通過，但後兩外觀未執行，不冒稱 18 cases 全驗。
- 原因：HomeLoadingState 以固定 h-6 block 替代真實 inline-flex StaffBadge（字級、border、inline line box），不同引擎自然排版有差。StaffBadge 新增預設 false 的 placeholder 呈現；保留同一 inline-flex、文字、圖示、padding、border geometry，用透明文字與邊框、白色淡底及 aria-hidden 呈現骨架；正常 badge 既有 class／內容不變。HomeLoadingState 以真實 StaffBadge placeholder 替代固定尺寸。無角色、同步、資料或業務邏輯變更。
- 保留原 1 CSS px frame 判準與六組 × 三外觀矩陣，增加 placeholder 透明／aria-hidden、真實 badge 恢復與高度比對、各 theme 完成 log；同步更新 static contract。未在本地執行新 fixture，新 HEAD 雙 CI／6/6 必須通過才結案 05d-1。未主動部署，main 不變，PR #34 draft mergeable；05d-2 尚未實作，人工／原生裝置集中 MUX-09。

### MUX-05d-2｜首頁前景時間更新（Rev.054）

- 精確 c159c07be3487ef07d226b03583eba85a27b82df：[常規 48003685060](https://github.com/KL-4ndroid/markit/actions/runs/48003685060) 查詢時 in_progress，job 147264646541 已過完整 manifest、後續 admin contracts，production build 執行中；Windows／Hex PASS。[browser 48003685063](https://github.com/KL-4ndroid/markit/actions/runs/48003685063) 查詢時 in_progress，job 147264645917 至既有 sales photo flow，05d-1b 尚無終態。PR #34 draft mergeable、main c5a4f36 未變。為減少等待，同 draft 加入獨立 clock slice，最新 HEAD 必須完整驗收 05d-1/2，不以舊結果替代或跳過失敗修正。
- app/page.tsx 既有 60s timer 在 background 可能被 OS 暫停，返回前景仍顯示舊日期/問候/場次直到下次 tick。使用既有 getLifecyclePort，掛載與 active event 即刻讀取當前時間，interval 只在 active 更新；unmount 同時 unsubscribe 與 clearInterval。所有日期、場次與能力仍由既有 today/planning view models 和 role gates 計算；未新增 sync 呼叫、導航、交易、資料庫、網路或平台 adapter，不更改 time zone 定義或營業規則。
- 擴充 platform-lifecycle-boundary 靜態契約及現有 05d-1b 六組 browser fixture。Asia/Taipei 固定合成時鐘 2026-12-08 08:00→12-09 18:00，真實 web lifecycle adapter 接收隔離 visibilitychange；掛載頁跨日由舊問候／今日市集即時變為新日期／空今日，不等待 minute tick、不重新導覽或觸發 sync，檢查 remount 最新日期、無寫入與 overflow。合成時鐘／visibilityState 不是 OS 背景休眠、原生 PWA 或 bfcache 實測；完整真實設備集中 MUX-09。未本地執行 browser；05d-3 前驗精確 HEAD 雙 CI、05d-1b 6/6 × 3 themes 及 05d-2 6/6 clock logs；若失敗先修。不主動部署。

### MUX-05d-3a｜同 scope 清單 refresh scroll（Rev.055）

- 精確 c159c07 常規 48003685060／browser 48003685063 PASS；精確 6021288ba38a936222df02fcd2f993cd07d7fb57：[常規 48004439329](https://github.com/KL-4ndroid/markit/actions/runs/48004439329) PASS、[browser 48004439316](https://github.com/KL-4ndroid/markit/actions/runs/48004439316) PASS（job 147267151512）。日誌 05d-1b matrix 6/6、18 theme PASS，05d-2 foreground clock 6/6（12月8日 星期二→12月9日 星期三）。首頁自動化 05d-1/2 結案；原生設備待 MUX-09。PR #34 draft mergeable、main c5a4f36 不變。
- 來源審查：市場／商品 keyed scoped pages 在 role refresh／DB query loading/error 隱藏清單，原 pending scroll 只涵蓋 route return／market timeout，沒有 ordinary refresh 的最後可用位置。共用 web presentation hook useListRefreshScroll 在 ready 時記錄實際 document scroll，layout effect 在 ready→unready 時將最後位置交給既有 pending ref（不可覆寫既有 pending、opening 路由流程）；非 ready 不讀 skeleton，restore 仍使用既有雙 RAF／query gate／clamp，回傳已 clamp 的位置給 hook，清除 pending。actor/owner/staff role 仍由原 keyed scope 隔離，不儲存跨帳號資料、不保留舊 rows、不新增 storage 或修改同步／權限／DB。原有搜尋、分類、取消、返回、short/empty clamp 與 timeout 均保留。
- 擴充既有市集及商品實際 React fixture 各 6 profiles：先捲至中後段、等待 scroll commit、same actor background_refreshing→ready/query loading→error→ready，檢查隱藏清單、不覆寫 scoped session、返回原位置誤差 <=3px、搜尋及篩選維持；保留原 actor／role 隔離及短清單驗收。新增 hook 靜態契約／workflow path filters。未本地執行新 fixture，不宣稱 exact scroll 已通過。尚待 3b refresh 變短／真正空、使用者操作取消 pending、照片 metadata 提示高度與 scroll、原生 lifecycle/鍵盤等；本輪不改業務或主題。精確新 HEAD 雙 CI／兩個 6/6 專項通過後推進。無主動 Vercel 部署。

### MUX-05d-3b-1｜縮短／空清單與新操作優先（Rev.056）

- 精確 e8227e82dcd8ee2f61fd06a17c42e4b5365565f8：[常規 48017778820](https://github.com/KL-4ndroid/markit/actions/runs/48017778820) PASS、[browser 48017778769](https://github.com/KL-4ndroid/markit/actions/runs/48017778769) PASS（job 147310985276），兩清單 6/6 各、12/12 refresh 原位置誤差 0px。市集 Chromium 3443/3305/3364、WebKit 3446/3300/3359；商品 Chromium 3800/3524/2078、WebKit 3808/3524/2078，全部 restored=refreshY。PR #34 draft mergeable、main c5a4f36 不變。
- 共用 useListRefreshScroll 新增 ready-only pointerdown／touchstart／wheel／scroll-key 取消未完成 pending，保留 opening gate、非 ready 不接受操作、不把 browser clamping scroll event 當使用者意圖；清除 pending 時記錄實際位置，layout effect 對稱清理 listener。既有 search/tab/checkbox explicit cancellation、雙 RAF／clamp、session scope 與角色/DB gating 不改。無持久化、套件、資料／權限／同步變更。
- 擴充兩真實 React fixture 各六 profiles：same-scope refresh 資料縮短（市集）／真空（商品），以實際 scroll range 斷言 clamp，重新增加資料不重放舊 offset；另在 ready list commit 後、雙 RAF 前以 MutationObserver 派發合成 pointerdown 並 scrollTo(0)，核對取消 pending 且搜尋／篩選仍在。保留所有舊矩陣。此為隔離合成事件而非原生觸控／鍵盤；未本地執行，精確新 HEAD 雙 CI 與 12 profiles 待驗。3b-2 照片 metadata 提示插入／移除幾何獨立量測（尚未改 UI），另保留真實裝置及登入後 E2E 集中 MUX-09。未主動部署。

### MUX-05d-3b-1｜清單展開錨定修正（Rev.057）

- 精確 590232949ab69ce770363bcbd84f16b721cc2df1：[常規 48021520259](https://github.com/KL-4ndroid/markit/actions/runs/48021520259) PASS、[browser 48021520291](https://github.com/KL-4ndroid/markit/actions/runs/48021520291) FAIL，job 147323509343 step 23 市集 fixture。六組普通 refresh 仍 exact PASS；WebKit 3/3 short/gesture PASS（3446→263、3300→96、3359→417，gestureY=0）；Chromium 3 組短清單 clamp 已過，但展開後 scrollY 回到 3443/3305/3364，原 short offset 未保留。商品與後續首頁 step 未執行，不代填結果。
- 原始碼 pending 清除與 ready gate 仍在，未證實究竟為 browser scroll anchoring 或其他 scroll writer。兩 ready list wrapper 局部 [overflow-anchor:none] 作針對性修正（不改全域 html/body、其他 route 或權限），保留既有 <=3px clamp/expand/gesture 判準；兩 fixture 新增 window.scrollTo explicit call instrumentation，展開須無 explicit call 且位置穩定；輸出 long/short/expanded/anchor，若仍失敗依實際數據定位，不放寬門檻。此可能影響其他 live list layout shifts，需專項檢查。
- 3b-2 初步量測：商品 fixture 在 pending photo metadata 解除前、unavailable banner 出現後量測 scrollY、document scrollHeight、目標卡片／搜尋框 rect，retry 後亦記錄（click 可能使 banner 捲入視野，非獨立移除證據）。未修改提示 UI、不預判結果；待 log 再設計局部修正與移除測試。無 DB/權限/業務/sync 改動、未本地執行，精確新 HEAD 待雙 CI。PR #34 draft，main 不變，不主動部署／人工集中 MUX-09。

### MUX-05d-3b-1｜縮短後一次性位置保護（Rev.058）

- 精確 72cb415d566f954e8f630a6f1bf575f305f12bd2：[常規 48032008268](https://github.com/KL-4ndroid/markit/actions/runs/48032008268) PASS、[browser 48032008276](https://github.com/KL-4ndroid/markit/actions/runs/48032008276) FAIL（job 147359123978 step 23）。普通 refresh 6/6 PASS，WebKit short/gesture 3/3 PASS；Chromium 320 long3443→short256→expanded3443，390 3305→96→3305，844 3364→418→3364，三組 expanded.calls=[]、anchor=none。證實此 instrumentation 未觀察到 window.scrollTo 重放；局部 overflow-anchor:none 無效，不將錨定根因視為已證實。商品／照片量測及後續 browser step 未執行。
- 撤回兩清單 [overflow-anchor:none]，保留正常 browser anchoring。共用 hook 只在實際 restore 的 requested-position >3 時記錄 clamp offset、結果數、view key；下一次同 view 結果增加且仍 ready、無 opening/pending，雙 RAF 後如偏差 >1px 則一次性以最新 document range clamp 修正，無偏差不呼叫 scrollTo。手勢/scroll keys、view 變更、下一次非 ready、結果再縮短即清除；不設永久鎖、不可跨 keyed actor/owner/role，不改 query／權限／資料。明確測試 <=3px 仍不變，展開只允許最多一次針對 clamped offset 的 correction，禁止重放 long offset。保留原 12 profiles 與照片量測；尚待增加 guard 後使用者手勢／連續 refresh 等針對性驗證，若失敗依新 logs 修正。未本地執行。精確新 HEAD 雙 CI 及專項待驗，不主動部署，PR #34 draft，main 不變。
- 3b-2 照片 metadata 插入／重試量測仍保留，尚未取得數據，未修改提示 UI。真實裝置集中 MUX-09。

### MUX-05d-3b-1｜修正測試操作邊界與獨立診斷（Rev.059）

- 精確 e051c99d49e056071a57ea0bb6c7745ddf3030ec：[常規 48034961396](https://github.com/KL-4ndroid/markit/actions/runs/48034961396) PASS、[browser 48034961255](https://github.com/KL-4ndroid/markit/actions/runs/48034961255) FAIL，job 147369281229 step 23。Chromium 3/3 完整通過，展開 long3443→256→256、3305→96→96、3364→418→418，各一次 correction，gestureY=0。WebKit 3 組於較早 05d-3a same-actor ready restore line156 timeout，最終 scroll263/96/417（正好前一個短清單的 clamped offset），尚未到達新增 3b-1 專項。前一個 route-return 短清單展開後 fixture 立即 scrollIntoView、沒有手勢或等待 one-shot 雙 RAF；因此可能與尚在執行的 correction 競爭，非已證明產品回歸根因。
- 兩 fixture 在前置 short/empty return、expansion 之間補足 layout frame settling，scrollToCard 明確合成 pointerdown 代表新使用者手勢，等實際 scroll commit 再取位置。保留原 <=3px、短清單展開不得重放、一次 correction 上限、gesture cancellation、帳號/權限等所有判準；無產品程式變更。workflow market_return/product_return step id 及後續條件，讓市集 failure 時商品、首頁仍執行，商品 failure 時首頁仍執行；失敗 step 保持 failure、未設 continue-on-error，不跳過 setup/earlier gates，取消時不繼續；同時保留 tracked diff 檢查。照片 insert/ retry observation 仍待實際 log。若再 FAIL 應依新證據檢查產品本身，不反覆放寬 fixture。
- 精確新 HEAD 待常規與 browser 終態，無本地真實 browser 執行；PR #34 draft mergeable、main c5a4f36 不變；不主動部署、不要求人工。

### MUX-05d-4a｜離線／同步／全域彈窗前置唯讀稽核（Rev.059）

- [PR #34 前置紀錄](https://github.com/KL-4ndroid/markit/pull/34#issuecomment-7513346302) 已完成，屬源碼風險而非已重現 defect。AuthGuard 實際掛載 OfflineBanner（logged-in 非唯讀／未登入本機資料離線唯讀）及 RoleStatusBanner（已登入），前者 sticky in-flow、後者 fixed top z40、400ms delay、9s event 消退。需測重疊、safe-area、內容位置、短橫向、重試 target；不隱藏警告、不改 auth／role gate。SyncProgressManager 尚未確認實際 runtime import graph，不預設掛載。
- RoleGuard blocking fallback／aria-busy／inert、SyncProvider enabled 與 safeInfoLevel 必須保留。4b 真實 React isolated priority matrix staffInvitation > initialSync > pwaUpdate > pwaInstall、suppression/resume、focus、initial sync offline/error/slow/success/session key；4c SW updatefound/statechange/controllerchange listener／interval cleanup 與 install timer cleanup；4d PWA update/iOS 安裝 modal 共用 AppDialog focus/viewport、Android/Desktop 非模態不強制轉 modal；4e 安全差異與整合。真實 SW reload／雲端寫入不可在 fixture 執行；先結束 3b，未開始上述產品實作，人工集中 MUX-09。

### MUX-05d-4a｜離線與權限提示 baseline fixture（Rev.060）

- 精確 25da1df6076ff0836f0bd82f38a4592716770e69：[常規 48044994115](https://github.com/KL-4ndroid/markit/actions/runs/48044994115)／[browser 48044994301](https://github.com/KL-4ndroid/markit/actions/runs/48044994301) 查詢時 in_progress，browser job 147403755039 至 private photo album，未取得 3b 結果。PR #34 draft mergeable、main c5a4f36 不變。先加入獨立 4a baseline 測試，不提前結案 3b，不改產品 UI 或安全 gate，精確新 HEAD 必須完整雙 CI，原 run 若終態亦記錄。
- 依 AGENTS、跨平台 guardrails、Jakub better-layout/accessibility/typography：新 scripts/mux-mobile-status-banners-browser.mjs 使用真實 OfflineBanner、RoleStatusBanner、RoleGuard、installNetworkPort 與正式 CSS；隔離 role/network/auth，按 AuthGuard sibling order（display:contents wrapper）呈現，不是完整 authenticated AuthGuard E2E。Chromium/WebKit 320/390/844、16/32px root font（合成 200% 字級），觀察 online、offline、role checking、failed、scrolled、recovered 的 banner rect、重疊、內容 top、scroll、overflow、retry target/可達性；檢查實際 inert、retry 鍵盤呼叫、唯讀文案、network subscription cleanup、無 protected write。測試 geometry 僅輸出基準，不將觀察值冒稱無位移或符合安全區／WCAG，待證據修正後增加嚴格判準。真實 native keyboard、安全區、完整 auth/sync 與網路切換集中 MUX-09。
- 新增 workflow filters 及後續 fixture 條件（即使 home fixture failure 仍量測，不隱藏任一失敗）；無新增依賴、真實資料或 SW 行為，未本地執行。不主動部署，保留 3b-1/2 舊判準，待精確 CI 終態先處理 3b。

### MUX-05d-3b-2｜商品照片提示位置穩定（Rev.061）

- 精確 25da1df6076ff0836f0bd82f38a4592716770e69：[常規 48044994115](https://github.com/KL-4ndroid/markit/actions/runs/48044994115) PASS、[browser 48044994301](https://github.com/KL-4ndroid/markit/actions/runs/48044994301) PASS（job 147403755039）。市集／商品各 6/6，12/12 ordinary refresh exact、12/12 clamp/expand/gesture PASS、home 6/6 ×3 themes、clock 6/6。Chromium expansion 各一次 correction、WebKit 無需 correction。3b-1 自動化結案，實機仍集中 MUX-09。精確 280f197 的 [常規 48045824849](https://github.com/KL-4ndroid/markit/actions/runs/48045824849)／[browser 48045825080](https://github.com/KL-4ndroid/markit/actions/runs/48045825080) 初查 in_progress，4a baseline 待量測，PR #34 draft mergeable、main 不變。
- 25da1df photo insert 六組實測：Chromium 320/390/844 scrollY 分別增加 120/100/72px、卡片 viewport top 不變；WebKit scrollY 不變、卡片 top 407→527／683→783／229→301，位移 120/100/72px。search sticky top 16px、卡片高178px皆不變；retry click 會捲入提示，原 log 不可當獨立 removal 證據。
- 商品頁局部 PhotoNoticeFrame（Web presentation class、同一 in-flow flow-root boundary）於 notice key 變動前 getSnapshotBeforeUpdate 讀實際 viewport bottom；僅舊提示邊界位於視窗上方、同 scoped view/list、ready、無 pending restore/opening/form 才允許補償。componentDidUpdate 量測新 bottom 與 snapshot 的 residual delta，>1px 時一次 clamp scroll；瀏覽器已自行錨定則不重複補償。在頁首正常展示提示，沒有永久留白、全域 scroll lock、額外 storage、事件或資料變更。原提示文案與 retry handler 保留。若同時資料/filter 改變則不以舊 snapshot 強制移動。
- 六 profiles fixture 將原 observation 升級為卡片／搜尋 top <=3px、card height <=1px；使用同一真實 retry button 的合成 activation 排除 Playwright auto-scroll，隔離 async pending removal 及 ready completion，核對 request 增加及原位置，不冒稱真實 click/原生操作。保留所有清單、角色、資料安全回歸。未本地執行、精確新 HEAD 雙 CI 待驗；4a baseline 待 logs 後再修改，未主動 Vercel 部署。

### MUX-05d-4a｜合併前權限操作鎖定修正（Rev.062）

- 精確 8985db16c72bec590014d487beea2681efe5ec26：[常規 48046573369](https://github.com/KL-4ndroid/markit/actions/runs/48046573369) PASS、[browser 48046573820](https://github.com/KL-4ndroid/markit/actions/runs/48046573820) FAIL（job 147409169700，唯一 failed step status banners）。市集／商品各 6/6、首頁 6/6、photo insert/remove/retry 6/6，card/search viewport top 位移 0px，WebKit 原 120/100/72px 已消除，3b-2 自動化結案。280f197 常規 cancelled、browser 48045825080 同樣 4a failure。PR #34 draft mergeable，28 commits、41 changed files，base/main c5a4f36 不變。
- 4a 六 profiles 在 line110 background_refreshing 檢查 native inert attribute 皆 false，尚未完成 banner geometry baseline。源碼 RoleGuard 原 inert={boolean}，package React/ReactDOM ^18；AppBottomNavigationBar 已有 React18 字串 inert 兼容且此前 14/14 驗證。不等同證實資料越權或 DB 寫入，既有 fail-closed permission/sync gates 仍保留，但需修復 native 操作層鎖定。採相同空字串 attribute 兼容、fresh undefined 移除，保留 blocking fallback／aria-busy、role/sync/DB 其他行為不變。新增 fixture 驗證 attr+property+aria busy、native focus 不可進入、Enter 不觸發 protected action、重試可用、fresh 復原焦點/鍵盤操作；後續 geometry 仍 observation，非已通過 no-overlap。未本地執行，新 HEAD 雙 CI 待驗。
- 使用者 2026-12-08 詢問可否先合併截至目前更新。決策：優先建立可合併 checkpoint，完成現有 4a 安全 gate 後評估 partial integration，不等整個 MUX-05～09；不直接 merge 紅燈 PR、不跳過安全驗收、不以新分支排除已知權限問題。合併前核對精確 HEAD/雙 CI/main，依使用者授權與既定發布 gate；剩餘 banner geometry 改善、4b-e、05d-5／05e、MUX06～09 未完成，不冒稱結案，人工項保留。未主動觸發 Vercel；GitHub 自動整合可能產生部署，正式部署另核對。

### Rev.064｜MUX-05＋06 加速整合批次 A

- [PR #34 合併紀錄](https://github.com/KL-4ndroid/markit/pull/34#issuecomment-7518686698)：2026-12-08 21:36 台灣時間，精確 Rev.063 head 8bcf18818f220c30fe9c52c9c0a1e545f4af1f90 常規 48065516186／browser 48065516240 PASS、job 147474406842，4a native inert/aria-busy/focus/retry/recovery 6/6 ×2 字級 PASS。main 82e83a4cc62b03423ab1dad7913535f6f2623884 tree 56eadd2e9a5a993d3bda5d998af4601846821c0c 與驗收 HEAD 完全一致；main push 常規 48071971720 PASS、browser 48071971722 查詢時執行中。Vercel 自動整合先前 pending、未主動部署，不將合併等同 production ready。
- 使用者要求最快完成 MUX-05／06。採新 draft branch codex/mux-05-06-fast-track，獨立低風險工作並批提交及 CI，一輪收集全部 fixture 結果，下一批針對失敗修正及剩餘面，不逐微項反覆推送。保留 exact HEAD 雙 CI、安全 gate、實機集中 MUX-09、main merge 需授權，無主動 Vercel。非宣稱兩階段已完成。
- 05d-4a baseline 正常字級重疊 54–74px，32px root 字級重疊最高 360px，retry 36px。共用 StatusBannerStack 依權限警示優先排列（兩者可讀），50dvh 局部垂直捲動、空時隱藏、safe top 一次，移除各自 sticky/fixed、重試 44px floor，原文案、RoleGuard、network port 不改。fixture 改用同 stack、嚴格 no-overlap/文件 overflow/height/retry keyboard target；頂部自然 in-flow 高度變動仍允許，深處位移與 native safe area 待覆核。4c PWA Web listener/interval 對稱清理、disposed promise guard、install timer cleanup；未改 reload/更新決策或原生安裝，靜態契約待驗，實際 SW 生命週期 fixture 與 overlay priority/initial sync/modal focus 尚待。
- 06a 首批：正式 AnalyticsKpiRow、RecentMarketRevenuePreview 長數字／名稱換行、不 truncate；DailyRevenueChart 金額摘要與圖例換行、local table keyboard scroll、以 native title 取代可能溢出之 hover popover，保留 30 天完整表格、計算、owner/subscription gates。新增 scripts/mux-mobile-analytics-layout-browser.mjs 真實元件、隔離合成金額、30 天，Chromium/WebKit 三尺寸×16/32px root、KPI 全值、表格 30 rows、local scroll/focus、document overflow。未本地執行。06b 尚需現行分析五 tabs、日期篩選、縣市、商品、進階、現金及結算 reader 的完整 scope matrix、長資料與桌面。不可把 legacy AnalyticsDashboard 檔案存在當現行路由證據。
- 批次 B：4b/d/e sync/overlay priority 與 AppDialog mobile fit、PWA fake lifecycle 回歸；06b 實際報表／分析路徑與圖表/表格缺陷集中修正；最後批次 C 雙 CI/三尺寸/桌面、差異與資料安全、merge checkpoint（實機待 MUX-09）；依證據調整，不承諾固定批數。

### Rev.065｜MUX-05＋06 加速整合批次 B

- main 82e83a4 push 48071971720／48071971722 雙 PASS；PR #37 exact 067d62f6a510450a14552204a9e3e40800124914 [常規 48074074143](https://github.com/KL-4ndroid/markit/actions/runs/48074074143)／[browser 48074074661](https://github.com/KL-4ndroid/markit/actions/runs/48074074661) PASS，job 147504276321。4a stack 6/6 ×2 字級 no overlap、bounded/retry/inert/cleanup PASS；06a 6/6 ×2 字級、document overflow 0、30 rows、long KPI 完整，200% 僅局部表格可橫捲。4c cleanup 靜態 PASS，尚非實際 SW。
- 4b/d：PWA update、iOS install 共用 AppDialog fitVisibleViewport，Android/Desktop 保持非模態、有限高度捲動及安裝事件未就緒時禁用安裝；first sync opt-in fit、長狀態訊息換行。更新註冊 ready 已有 waiting worker 時顯示提示，保留 reload/skip-waiting 原策略。scripts/mux-mobile-global-overlays-browser.mjs 使用真實 GlobalOverlayHost、InitialSyncDialog、PWA prompts 和 AppDialog；隔離 invitation、auth/role/sync、fake SW/UA、session port，驗 priority、offline/error/retry/pending/success、session key、dismiss/recover、listener cleanup、viewport。未觸發實際 reload、更新、安裝或雲端同步，slow/identity-switch/native E2E 待補。
- 06b 集中純 presentation 修改：basic/full product ranking、affinity、market trend/health、quadrant、region、settlement reader、cash comparison/panel；長名稱／金額可換行，窄寬 grid/flex、input min-width、保留完整數據、財務公式及 owner/subscription gates、PDF 匯出邏輯。擴增原 analytics fixture 至 320/390/844/1440 雙引擎×2 字級，使用真實 region panel、settlement reader/model、period controls、product cards，合成長金額與日期/展開互動；stub DB/Link，不是 authenticated full route、cash/advanced 尚需專項矩陣，未本地執行。不得冒稱全部完成。新 exact HEAD 雙 CI 待驗。
- 下一批 C：針對實際 CI fail 修正，補剩餘 cash/advanced、overlay role/slow/priority 邊界及整合 desktop/native backlog，集中封存 MUX05/06；不主動部署、保留 draft，實機集中 MUX09。

### Rev.066｜MUX-05＋06 批次 C 集中驗收補齊

- PR #37 exact fe04fe1b75f22dc6d9358e84639178cc95556972：[常規 48079935821](https://github.com/KL-4ndroid/markit/actions/runs/48079935821)／[browser 48079935735](https://github.com/KL-4ndroid/markit/actions/runs/48079935735) 查詢時 in_progress，main 82e83a4 不變、PR draft mergeable。未取得終態。批次 B analytics fixture 原先使用字串替換時誤展開美元符號後接單引號的 replacement 語意，確定有重複 root/bundle 與破損預期值（非產品程式 defect）。本批以已通過 067d62f fixture 完整重建，使用 literal callback replacement，核對唯一 source/root/bundle/expected/metrics，不放寬原有 KPI/30 rows/文件 overflow/keyboard contract。
- 06b/C real report layout fixture 擴充 8 profiles（320/390/844/1440 Chromium/WebKit）×16/32px root 字級；保留 daily 30 rows、KPI 全值、明細 focus。加入 BasicProductRankingCard、TopProductsCard、真實 region panel/model、settlement reader/model、custom dates／gross／cost disclosure、MarketHealthScoreCard、MarketTrendCard、QuadrantGrid、ProductAffinityCard，及 MarketCashPanel/CashSalesComparison。合成 owner/read-only read-model、local useLiveQuery stub、fake repository/cloud reads、network port；禁止 fake stage/save/discard、assert writes=0，驗長數字與現金差額零，沒有真實 DB/雲端寫入、權限放寬或財務公式修改。區域／現金使用有效金額 123456789，收入 KPI/結算長金額 1234567890。進階子元件驗收不等同整條 authenticated AdvancedAnalyticsSection／subscription route 測試；正式角色／完整路由與 PDF/原生驗收留 MUX-09 或既有專項。
- 05d-4b/C fixture 擴充 modal background native focus、合成 clock 31s slow sync、pending 不完成、actor switch role-not-ready 不開啟、ready 復原及不得誤寫另一 actor session completion。fake sync status 在切 actor 明確 reset，不冒稱真實 sync identity 安全。保留既有 priority/initial offline/error/retry/success/PWA dismiss/cleanup；不執行真實 reload 或安裝，不改產品 runtime。
- 本批 C 仍是收尾候選，未本地執行；精確新 HEAD 雙 CI 必須 PASS，另檢查 main base、PR 差異、5/05e 和 06 範圍、所有待人工項，不以 Rev.064 PASS 代替。不主動 Vercel，不直接 merge 未驗版本；舊 CI 若取消要記錄，後續集中處理實際失敗，保留使用者人工集中 MUX09。

### Rev.067｜批次 C 彈窗量測校正與合併前差異稽核

- Rev.066 exact 8ca814d39175bec862e52ec64849ed63c98123f9 [常規 48081057110](https://github.com/KL-4ndroid/markit/actions/runs/48081057110) PASS；[browser 48081057486](https://github.com/KL-4ndroid/markit/actions/runs/48081057486) 查詢時 in_progress（job 147528917217），未取得新版矩陣終態。PR #37 draft mergeable、main 82e83a4 不變。
- Rev.065 browser [48079935735](https://github.com/KL-4ndroid/markit/actions/runs/48079935735) FAIL（job 147524915236）；既有 product/home/status banner steps PASS；analytics fixture SyntaxError Unexpected token ':'（Rev.066 已重建，尚待驗）；global overlay fixture 0/6 在首個離線 dialog locator visible timeout，六組均已解析到實際 role=dialog、data-open、aria-modal，但 Headless UI semantic root hidden。與 MUX-03a 既有 root fixed-child observation 相同，不是已證明面板不可見。常規 48079935821 cancelled。
- 本批只修 fixture：等待具名 semantic root attached，實際 .mobile-dialog-fit-panel visible 且正尺寸、四邊都位於 viewport ±1px，保留 document 單一 role=dialog、aria-modal、native focus、priority/slow sync/actor gate、session key、cleanup；關閉驗 DOM 無 role=dialog，不以零高度 root hidden 冒稱關閉。輸出每階段 panel geometry 及 failure root/panel diagnostic。未修改產品、不降低安全或幾何標準。因舊 run 已提供確定的 fixture blocker，提前修正以減少無效 CI；Rev.066 未完成驗收仍保留紀錄。
- 合併前 GitHub diff 初審：PR #37 28 files，無 migration、package/lock、lib business model、app route、supabase backend 修改；AuthGuard 只包 status stack，InitialSyncDialog 只 opt-in viewport；PWA 有 listener/timer lifecycle、waiting-worker 偵測與 modal presentation/disabled 等實際變更，仍需精確 browser fixture 且真實 SW update/install 待 MUX09。不是完整 runtime/security PASS。回退基準 main 82e83a4，須保留 05d-5/05e 及 06 的登入後實機、原生 PWA、財務顯示/帳號範圍、報表/PDF 未驗項，無主動部署，未合併。
- 精確新 HEAD 雙 CI 尚待驗；下一輪先讀所有失敗 log 再集中修正，不擴功能。

### Rev.068｜批次 C 瀏覽器 CI 環境阻塞修復

- 精確 d7ec5a376718832e0ecb897129e7d5b000f63424 [常規 48082459260](https://github.com/KL-4ndroid/markit/actions/runs/48082459260) PASS；[browser 48082459521](https://github.com/KL-4ndroid/markit/actions/runs/48082459521) CANCELLED（job 147533885905）。上一版 8ca814d [常規 48081057110](https://github.com/KL-4ndroid/markit/actions/runs/48081057110) PASS；[browser 48081057486](https://github.com/KL-4ndroid/markit/actions/runs/48081057486) CANCELLED（job 147528917217）。兩者均停於 install --with-deps 階段，EC2 Ubuntu us-west-2/us-east-1 mirror 多個套件下載耗時數十秒、Ign 重試，20 分鐘 job 時限附近終止；fixture steps 全 skipped，屬環境阻塞而非任何新版產品 PASS/FAIL。PR #37 draft mergeable，main 82e83a4 不變。
- 依 Playwright 官方 CI/Docker 指引，採同版本官方 mcr.microsoft.com/playwright:v1.56.1-noble container，保留 Ubuntu 24.04、Node 24、npm ci、隔離 npm playwright@1.56.1，不更動 product lock 或測試資料。不再執行每輪 apt/install --with-deps，使用 image 內建 /ms-playwright；40 分鐘 job timeout 防止完整 22 個 fixture 的環境時間擠壓。新增 smoke gate 實際 launch Chromium/WebKit、驗 package exact version、測試 title、輸出 browser version；任一啟動失敗仍 fail。原 fixture commands、判準、tracked diff、read-only permissions 全保留，未略過測試。image tag 已公開使用，尚未核對本 repo container 實際 pull/launch，不能宣稱環境已通過。
- 本輪僅 workflow/文件，無產品 runtime 修改；新 exact HEAD 雙 CI 待驗，優先讀 analytics/overlay 真正測試結果。不主動 Vercel、不 merge，人工集中 MUX09。

### Rev.069｜批次 C 分析 fixture 與容器工作區檢查

- PR #37 精確 HEAD `c2bf515dd5e267a0c487551c661b5aef49ae7375`：[常規 CI 48090424203](https://github.com/KL-4ndroid/markit/actions/runs/48090424203) PASS（3 個 job）。[瀏覽器 CI 48090424190](https://github.com/KL-4ndroid/markit/actions/runs/48090424190) 以官方 Playwright 1.56.1 Noble image 執行（Ubuntu 24.04.3 LTS），Chromium 141.0.7390.37 與 WebKit 26.0 啟動 smoke 均 PASS。22 項 fixture 全部執行，21 PASS，分析 fixture FAIL（雙引擎共 8 個 viewport 在 KPI 掛載前逾時、DOM 為空）。離線／權限 banner 與 PWA／首次同步彈窗各 6/6 PASS。容器最後的 tracked diff 檢查獨立失敗（Git exit 129）。
- 本機以 Chromium 141.0.7390.37 重現 `SettlementReportReader` 呼叫 `marketJournalsEnabled` 時的 `ReferenceError: process is not defined`；根因是隔離 bundle 未代入公開心得旗標。對齊 Next.js 瀏覽器建置行為，於 fixture 明確代入，補 page error 堆疊診斷，並以 heading role 定位象限標題。修正後本機 Chromium 四尺寸 × 16／32px 字級 8/8 PASS。容器 Git 以目前 checkout 路徑設定單次 `safe.directory`，比較 tracked 檔案與 HEAD。保留官方容器、雙引擎 smoke、完整 22 項 fixture 以及權限、財務與資料安全契約。
- 回退基準 `main` 為 `82e83a4cc62b03423ab1dad7913535f6f2623884`，其推送 [常規 48071971720](https://github.com/KL-4ndroid/markit/actions/runs/48071971720)／[瀏覽器 48071971722](https://github.com/KL-4ndroid/markit/actions/runs/48071971722) 均 PASS。PR 保持 draft，修正提交仍須精確 HEAD 雙 CI、全部 fixture 與第 6.1 節安全 gate 及 PR #37 合併授權。主動部署維持暫緩。真實帳號、PWA／同步、財務顯示與報表／PDF 實機留 MUX-09。

### Rev.070｜MUX-07a 登入與開啟工作區

- 開發基準 `main`／正式版 `88f07b1c88011c5b08aa3ccb49113e03c23403fa`，PR #37 經授權合併，main [常規 CI](https://github.com/KL-4ndroid/markit/actions/runs/48101778663)／[瀏覽器 CI](https://github.com/KL-4ndroid/markit/actions/runs/48101778668) PASS。內建瀏覽器既有登入工作階段可開啟首頁，曾看到「正在確認登入狀態」。瀏覽器已有其他帳號，保留現有工作階段與本機資料，正式環境從輸入憑證到首次同步的完整耗時待獨立測試工作階段驗證。
- 原本的登入確認和首次角色確認分別畫出首頁與詳情骨架，普通登入成功提示又早於工作區可操作時間。兩個確認階段改用同一版面與簡短狀態文案；登入表單保持同一視窗直到請求完成，認證錯誤可原地重試。連線中的登出畫面省略離線資料查詢；離線唯讀仍需先確認有本機資料，恢復連線即回到登入入口。
- 首次同步成功且待送為零時立即讓出畫面，保留完成標記的穩定期以等待同步作用域切換。同步失敗、離線、長時間等候的重試／繼續操作、角色阻擋及帳號隔離仍受原契約約束。測試採隔離身份和資料，正式登入、弱網、裝置鍵盤與原生 PWA 留待後續實測。未授權本切片正式合併或部署。
- Chrome／WebKit 本機隔離測試 12/12：真實登入視窗與守衛，涵蓋失敗後重試、等待中 Escape、角色錯誤與重試、離線唯讀與恢復連線。WebKit 320px、200% 字級原測得視窗橫向溢出，調整固定圖示留白及標題換行後重跑通過。全域彈窗 6/6，確認首次同步成功直接讓位並保留原完成標記。新提交的 GitHub 雙 CI 待核對。
- 草稿 [PR #38](https://github.com/KL-4ndroid/markit/pull/38)。`74cc9eb` [常規 CI](https://github.com/KL-4ndroid/markit/actions/runs/48110996950) PASS；[瀏覽器 CI](https://github.com/KL-4ndroid/markit/actions/runs/48110996706) 的登入專項通過，既有首頁 fixture 在 WebKit 390px 偶發於測試函式完成載入前呼叫 `window.__patch`。改以該函式就緒作為測試前置條件，保留全部首頁回歸斷言；新 HEAD 待雙 CI。

### Rev.071｜MUX-07b、08 及 MUX-09 驗收包

- `7fea1a7` [常規 CI](https://github.com/KL-4ndroid/markit/actions/runs/48112553681) 及 [瀏覽器 CI](https://github.com/KL-4ndroid/markit/actions/runs/48112553798) PASS；登入 12/12、首頁與全域彈窗各 6/6、全部 22 個 browser fixture。最新 Preview 當時受 Vercel 建置頻率限制。以下擴充仍在同一 Draft PR，須核對新 HEAD。
- 07b：團隊邀請及角色視窗重用可視高度框架，邀請 Email 有原生標籤與格式檢核，角色改用可鍵盤操作的原生單選，長帳號及互動標籤可換行，帳號同步、退出與移除／重置確認可在窄版捲動。角色、訂閱資格、邀請、清除與確認條件沿用原有能力判斷與服務。
- 08：以延遲釋放合成成員資料量測團隊頁，Chromium／390×844 邀請按鈕位置改變 265px，觀測期間 CLS 0.0563。將邀請控制移到列表上方後，位置變動 0px、相同元素仍保持掛載，觀測 CLS 約 0.0129。新 CI fixture 同時記錄 320×568、390×844、844×390 的位移與可用的 Chromium CLS。這是單一頁面資料載入量測，全站正式環境的 CLS 與原生啟動效能仍列待測。
- 本機 Chromium／WebKit 三尺寸共 6/6 PASS，包含 320px／200% 字級、邀請格式、取消後還焦、方向鍵選角色、方案與模擬阻擋、角色設定入口、離線待同步登出確認、重置取消與零寫入。Chromium 候選三尺寸名單載入 CLS 為 0.0048／0.0129／0.0030，WebKit 記錄相同控制項位移 0px；其他設定與權限契約 7/7 PASS。
- 09：[驗收包](MUX_09_ACCEPTANCE.md) 提供來源 SHA、裝置／角色矩陣、測試步驟及結果格式。內建瀏覽器於正式基準 `88f07b1` 唯讀抽查「更多」、帳號與同步、團隊權限和返回首頁。正式候選、乾淨登入、缺少的角色或裝置及實機 PWA 未驗，維持第 6.1 與 6.2 節條件。主動部署仍暫緩。

## 5. 各階段詳細範圍

MUX-02：重用 lib/platform/contracts/viewport.ts 與 viewport-capability；抽共用 frame 生命週期，center/sheet/workspace 分型，逐步 opt-in。先短表單再 nested dialog、日期選擇器及焦點還原。不得改已驗收文字解析狀態機。 
MUX-03：FullScreenForm、Add/EditMarketForm、Add/EditProductForm、FixedScheduleForm、FutureScheduleEditDialog、心得／準備模板；鍵盤遮擋、日期時間、草稿及取消。
MUX-04：購物車、快速收款、補登、現場待辦與交接、照片／相簿，驗證一次性提交與交易規則、相機返回及安全區。
MUX-05：AppChrome、底部導覽、首頁、列表返回、同步 overlay；路由保留及 loading dimensions；權限 fail closed。
MUX-06：分析、地區、結算、現金、長數字及圖表；僅局部允許橫向可捲表格，頁面不可溢出。
MUX-07：登入、帳號、團隊、互動設定、訂閱與通用確認；不觸及方案／購買／權限規則。
MUX-08：使用量測證據決定圖片預留、骨架、重繪、動畫／模糊成本。不要以移除同步或安全確認換效能。
MUX-09：全部矩陣，逐步關閉風險與待驗收項目，正式部署後抽查。

## 6. 共用驗收矩陣

- 320、360、375、390、430 CSS px；短高度、橫向；平板與桌面；iOS Safari／安裝式 PWA、Android Chrome／PWA；原生 WebView 另列實際可測狀態。
- Owner、Manager、Staff；未登入、空資料、長資料、載入、錯誤、離線與重連（以隔離測試資料執行）。
- 0 非預期縮放（visualViewport.scale）、0 document-level 水平溢出（容許 1px rounding）、0 無法觸及的主按鈕、0 非預期位置遺失、0 意外提交／草稿丟失。正常內容展開與使用者手動 zoom 不算缺陷。
- CLS ≤ 0.1 為目標，須實際量測；另記鍵盤前後可視高度、焦點、捲動位置及按鈕可見性。JS/CSS static tests 不等於真實 OS 鍵盤。
- 自動化：完整 npm test manifest、ESLint、Web build、Windows/mobile types/static output、既有 Gold 與 merge safety；後續建立 Playwright 多尺寸檢查，不假設已有可執行瀏覽器。
- 實機不建立真實市集、成交、庫存異動或權限設定；如需寫入，僅用隔離測試資料與另行授權的流程。記錄測試 commit、平台、結果與阻塞。

### 6.1 環境分層驗收（2026-12-06 使用者回饋）

- 隔離 fixture／CI：測量字級、尺寸、基本交互與回歸；不代替登入後正式功能。
- Preview：驗證實際可開啟的頁面與流程；正式環境限定功能、未開放場次、方案或權限阻擋標記 BLOCKED_ENV（環境受限／未驗），不判為 FAIL 或 PASS。不得藉由修改正式功能 gate、權限、環境變數、訂閱或資料隔離繞過限制。
- Production：核對實際部署 SHA、READY 後，以原正式網址與既有登入／PWA 檢查 Preview 不可用功能。唯讀或輸入後取消；不建立真實成交、修改帳務／庫存／團隊或真實資料。若仍無可用場次或權限，保留未驗，待自然出現合適操作條件。
- 合併仍須精確 HEAD 完整 CI、專項測試、部署及可做的 Preview 驗收；若純 UI 修正、無寫入／權限風險、未發現新回歸且正式限定功能只能發布後驗證，應明記風險及回退基準，經使用者同意後可合併並將該項移入正式驗收待辦。此為環境限制的處理流程，不是對所有重大改版的預先發布授權，不適用高風險資料寫入、權限、交易及安全邊界變更。
- 未驗項目可與後續低風險開發並行追蹤，但 MUX-09 全站結案仍需真實證據；若新回歸影響營業／資料安全，停止相關推進，優先修正或依核准流程回退。使用者未逐項回報 MUX-01b 結果，故不得代填實機 PASS。

### 6.2 集中驗收政策（2026-12-08 使用者授權，Rev.051）

- 先完成 MUX-05–08 大部分可獨立驗證的低風險開發，再於 MUX-09 集中交付驗收包；不要求使用者每切片反覆登入、切換手機、回報實機。優先於舊逐階段人工／Preview 互動要求；Rev.049 不主動部署政策維持。
- 每批仍更新 GitHub 程式／永久計畫，核對精確 HEAD 常規 CI、browser fixture 與專項證據；CI 失敗仍修正，不以集中人工驗收作為跳過自動 gate 的理由。未驗人工項目保留原 ID、範圍、對應 commit、前置條件及風險；既有實機 PASS 只保留已回報的範圍。
- MUX-09 建立單一版本固定的 Work 交接包（以 Markdown 清單、測試矩陣及 JSON/CSV 結果格式為主），涵蓋 MUX-01–08 未完成的真實流程與全站回歸：指定候選 SHA／可用網址與環境、角色與假資料條件、操作步驟、預期結果、優先級、截圖／量測、失敗重現與修正順序。先由 Work 集中完成可用瀏覽器及模擬視窗驗收；不把模擬 WebKit、觸控或 viewport 當成真實 iOS Safari／Android Chrome、原生鍵盤、相機、PWA 或 WebView 證據。
- Work 回傳逐項 test_id、source_sha、environment、device/browser/viewport、role、status（PASS／FAIL／BLOCKED_ENV／NOT_RUN）、expected、actual、steps、evidence、severity；總結通過／失敗／阻塞／未執行及高風險項目。不可用的環境不得代填 PASS。真實裝置限定項目另外精簡成一批使用者操作清單，盡量一次完成；優先只重測失敗及其受影響回歸，不無故重跑全部人工流程。
- 安全例外：遇資料遺失、未授權存取、意外提交、付款／庫存／同步安全、高風險正式環境操作或無法藉 CI 確認的重大阻塞，先停受影響工作，必要時提前請求最小人工驗證；不能等 MUX-09 才處理。無授權不寫真實資料、不繞過 gate。正式合併／發布及部署策略依 Rev.049 另行確認，不推定本次同意發布或略過實機結案證據。

## 7. 進度與交接日誌（按時間附加，不覆蓋歷史）

| 日期 | 紀錄 | 結果／證據 |
|---|---|---|
| 2026-12-06 | MUX-00 | 初步唯讀稽核；28 頁、234 TSX 元件，已盤點主要風險；無登入後互動瀏覽器、非全元件實測 |
| 2026-12-06 | MUX-01a | 共用 CSS、AST 清冊與回歸契約已在開發分支實作；完整 CI、Preview 及實機尚待驗收；main 維持起始基準，需核對 live HEAD |

| 2026-12-06 | MUX-01a 驗收 | PR #29；HEAD 96da506；CI [47637708812](https://github.com/KL-4ndroid/markit/actions/runs/47637708812) PASS、Vercel Preview PASS；283 檔／102 native／10 picker／42 小字候選；未合併 |
| 2026-12-06 | MUX-01b | 896a9ad：六區十個控制項字級補強；本次追加 CSS 寬度保護、隔離 browser fixture、跨引擎 CI；新 HEAD 完整 CI、瀏覽器結果、Preview 與 iPhone PWA 尚待驗收；main 不變 |

| 2026-12-06 | MUX-01b 驗收／環境阻塞修正 | HEAD 02527618ba2529a9a246744298a910bf0b499062；[常規 CI 47639537851](https://github.com/KL-4ndroid/markit/actions/runs/47639537851) PASS、Preview PASS；[browser fixture 47639537900](https://github.com/KL-4ndroid/markit/actions/runs/47639537900) FAIL（job 146050508546，Playwright 1.56.1 無法在 Ubuntu 26.04 安裝，fixture 步驟未執行）。本批固定 runner ubuntu-24.04 並記錄 OS，不修改產品程式、不略過瀏覽器測試；新 HEAD 的雙 CI 與 Preview 需重新核對；實機仍未驗，PR #29 尚未合併。 |

| 2026-12-06 | MUX-01b 自動化驗收通過 | HEAD fcf95af45a1ea41540d4a07851a0a78386b68e3d；[常規 CI 47647218100](https://github.com/KL-4ndroid/markit/actions/runs/47647218100) PASS、[browser fixture 47647218049](https://github.com/KL-4ndroid/markit/actions/runs/47647218049) PASS（job 146074810476：Ubuntu 24.04、雙引擎各 8 profiles、16/16 組，每組 16 控制項＋1 portal；272 項字級檢查及額外溢出／文字放大檢查通過）；Vercel READY、精確版本 [測試網址](https://markit-31wmv38rz-masons-projects-1db534c5.vercel.app)。Gold 與 V2.4.1 自動化回歸 PASS。此後為文件更新，不改產品內容；新 HEAD CI 仍需核對，實機與合併尚未完成。 |

| 2026-12-06 | MUX-01b 正式整合／環境限制 | PR #29 已合併（12:34:19 UTC）；HEAD a638473ac9b558c638cf4d97ccf8f27fe9e3de4b 常規 CI 47647654577、browser fixture 47647654570 均 PASS；main merge 90d9d70717416cf6cb66aea687f1a02021558d33；Production READY 且正式 alias 對應精確 merge SHA，部署 AFyhHT5cYQssAvP8HXsWCrucN6kr。main 的 workflow 尚未查得執行紀錄，不冒稱 main CI PASS。使用者回報部分功能僅正式環境可操作，尚無逐項結果；依第 6.1 節補正式環境實機驗收。下一階段 MUX-02a 僅建立計畫分支，框架未實作。 |

### MUX-01b 手機實機驗收（待使用者回報）

原 Preview 驗收清單移至正式網址 https://markit-app-mocha.vercel.app/ （目前已核對 production SHA 90d9d70；後續測試需重新核對版本）。使用 iPhone Safari 或現有安裝式 PWA（記錄模式），逐項操作，不提交真實交易或表單：
1. 商品搜尋：聚焦、輸入、清除及關閉鍵盤，無自動放大或水平跳動。
2. 市集現場待辦：新增／編輯輸入框，只輸入測試文字再取消。
3. 現場交接筆記：長文字、多行輸入及鍵盤關閉，不儲存。
4. 準備清單模板：名稱、項目、選單，確認無放大、可退出。
5. 品牌名稱設定：聚焦、輸入再取消，不儲存。
6. 分析篩選：選擇可用欄位、切換及返回；若方案／權限阻擋，標記未驗。
7. 新增／編輯市集、商品：數字、日期、時間欄位與直橫切換；不得誤提交。
8. 登入／密碼（如可安全測試）、手動雙指縮放與正常復原；不要求登出目前工作帳號。
9. 文字解析 V2.4.1 回歸：長文貼上、鍵盤、分析、返回原文、底部按鈕及帶入表單（不建立市集）。

未開放的場次／權限／實機模式請標記未驗，不冒充 PASS。若發現輸入字級以外的既有鍵盤遮擋或 overlay 位移，記錄畫面、步驟與影響，分流到 MUX-02／03／04，不將其混同為 01 字級修正失敗；若是新回歸，先修正。本階段 PR #29 已合併；依第 6.1 節保留尚未完成的正式實機驗收，不將整階段視為完全驗收。下一工作：MUX-02 FINAL 發布候選驗收，見下方清單；未合併。

### MUX-02a 開發紀錄

- 2026-12-06：以 main 90d9d70、計畫提交 f171cfa 為基準；共用 binding／hook、AppDialog center opt-in、AddOperationDialog 試點、CSS 與 lifecycle 測試已實作。新 HEAD 的常規 CI、browser fixture、Preview 待驗；未完成 iOS／Android 實機或正式環境驗收；尚未合併。

- 2026-12-07：02a HEAD 58c1f8e 的 [常規 CI](https://github.com/KL-4ndroid/markit/actions/runs/47658522383)、[跨瀏覽器 CI](https://github.com/KL-4ndroid/markit/actions/runs/47658522402)、Preview 均 PASS；02b 提交 f557c631ba09388293091082e02b29f338b6f42a 完成 sheet opt-in 與極短 viewport fallback，本次追加隔離 layout fixture 及 workflow 路徑；新 HEAD 的雙 CI、Preview、實機待驗。main 90d9d70 不變，PR #30 未合併。

- 2026-12-07：02b 精確 HEAD 75365d0 的 [常規 CI](https://github.com/KL-4ndroid/markit/actions/runs/47717087656)、[跨瀏覽器 CI](https://github.com/KL-4ndroid/markit/actions/runs/47717087704)、Preview 均 PASS。02c ce961f93d459979e6708827760599e7a7c5813eb 實作全螢幕 form opt-in、兩處試點、420px compact 保護；本次追加 fixture／契約及交接。新 HEAD 雙 CI／Preview 待驗；登入後實機尚待，main 90d9d70 不變、PR #30 未合併。

- 2026-12-07：02c HEAD 91997aa 的 [常規 CI](https://github.com/KL-4ndroid/markit/actions/runs/47720514589)、[跨瀏覽器 CI](https://github.com/KL-4ndroid/markit/actions/runs/47720514488)、Preview 均 PASS。02d 4b6b6e114fc6dfa76fb0dc0284b84d6705a535a4 已接入新增市集／草稿確認、scoped picker；本次追加鍵盤與實際 React fixture。新 HEAD CI／Preview／實機待驗，PR #30 尚未合併。

### MUX-02 FINAL｜發布候選與驗收（2026-12-07）

- 精確產品 HEAD e82d52051dfcb1ef57be1ef6b60945742fe0fac5；[常規 CI 47724016403](https://github.com/KL-4ndroid/markit/actions/runs/47724016403) PASS（3/3 jobs），[跨瀏覽器 CI 47724016307](https://github.com/KL-4ndroid/markit/actions/runs/47724016307) PASS（job 146317971473：MUX-01 272 項控制項／portal 字級；center/sheet 12×6 狀態、fullscreen 6×6 狀態、共 4 組桌面回歸、真實 React/Headless UI nested fixture 4/4 profiles；不是登入後 app E2E 或原生鍵盤）。Gold、V2.4.1 viewport contract、picker adapter external values/bounds/disabled/reset 亦 PASS。
- Vercel Preview READY，deployment 5zGAiCXDYxSeb1VUXzk2KKqK5pKf，固定 [驗收網址](https://markit-2zf075n1y-masons-projects-1db534c5.vercel.app)，Git source SHA 已核對。PR #30 open/mergeable，main 90d9d70717416cf6cb66aea687f1a02021558d33 未變；此提交僅更新文件。合併前須再次核對精確新 HEAD CI／Preview。
- PR 19 檔變更清單已核對：共用視窗、CSS、picker、表單 opt-in、測試與文件，無 migration、依賴版本、業務 writer、方案／權限或 release gate 修改。實體瀏覽器工具無 originating browser context，尚無可用的登入後 Preview／PWA 操作證據。不得將合成 fixture 的草稿、焦點、捲動測試誤稱正式新增市集 E2E。R02/R07/R09 自動化部分改善，實機仍待驗。
- 回退基準：目前 main 90d9d70／正式 MUX-01；若發布後新增影響正常操作的回歸，停止下一批高風險推進，先修復或依核准流程回退，保留所有資料。未執行回退或發布。
- 實機清單（先在 Preview 做可操作項目；正式限定功能標記 BLOCKED_ENV，依 6.1 待使用者同意後補正式驗收）：

| ID | 操作（不建立真實市集、成交或覆寫資料） | 預期 | 實機狀態 |
|---|---|---|---|
| 02-F1 | 新增營業、補充說明開關、直橫切換 | 視窗完整、可捲動、可關閉 | 未驗 |
| 02-F2 | 編輯市集／固定安排、文字與數字欄位聚焦和關鍵盤 | 不異常縮放、底部操作可觸及 | 未驗 |
| 02-F3 | 新增市集的多選日期、時間選擇、取消及返回 | 無誤提交、取消不改原值 | 未驗 |
| 02-F4 | 新增市集文字解析長文、分析、回原文、返回父表單 | V2.4.1 八項基準不退步 | 未驗 |
| 02-F5 | 使用隔離草稿測試「繼續編輯」及保留草稿；不可捨棄現有工作草稿 | 父表單內容及合理捲動位置保留 | 未驗 |
| 02-F6 | 手動縮放、背景返回、橫向、不同可視高度 | 不強制禁用 zoom、可恢復操作 | 未驗 |

- 下一階段 MUX-03 分批：03a 商品 Add/EditProductForm opt-in 與金額／數量欄位、草稿與取消測試；03b 新增／編輯市集與固定安排完整欄位、日期時間及錯誤定位；03c 心得／備註／準備模板；03d 真實流程回歸與整合。這是規劃，未開始程式實作；不可越過 PR #30 release gates。

### MUX-03a 開發紀錄

- 2026-12-07：PR #30 精確 HEAD 0ffc4e6 的 [常規 CI](https://github.com/KL-4ndroid/markit/actions/runs/47725084680)、[跨瀏覽器 CI](https://github.com/KL-4ndroid/markit/actions/runs/47725084713)、Vercel PASS；已合併 main 98056b44ddbbe88ac6d03f507edf64aad9503de4，查詢時正式部署 pending，實機未驗。新分支 03a 商品表單／確認視窗 opt-in、欄位樣式與靜態契約已實作，新 CI／Preview 待驗。

- 2026-12-07：03a ce147418bf01fbe2754e97ee342ef28eaa6335a0 已接入兩商品表單與四個確認視窗、欄位與契約。追加真實共用 React 欄位／確認視窗隔離 fixture 與 CI，不連正式資料；待精確 HEAD CI／Preview。

- 2026-12-07：PR #31 HEAD a5f5a3670e233a3d3e2a97225d46410dc6c050a3 的 [常規 CI 47729309708](https://github.com/KL-4ndroid/markit/actions/runs/47729309708) PASS（3/3 jobs），Preview PASS；[跨瀏覽器 CI 47729309680](https://github.com/KL-4ndroid/markit/actions/runs/47729309680) FAIL（job 146334776104）。MUX-01／02 幾何及 React nested 回歸均 PASS；03a 在 chromium/320 零庫存確認等待 role=dialog 根容器 visible 逾時，日誌顯示根容器已 open，但固定定位子元素不撐開根容器。此為高度為零的外層 locator 問題之初步判斷，不能據此判定真實面板可用。本次只修改測試及文件：等待 attached root 與 visible panel；兩個確認 action 各自捲入可視範圍、trial click（不提交）與可視 frame 幾何斷言、取消前零寫入；保留所有原測試與確認／取消流程，新增失敗時合成 DOM 診斷。新 HEAD 待雙 CI／Preview；未合併 #31、03b 未啟動。MUX-02 main 98056b44ddbbe88ac6d03f507edf64aad9503de4 已在上一輪核對 Production READY（正式 alias markit-app-mocha.vercel.app），實機仍待補。

- 2026-12-07｜Rev.013：核對 03a 精確 HEAD b4ebb2fa，完整雙 CI／Preview 均 PASS；商品實際共用元件 fixture 6/6，main 雙 CI 及正式部署 READY。開始 03b-1：共用星期選擇器、四處欄位寬度、固定安排數字鍵盤提示、既有瀏覽器 fixture 與靜態契約擴充；新 HEAD CI／Preview 待驗，PR #31 未合併，正式／實機項目未驗，下一步 03b-2。

- 2026-12-07｜Rev.014：03b-1 精確 HEAD dc03d5b 雙 CI PASS、Preview READY；星期 4/4、商品 6/6。03b-2 完成未來安排 viewport/scoped picker opt-in、固定安排驗證焦點、TimePicker aria-invalid 與 browser/static 契約擴充。PR #31 未合併，新 HEAD 待 CI／Preview、實機未驗。下一步 03b-3 實際市集欄位及草稿回歸。

- 2026-12-07｜Rev.015：03b-2 精確 HEAD 092ccf90 雙 CI PASS、Preview READY；03b-2 4/4、03b-1 4/4、03a 6/6。03b-3 實際市集共用欄位隔離 fixture、文字帶入觸控目標、繳費欄位寬度及 CI 路徑擴充已實作。新 HEAD 待 CI／Preview、實機未驗；PR #31 未合併，下一步 03c 心得／備註／準備清單。

- 2026-12-07｜Rev.016：03b-3 精確 HEAD c224e4b 雙 CI PASS、Preview READY、8/8 市集欄位 fixture PASS。03c-1 現場待辦及交接筆記觸控、欄位、長文字與隔離 fixture 已實作，PR #31 未合併，新 HEAD CI／Preview／實機待驗；下一步 03c-2 心得、另建待辦及模板。

- 2026-12-07：03c-1 提交 76c94c6 後即時原始碼覆核發現完成圖示 span 開始標籤漏結束符號；本次修正 JSX，不改行為。以最新 HEAD CI 為準。

- 2026-12-07｜Rev.017：03c-1 精確 HEAD 594241c 雙 CI PASS、Preview READY、6/6 field ops fixture PASS；03c-2 心得與模板寬度／長文字、另建待辦 viewport、實際元件隔離 fixture 已實作。新 HEAD 待 CI／Preview、實機未驗；PR #31 未合併，下一步 03d 整合驗收。

- 2026-12-07｜Rev.018：7734695 常規 CI／Preview PASS、browser CI 47765233870 FAIL；03c-2 修正 role root 觀測、返回後 disclosure、compact 可達性與診斷，未修改產品。03d 完成檔案範圍初審與正式實機清單；最新 HEAD CI／Preview 未驗，PR #31 未合併。

- 2026-12-07｜Rev.019：e8867e3 雙 CI PASS，34/34 MUX-03 專項 profiles PASS，Gold 83/83、MUX-01/02 回歸 PASS，Preview READY 精確 SHA。Browser 互動環境不可用，實機未驗；本次僅文件封存，最新 HEAD 待核對，PR #31 未合併，等待正式發布同意。

- 2026-12-07｜Rev.020：使用者同意發布，PR #31 已合併 main e478ac1，Production READY／alias 精確核對；main browser PASS、常規 CI 尚在執行。保留 03-P1–P7 及 01/02 實機。MUX-04a 初步唯讀稽核與 04b–e 計畫，開新分支，本批僅文件。

- 2026-12-07｜Rev.020-HF1：使用者回報正式歡迎首頁手機不能垂直滑動；本批局部 normal-flow 修正、12 profiles fixture 及獨立 hotfix PR；精確 HEAD CI／Preview／實機待驗；PR #32 保留，04b 暫停。

- 2026-12-07｜Rev.021：HF01 PR #33 精確候選雙 CI PASS、首頁 12/12 PASS、正式 main 58f1c77 Production READY／alias 確認；main CI 待核對，實機待回報。PR #32 同步 main 並保留兩份計畫紀錄，04b 待開始。

- 2026-12-07｜Rev.022：HF01 首頁使用者實機 4/4 PASS，正式 main 雙 CI PASS；MUX-04b 工作台 viewport、快速金額／商品格／付款標籤 UI 與 6 profiles 隔離 fixture 已實作；精確新 HEAD CI／Preview 待驗，PR #32 未合併。

- 2026-12-07｜Rev.023：9563e4f 常規 CI PASS、browser 47790634018 FAIL（Chromium/320 CTA 定位 timeout）；修正三處 NT 顯示 regex、空單標籤、gate 等待及診斷，無產品修改；最新 HEAD 待驗，04c 未開始。

- 2026-12-07｜Rev.024：e2ca82c 常規 CI PASS、browser 47792242187 FAIL（Chromium/320 商品卡片 NT$300 selector）；快速收款前序流程通過、尚無完整 profile PASS。修正商品定位及獨立價格 assertion，補空 cart／數量／失敗後解鎖與無自動重送檢查，無產品修改。最新 HEAD 待驗，04c 尚未開始。

- 2026-12-07｜Rev.025：04b 2d75ea1 雙 CI、6/6 fixture、Preview READY；04c-1 補登 frame、欄位／數量、處理中控制鎖定與隔離六組 fixture 已實作，待新 HEAD 驗收。04c-2 歷史與刪除確認待開發；正式 main 不變。

- 2026-12-07｜Rev.026：3c19a60 Preview READY、04b 6/6 回歸 PASS、04c-1 browser FAIL（商品名稱四重匹配）；簡化流程已通過前序檢查，完整模式未全驗。修正唯一卡片定位、移除及 Escape 鎖定檢查，無產品修改；04c-2 入口初審與拆片，待 04c-1 通過。

- 2026-12-07｜Rev.027：d2a5b54 雙 CI／04b 6/6／04c-1 6/6／Preview READY；04c-2a 歷史列表、流水帳與刪除確認 viewport／UI lock、6 profiles fixture 已實作，待新 HEAD 驗收。04c-2b 詳情待開發；main 不變。

- 2026-12-07｜Rev.028：e790633 雙 CI／04b、04c-1、04c-2a 共 18/18／Preview READY；04c-2b 詳情 UI／六組 fixture 已實作，精確 HEAD 待驗。記錄既存父層刪除 callback 失敗 resolve 缺口，未改 service／parent。04d 待開始，main 不變。

- 2026-12-07｜Rev.029：8c60400 雙 CI／24/24 PASS；Vercel status success（詳細連線失敗）。04d-1 成交照片主流程 viewport、待補卡片換行、上傳返回鎖及六組 fixture 已實作；新 HEAD CI／Preview 待驗，04d-2 待開始，main 不變。

- Rev.030：5dc0f10 常規 CI／Preview READY、既有 24/24 PASS；04d-1 browser 47852324420 FAIL（初始入口 timeout）；隔離 Next Image wrapper、初始掛載及 pageerror 診斷、blob decode 與 retry assertion 加強，僅 fixture／文件；最新 HEAD 待驗，04d-2 未開始。

- 2026-12-08｜Rev.031：f59e54f 常規 CI／Preview READY、既有 24/24 PASS、04d-1 Chromium 3/3 PASS、WebKit/320 縮圖 decode timeout。只修隔離 PNG、HTTP(S) route、可視捲動及 decode 診斷；新 HEAD 待驗，04d-2 未開始。

- 2026-12-08｜Rev.032：02bf395 雙 CI／30/30 PASS、Preview READY；04d-2 私有照片檢視 viewport、相簿換行、刪除確認 opt-in 與六組隔離 fixture 已實作；精確新 HEAD 待驗，04e 待開始。

- 2026-12-08｜Rev.033：dc2d554 雙 CI／36/36 PASS、精確 Preview READY，27 檔範圍及安全差異覆核、04-P1–P7 實機清單、既存 callback 缺口及回退基準封存；Browser 無 originating context，登入後實機未驗。本批僅文件，最新 HEAD 待驗及使用者正式發布同意，未合併 PR #32。

- 2026-12-08｜Rev.034：使用者同意 MUX-04 發布；018cafd 雙 CI／36/36／Preview READY，PR #32 合併 main 01bde80、Production READY／alias 精確核對；main CI 待最終核對、實機待補。MUX-05a 導覽初審與 05b–e 切片計畫，僅文件；05b-1 下一批。

- 2026-12-08｜Rev.035：MUX-04 main 常規 CI PASS、browser 安裝中；05b-1 五處生命週期與 callback 詳審、既有 store 獨立原因 baseline test，產品未改，新 HEAD 待驗；05b-1 實作仍待 main browser 結果。

- 2026-12-08｜Rev.036：main 雙 CI／36/36 PASS，Rev.035 baseline PASS；05b-1 獨立 Symbol lease、五處介面 lifecycle、StrictMode 六組 fixture 已實作，精確新 HEAD 待驗，05b-2 未開始。

- 2026-12-08｜Rev.037：6a36668 雙 CI／Preview／6/6 PASS；05b-2 正式 dock CSS 共用尺寸、安全區、短橫向、inert 與 14 組 fixture 已實作，最新 HEAD 待驗，05c-1 待開始。

- 2026-12-08｜Rev.038：f2eb96d 常規 CI PASS、05b-1 6/6 PASS、05b-2 Chromium/320 native inert FAIL；React 18 attribute bridge 修正及更精確 DOM 診斷，Vercel quota 未解，最新 HEAD 待驗，不提前 05c-1。

- 2026-12-08｜Rev.039：Jakub’s Skills 固定版本 13 skills／71 upstream blobs 驗證／MIT／manifest／AGENTS；05b-2 1f49728 常規 CI PASS、Preview READY、browser Demo selector FAIL；部分 accessibility/layout review 封存，下一批修 fixture；實機待補，未改產品。

- 2026-12-08｜Rev.040：使用者要求暫停 MUX-05b-2，Jakub 七領域全站第一輪 UI source review（28 路由入口、235 TSX 清冊、重點共用元件），報告獨立封存；無產品修改，未驗登入/實機。PR #34 47964412222 PASS／47964412257 FAIL (Demo selector) 保留；後續實作待決。

- 2026-12-08｜Rev.041：PR #36 雙 CI／Preview PASS，已合併 main c5a4f36，Production READY／alias；恢復 MUX #34，雙父同步並修 Demo fixture 等待，最新 CI／Preview 待驗。FDR 全站改版擱置，主題與 MUX 實機待補。

- 2026-12-08｜Rev.042：main 雙 CI PASS；d041377 常規 CI／Vercel status PASS，browser Chromium 7/7、05b-1 6/6、04 36/36 PASS，WebKit 首組 320/312 dock frame FAIL；修 fixture usable viewport 幾何並保留原驗收門檻，最新 HEAD 待驗。05c-1 待開始。

- 2026-12-08｜Rev.043：dbada45 常規 CI PASS、browser Chromium 7/7、05b-1 6/6、04 36/36 PASS；WebKit clientWidth 320/dock312 FAIL。新增獨立 fixed 對照及根捲軸寬度移除／恢復因果驗證，原門檻保留；精確新 HEAD 待驗，05c-1 待開始。

- 2026-12-08｜Rev.044：6cdecad 常規 CI PASS、Preview success、05b-1 6/6、05b-2 Chromium 7/7 PASS；WebKit native fixed=dock312/document320，移除捲軸樣式後仍312。獨立 fixed 對照與有界原生 viewport 驗收、完整14組結果收集（不吞失敗），無產品變更；精確新 HEAD 待驗，05c-1 待開始。

- 2026-12-08｜Rev.045：47c5534 雙 CI／Preview PASS、05b-2 14/14；05c-1a scope/session/query readiness/RAF/clamp/timeout 實作及 unit/static 契約已提交候選，精確新 HEAD 待驗；05c-1b 真實 React browser fixture 待補。

- 2026-12-08｜Rev.046：0ccf73b 雙 CI／Preview PASS；新增 05c-1b 真實 React 市集清單/返回隔離 fixture 6 profiles 及 CI，待精確新 HEAD 驗收；05c-2 待開始。

- 2026-12-08｜Rev.047：cb02090 雙 CI／Preview PASS、05c-1b 6/6；05c-2a 商品 scoped role/query readiness/雙 RAF/clamp/timeout 實作，owner v2 保留、staff v3 不遷移；精確新 HEAD 待驗，05c-2b fixture 待補。

- 2026-12-08｜Rev.048：79bb56c 雙 CI／Preview PASS；新增 05c-2b 真實商品清單 fixture、6 profiles 與 CI，精確新 HEAD 待驗，05d 待開始。

- 2026-12-08｜Rev.049：6564946 常規 PASS、browser 4/6（844 雙引擎 375 vs 固定 300），修正實測 clamp 展開比較；Vercel build-rate-limit，使用者授權暫緩逐批部署，GitHub 雙 CI 仍必要。05d 初審完成，待新 HEAD 驗收。

- 2026-12-08｜Rev.050：fec6ad2 雙 CI、05c-2b 6/6 PASS；05d-1a 共用首頁 frame/route & data loading/error fallback，原有 UI/權限及 sync 保留；精確新 HEAD 待驗、1b fixture 待補，未主動部署。

- 2026-12-08｜Rev.051：98a5feb 常規 CI FAIL（atelier 舊來源斷言），保留原視覺契約並改驗共用 frame；browser 尚在執行，新 HEAD 待驗。使用者授權集中 Work／實機至 MUX-09（6.2），自動化及安全 gate 不變。

- 2026-12-08｜Rev.052：98a5feb browser PASS；e83d2e3 雙 CI 尚未終態；同切片新增真實首頁 6 profiles ×3 themes fixture，精確新 HEAD 待驗，不主動部署、不要求人工操作。

- 2026-12-08｜Rev.053：62e39d7 常規 PASS、browser 0/6（default staff header 132.75 vs 135/135.75px），共用 StaffBadge placeholder 修正，原 1px 判準保留，新增 badge 驗證／theme logs；新 HEAD 待驗，無主動部署與人工操作。

- 2026-12-08｜Rev.054：c159c07 常規 build 中／browser 未終態；加入獨立 05d-2 lifecycle clock 與跨日 6 profiles fixture，保留 05d-1 原幾何驗收，精確新 HEAD 待雙 CI；05d-3 待開始，無主動部署／人工操作。

- 2026-12-08｜Rev.055：c159c07／6021288 雙 CI PASS；首頁 18 theme／6 clock PASS；05d-3a 共用 ready-only refresh scroll hook、兩清單 12 profiles 擴充，精確新 HEAD 待驗；05d-3b 待開始，人工集中 MUX-09。

- 2026-12-08｜Rev.056：e8227e8 雙 CI、12/12 exact refresh PASS；3b-1 ready gesture cancellation 與 short/empty clamp/expand fixture 已實作，精確新 HEAD 待驗，3b-2 照片提示待量測；無主動部署／人工操作。

- 2026-12-08｜Rev.057：5902329 常規 PASS，browser 市集 3/6（Chromium 展開重返長清單 offset）；局部 overflow-anchor:none、explicit scroll 診斷與照片插入量測，新 HEAD 待驗；未主動部署。

- 2026-12-08｜Rev.058：72cb415 常規 PASS、browser 3/6，Chromium 展開回 long offset 無 scrollTo 呼叫；撤回無效錨定 CSS，改同 view clamp 一次性保護及對稱取消，精確新 HEAD 待驗，照片量測待執行，無主動部署。

- 2026-12-08｜Rev.059：e051c99 常規 PASS、Chromium 3/3 市集 clamp/gesture PASS、WebKit earlier refresh timeout；補 fixture 操作邊界、後續診斷不因市集 fail 跳過、4a 唯讀稽核入計畫，新 HEAD 待雙 CI，無主動部署。

- 2026-12-08｜Rev.060：25da1df 雙 CI 尚未終態，新增獨立 4a baseline 6 profiles ×2 字級量測，無產品改動、不提前結案 3b，精確新 HEAD 待驗，無主動部署。

- 2026-12-08｜Rev.061：25da1df 雙 CI、3b-1 12/12 PASS；photo WebKit 位移72–120px，新增同 view 局部 residual compensation／insert-remove-retry 幾何測試，4a baseline 待結果，新 HEAD 待驗，無主動部署。

- 2026-12-08｜Rev.062：8985db1 常規 PASS、photo 6/6 0px、browser 僅 4a inert 0/6；採既有 React18 native inert 相容與焦點／恢復驗證，待雙 CI；使用者希望先合併 checkpoint，未合併、未主動部署。

- 2026-12-08｜Rev.063：使用者已授權依階段性合併方案執行。精確 aead80be690d569452a5cb3de075cb854d992790 常規 [48064512621](https://github.com/KL-4ndroid/markit/actions/runs/48064512621) FAIL（job 147470893867 complete manifest，tests/auth-focus-continuity.test.ts:58 舊 inert boolean regex；前置 role refresh state tests PASS），browser [48064512492](https://github.com/KL-4ndroid/markit/actions/runs/48064512492) 查詢時 in_progress（job 147470892163）。更新舊靜態契約，要求 isAuthorizationFresh 映射 undefined／空字串、inert 綁定與 aria-busy，保留實際 DOM/focus/action/recovery browser fixture，不修改產品程式、不放寬安全規則。PR #34 draft mergeable、main c5a4f36 不變。精確新 HEAD 常規與 browser 全數成功、安全驗收無阻礙才解除 draft/合併，記錄 main SHA 及部署狀態，後續任務另批；不主動部署。

- 2026-12-08｜Rev.064：PR #34 已合併 main 82e83a4，Rev.063 exact 雙 CI PASS，4a inert PASS；依使用者要求 MUX05/06 批次加速，新增 banner stack、PWA cleanup、analytics long-number/30-day fixture，新 HEAD 待驗；無主動部署。

- 2026-12-08｜Rev.065：main 雙 PASS、067d62f 雙 PASS、4a stack/06a 各 6/6 ×2；批次 B PWA/sync dialogs、分析/結算/現金響應式與 overlay/analytics 擴增矩陣，新 HEAD 待驗，無主動部署。

- 2026-12-08｜Rev.066：批次 C；fe04fe1 雙 CI 尚執行，修復 analytics fixture replacement 重複組裝，加入現金／進階、slow sync/actor gate 測試，新 HEAD 待雙 CI，未改產品程式、無主動部署。

- 2026-12-08｜Rev.067：8ca814d 常規 PASS、browser 尚執行；fe04fe1 browser analytics syntax＋overlay root 0/6 FAIL，改真實 panel 量測與 DOM 關閉判準，PR 28 檔差異初審，無產品變更、新 HEAD 待雙 CI，未合併／未主動部署。

- 2026-12-08｜Rev.068：d7ec5a3 常規 PASS、browser 及上一版 browser 均因 apt 下載耗盡時限取消、fixture 全未執行；切換同版官方 Playwright Noble container／40min／雙引擎 launch gate，保留全部測試命令與判準，新 HEAD 待雙 CI，未合併、無主動部署。

- 2026-12-08｜Rev.069：`c2bf515` 常規 PASS；Noble 雙引擎 smoke PASS、fixture 21/22，分析與容器 Git 檢查各有失敗。修正 fixture 公開旗標與容器 Git 目錄信任，待新 HEAD 雙 CI。

- 2026-12-09｜Rev.072／MUX-FINAL：從已合併 PR #38 的 main `888e7eb25f2b3a224ef9756a45ad61655265be58` 建立 `qa/mux-final-20261209`。同 SHA [常規 CI](https://github.com/KL-4ndroid/markit/actions/runs/48193764752) 三個 jobs 與 [browser CI](https://github.com/KL-4ndroid/markit/actions/runs/48193764985) 23 個 fixture 通過。唯讀確認正式 alias 指向 `dpl_CLZKPE3cYuYtPiHKB9F1kHbyvPQ4`，READY 且 SHA 同上。
- MUX-FINAL-01／P1：320×568、200% 根字級下，Demo 的市集／商品表單底部操作可被快速成長的標題與 footer 擠出可視區。Demo 改用既有 viewport port；opt-in 的 centered dialog 與全頁表單按可用容器高度及字級切換單一外層捲動。既有短高度 fallback 保留。新增雙引擎 200% 回歸，確認可捲到按鈕、可點且 document 無水平溢出。更新僅及呈現層，保留流程與資料契約。新候選的精確 Actions 與 QA 結果在本分支驗收 PR 記錄。
- 全站結案待實機。未登入正式 App 與公開 Demo 可用於抽查；需隔離帳號、各角色及方案的正式流程，另需 iOS／Android Safari／Chrome、安裝式 PWA 與可用原生包證據。沿用 §6.2 集中清單，保留歷史版本的實機證據。不主動部署或合併。
- 2026-12-09｜Rev.073／MUX-FINAL-01 回歸：初版候選 `4bc6abc628020adedb764be33b73c2c196dabb34` [常規 CI](https://github.com/KL-4ndroid/markit/actions/runs/48238874833) 成功；[browser CI](https://github.com/KL-4ndroid/markit/actions/runs/48238873017) 在團隊邀請 320px、200% 字級的面板邊界斷言失敗。將置中對話框的大字外層捲動限於明確啟用的 Demo 商品表單，保留一般對話框尺寸判準，並補雙引擎大字下未 opt-in 的邊界回歸。全頁 form 的 opt-in 捲動修復維持。修正與新 HEAD CI 隨 [Draft PR #39](https://github.com/KL-4ndroid/markit/pull/39) 追蹤。

- 2026-12-10｜Rev.074／MUX-FINAL-02：以 Draft PR #39 的 `7e5358e1046106dde99a1861af5a1388b73c6e24` 開啟本機實際 App 路由。端點以隔離瀏覽器攔截供應合成身分、方案與回應，現場場次和商品只存在隔離 IndexedDB。補查登入重試、同步故障回復、角色與方案頁面、商品表單和還焦、長清單返回、快速收款取消與結算報告。真實帳號隔離、付款後端與 PWA／實機維持待驗。
- MUX-FINAL-02／角色刷新呈現：本機 Chromium／WebKit 的正式 RoleGuard 容器在角色刷新時原有 `aria-busy`，原生 `inert` 因 React 執行環境的屬性處理差異而未生效。依既有角色新鮮度，以容器 ref 套用原生 `inert`，維持後端授權、同步與權限資料契約。修復與回歸證據留本機候選與 MUX_FINAL_02 報告。PR #39 保持原 Draft 與遠端 SHA，候選部署閘門仍待補。
- MUX-FINAL-02／結算報告首次顯示：Chromium 本機正式建置以合成高階店主直接開啟結算報告，320×568 與 844×390 各兩次量到 CLS 0.11854 與 0.12698。將方案載入提示的垂直外距改為容器內距，阻止其與頁面根層折疊。以相同步驟重驗後各兩次為 0.04268 與 0.03573，水平溢出皆 0px。WebKit 免費店主仍顯示方案門檻。這組證據涵蓋所列本機情境。真實環境 CLS 與裝置動態仍待驗。

- 2026-12-10｜Rev.075／現有測試站補驗：依使用者確認，使用既有 READY 部署 `dpl_CLZKPE3cYuYtPiHKB9F1kHbyvPQ4`（SHA `888e7eb25f2b3a224ef9756a45ad61655265be58`）執行合成免費店主驗收。雙引擎驗證未登入報表入口與登入失敗提示。Chromium 確認合成登入成功、免費方案門檻、合成市集離線送出後跨瀏覽器工作階段只同步一筆，同瀏覽器切換另一隔離帳號時看不到原帳號市集。離線期間另一分頁待同步計數未見增加，保留待證。付費與團隊角色、實際交易、PDF／列印及真機保留待驗。PR #39 仍為 Draft，本輪未部署。

- 2026-12-10｜Rev.076／新加坡部署與補驗：依使用者授權重新部署原 SHA `888e7eb25f2b3a224ef9756a45ad61655265be58`。Vercel READY 部署 `dpl_Em22UZLMGHEXgiz7zAPtocV6Q28G`（`sin1`）已接管既有測試網址。Chrome 驗證高階店主完整報表與 PDF 預覽、Operator 報表拒絕、表單捨棄與還焦，以及合成場次快速收款、商品銷售、收入補登取消後仍為 0 筆成交。使用者確認觀察到的 10 筆合成互動為本人手動測試，撤銷異常判定。滑鼠重測前後計數皆為 10，獨立鍵盤重測未完成。PDF 逐頁與列印、真機、原生及完整角色場景維持待驗。PR #39 仍為 Draft。

每批更新：階段、子任務、檔案、分支、PR、實際 CI run ID、精確 head、merge SHA、Preview／production 狀態、未驗項目、下步。文件與程式同一 PR；驗收後以追加紀錄或下一批文件更新留證。不要硬寫本次自我引用 commit SHA；以 GitHub live 查詢為準。


### 2026-12-16｜Rev.079：OSQ A–E 集中收尾（整合候選，非全面驗收）

- 使用者同意依序完成 A–E；既有 MUX 開發收尾及 UI/UX 四批發布已完成，不恢復 FDR/Admin/原生上架等 HOLD。基準 main `f2499a0e638b7041a312fe7025d6f1575f784362`，PR #42 PDF 修復正式使用者人工 5/5 PASS，[結案紀錄](https://github.com/KL-4ndroid/markit/pull/42#issuecomment-7760900975)。保留 b3ec7bc 原首次匯出 FAIL。PR #39、#41、#42 歷史與實機證據不得刪除；以 [Issue #40](https://github.com/KL-4ndroid/markit/issues/40) 為剩餘逐項台帳。Rev.077/078 為本地／Issue 歷史封存，非舊 main 已提交版本。
- A：整合已保存的 `codex/osq-journal-read` HEAD `20104fb3e41313147122d2d52d7bb38a12e945b4`（原修復 35821fb）、`codex/osq-reconnect-logout` HEAD `80cb31212ab4fcde4312e3804f3fe4dfa93e1df0`。共同基準 a1edb13；兩支皆較新 main 落後九提交，非配置變更無重疊。保留原分支及提交歷史，合併候選分支 `codex/osq-final-integration` 使用最新 main 的 tree，沿用十二個原 blob，保留原 Vercel 設定並增加三個 OSQ 分支 deploymentEnabled=false；不手動部署。原候選常規 [49204812096](https://github.com/KL-4ndroid/markit/actions/runs/49204812096) 與 D05 [49245489039](https://github.com/KL-4ndroid/markit/actions/runs/49245489039)、[49245488920](https://github.com/KL-4ndroid/markit/actions/runs/49245488920) PASS；不替代整合 HEAD 雙 CI。098 專項 PGlite 是可選本機隔離腳本（非完整 manifest）；原隔離證據保留，不宣稱新 HEAD 已重跑 SQL 專項。
- 098：正式 market-pulse-collab 已登記 `20261214042317_098_restore_private_market_journal_owner_reads`，現行 owner SELECT predicate 已使用 staff_accessible_markets、auth.uid、owner access_type、未刪除市場；只補 repo migration/rollback/測試保存，禁止重複套用、bulk push 或改正式資料。正常登入 A/B/員工等最終功能隔離待既有實測證據核銷。D05：同一身分的 reconnect lock 最多等待 2500ms，重讀 pending 報告，仍有草稿或未知狀態不當作 clean；沿用既有 cache reset 與明確丟棄契約。原 D05 測試與 fixture 保留。不得在正式業務資料執行強制丟棄。
- B：以 f2499a0 原始碼確認 QA-06 回呼缺口：components/markets/MarketDetailScreen.tsx:1091–1108 DB 不健康時 return，deleteDealEvent 失敗 catch 後 resolve；components/markets/DealDetailModal.tsx:82–97 await onDelete 後 onClose，只有 reject 才留在詳情並提示。lib/markets/event-deletion-service.ts 已有權限、重複刪除及 writer 失敗 throw。風險為失敗仍關閉詳情，非已證明資料遺失／庫存錯誤。B 原始碼審查完成；依 #40 原授權邊界，獨立最小回呼修復與故障測試需另行核准，不混入 A。
- C：沿用 OSQ-B/C 已有同分頁 pending 0→1→0、延遲同步只一筆、A/B 合成隔離、角色刷新、待送登出阻擋/取消、同 context A→B 受測 stores 證據，不重做。D05 新版本同 session reconnect→登出、098 一般身分 owner/其他品牌/同品牌員工正負讀回、Manager/Viewer/輕量方案、照片隔離缺有效隔離登入與實際證據時維持 NOT_RUN/BLOCKED_ENV。不能以 CI、catalog 或服務帳號替代普通登入實測。
- D：以原 DEVICE_QA_FINAL 與 §6.2 集中人工補驗：Android Chrome/PWA 首輪、相機/相簿取消與系統返回、VoiceOver/TalkBack、真實離線待送與重連、PWA 更新（僅有可用更新時）、正式 WebKit Demo 200%、正式高階 CLS（≤0.1）及必要列印證據。既有 iPhone 7/7、PDF 5/5 不重跑；真機未驗不得代填，無可用裝置/原生包留 BLOCKED_ENV。
- E：本修訂與整合候選同 PR，保留原 Rev.076 以前日誌；Issue #40 追蹤實際新 HEAD、CI/合併/production 和待驗狀態。候選尚需雙 CI，main 未在本紀錄自動變更；合併後再依 live SHA 驗證自動部署、本地 fast-forward 同步。僅 PDF 缺陷 CLOSED_PASS，完整 QA 仍未結案。禁止不相關功能、手動部署、正式 SQL 再套用、擴張 HOLD 或假造 PASS。

### 2026-12-16｜Rev.080：OSQ 整合回歸與 QA-06 獨立修復授權

- PR #43 整合初版 `0776885c359770cd9517ce221f75a742aeb66fc2` 常規 [49767981330](https://github.com/KL-4ndroid/markit/actions/runs/49767981330) SUCCESS；browser [49767981319](https://github.com/KL-4ndroid/markit/actions/runs/49767981319) FAIL，job 153319185674，其他 fixture 成功（含 settings、transaction detail）。global overlay WebKit/390 在 `scripts/mux-mobile-global-overlays-browser.mjs:125` 初次同步已成功時短暫找到完成 dialog，1 !== 0；其後診斷為 PWA update prompt。不能推定為已證明的正式站資料或同步問題。
- A 修正：InitialSyncDialog 在所有既有 hooks 後對 view.succeeded 直接不掛載 AppDialog，避免關閉 lifecycle 帶入成功標題；保留 role gate、completion marker 計時、pending/error/offline 路徑、overlay priority。原 count=0 不放寬；增加 MutationObserver 在完成→更新提示 handoff 期間觀察 DOM，禁止短暫完成 dialog。只修呈現生命週期，不改同步服務或 DB。待新精確 HEAD 雙 CI。
- 使用者同意按既定 A–E 計畫繼續，包含 QA-06 最小回呼修復。保留獨立修改與驗收，不混入本次 A 修正；不更動交易 writer、金額、庫存、權限。C/D 未驗仍列管，E 以 Issue #40 與精確 CI/production/local SHA 補完。不重跑已驗 PDF 與 iPhone，不重套 098，不主動部署、不恢復 HOLD。

### 2026-12-16｜Rev.081：QA-06 獨立修復候選

- 使用者同意執行 QA-06。從 PR #43 A 修正 HEAD `b09cb8a7bf424d19d0561fcd8457cc327128a15e` 堆疊獨立分支 `codex/qa06-deal-delete-callback`；獨立 commit/PR，可並行 CI，A 先通過門檻。A 修復不混入 B 的獨立差異。
- MarketDetailScreen callback：DB 不健康 reject，既有 deleteDealEvent 的權限、writer、tombstone、payload、財務及庫存契約不變；移除吞掉錯誤的 catch、父層重複關閉，成功後保留 savedSale 清理及 toast。DealDetailModal 的 onDelete 明確為 Promise<void>，沿用原失敗提示、重試、成功才關閉，不新增平台 API。
- 現有 manifest 的 event-deletion-service.test.ts 以 TypeScript AST 取出實際 owner callback，在隔離 VM 注入合成 writer/DB/toast，驗 DB 不健康零寫入、writer reject、staff gate、成功重試；沿用既有雙引擎實際 DealDetailModal fixture。精確新 HEAD 尚待雙 CI，非正式交易驗收。
- C/D 未驗仍保留；098 不再套 SQL，PDF 5/5 與 iPhone 7/7 不重跑，不主動部署、不改正式資料或恢復 HOLD。E 待合併後核對正式部署及本地 SHA。

## 8. 新對話交接指令（以 Rev.081 及後續最新追加紀錄、Issue #40 優先；以下舊指令僅供歷史留存，不重啟已結案的 MUX 開發）

> 正式接續 Féria（KL-4ndroid/markit）MUX 全站手機操作穩定性計畫。先讀 AGENTS.md 與 docs/MOBILE_UX_STABILITY_EXECUTION_PLAN.md，核對 GitHub main、目前 MUX 分支／PR、最新 HEAD 對應雙 CI 及實機證據；依 Rev.049 使用者授權，逐批不主動部署 Vercel、Preview 非開發阻塞，正式發布再驗部署；依 Rev.051／6.2 累積未驗人工項，MUX-08 大部分開發完成後於 MUX-09 統一 Work／實機驗收，除重大安全阻塞外不要求使用者逐批操作。依第 2、4、7 節完成當前最小未完成任務，已通過的 V2.4.1 與業務／資料安全契約不可退步。每批更新本文件，通過驗收再整合；不需重新盤點已結案工作，不把其他未授權 PR 一併合併。若工具無法執行瀏覽器或實機測試，明示阻塞並完成可做的驗收。以實際 GitHub 結果而非舊對話狀態為準。

## 2026-12-27　V3 整合候選版

以 a1f3693 為基準，手機角色入口、面板、跨場次草稿與導覽集中驗收中。詳見 docs/mist-v3/DEVELOPMENT_LOG.md，實機仍待驗。

## 2026-12-27　單人續接存檔

收款區最後調整後，375px Chromium 和 390px WebKit 測得付款選項未與按鈕重疊，插單資料一致。另複驗收款瀏覽器腳本、營業工作區與照片收款介面，共 3 項皆通過，與總表重疊，不另加總。

詳見 [V3 開發日誌](mist-v3/DEVELOPMENT_LOG.md) 與 [剩餘驗收](mist-v3/ACCEPTANCE_CHECKLIST.md)。
