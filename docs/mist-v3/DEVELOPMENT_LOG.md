# MARKIT V3｜開發與驗證日誌

## 2026-12-29　表單與方案確認整合修復 · 僅本機

基準 `f3e25da`，分支 `codex/mist-v3-draft-continuity`。先前的 44 筆隔離觀察中，兩個瀏覽器各有 5 筆缺口。確認角色後到方案回覆前，舊資料不可用會移除新增商品，舊資料仍有效則可能過早開放提交。整頁重載後固定營業及商品草稿也無法恢復。

已分開處理畫面延續與寫入授權。限定帳號、角色、頁面及商品範圍，暫停確認中的商品建立、編輯、狀態切換、刪除與主理人現場操作。固定營業和新增商品共用欄位草稿與關閉選擇。商品建立後即清除新增草稿，封面處理失敗顯示獨立訊息。編輯既有商品不將歷史庫存持久化至草稿。

本機分批、去重後 50 個相關測試檔通過。原 44 筆觀察全部符合預期。背景驗證腳本涵蓋 Chromium、WebKit 各 17 個情境，另驗商品列表返回矩陣 6 組和單次市集儲存失敗 2 組，各組有情境重疊，不累加為人工驗收數。WebKit 初次在角色剛恢復、畫面仍提示確認權限時檢查按鈕，正確的停用狀態被判為失敗。測試現等待該次高階方案確認後再檢查恢復，保留確認前的按鈕及直接提交拒絕斷言。補驗通過。

型別、變更檔 ESLint、工作流程語法、Web 與行動版建置通過，行動版 25 個靜態路由別名通過。專案 ESLint 預設略過兩個 mjs，另以 --no-ignore 檢查通過。Next.js 提示現有 React 18 支援即將移除，未調整相依版本。未執行全部測試檔、正式帳號操作、兩台實機及完整人工驗收。本地新增的瀏覽器檢查已納入工作流程，尚未交由遠端執行。

## 2026-12-29　返回前景保留編輯進度 · 僅本機

**基準與現象**　正式版 `889dff0`，本機分支 `codex/mist-v3-background-resume`。原本在模擬同帳號切換背景後，文件沒有重新載入，但同步身分歸零，首次載入畫面卸載工作區。重新開啟表單時可找回測試名稱，沒有證實所有欄位都遭清除。

**修復**　已完成首次同步的同一主理人暫停同步時，保留上次完成時間與待送數，撤銷先前同步工作的有效性。恢復後走一般節流排程。初次登入、登出、不同帳號與角色切換仍要重新建立範圍。一般前景查核不顯示檢查橫幅，失敗保留重試與重連查核。新增市集、固定安排、新增商品與補登保留本機編輯內容。清單和表單分開顯示。彈窗透過 React 事件攔截、按鈕及送出函式分層限制。資料庫、同步契約、訂閱規則和交易寫入服務沒有修改。

**集中驗收**

- 兩批相關測試按檔名去重共 44 檔通過。第一批 29 檔有 3 個靜態檢查仍要求舊版清單與角色解構寫法，更新為明確檢查表單獨立於載入畫面及主理人保留條件後複驗通過。固定安排檢查改驗顯示範圍及寫入前必須具備最新主理人權限。新增同步暫停、逾期工作、待送數、登出與身分切換測試。未跑整份測試清單。
- `scripts/mux-mobile-background-resume-browser.mjs` 在 Chromium、WebKit 各 7 個合成情境通過。檢查同一輸入框、捲動位置、輸入保留、阻擋外部彈窗操作、重新連線、權限變動及舊查詢晚到。使用實際角色、同步、方案、清單和表單元件，模擬服務、頁面可見性、資料與網路。補登以實際彈窗搭配模擬外層測試，未驗完整市集詳情或進行真實交易。這批不取代實機驗收。
- TypeScript、變更檔 ESLint、最終 Web 與行動版建置均成功。行動版檢查包含 25 個靜態路由別名。建置環境不帶正式憑證。測試不代表線上版本已更新。
- 尚待實機、實際帳號與方案查核。整份網頁被系統終止後仍依原有草稿機制恢復。下一批驗收項目見 [驗收清單](ACCEPTANCE_CHECKLIST.md)。未提交、推送、合併或部署。

## 2026-12-26 至 27 · Phase 0 · 完成審查，等待確認

**範圍**　唯讀審查、隔離分支、合成測試及五份進度文件。產品實作尚未開始。沒有修改產品程式、既有測試、套件與鎖檔、資料結構、權限、同步或訂閱規則。沒有使用正式帳號、連接正式資料庫、推送、開 PR、合併或部署。

### 版本、工作區與規範

| 項目 | 核對結果 |
|---|---|
| 輸入包 | `MARKIT-Muse-Mist-V3.zip`，669,422 bytes，SHA-256 `fe7a649650e7c36587d6d7288ba39ea461d8cbbbfb5136278889670d8179845b`。解壓 234 檔含清單，`SHA256SUMS.txt` 的 233 項逐檔一致 |
| 文件 | 先讀 START、Flow、INTEGRATION、TESTS，再核對 evidence、原型程式、樣式、測試與來源說明。開發包提及的試作和產品測試改動延至確認後 |
| GitHub | `git ls-remote origin refs/heads/main` 兩日核對一致。`b99aee638f6687e6157c5f17127d0dda8bdb0448`，PR #68 合併提交 |
| 本機基準 | `C:/Users/chean/Documents/Codex/2026-12-26/new-chat-2/markit`。origin 為 KL-4ndroid/markit，HEAD、main、origin/main 與遠端相符，左右差異 0／0，原工作樹乾淨。選這份是因為同時有正確遠端、最新主線及設計提交 |
| 其他副本 | 另辨識舊版 `markit-master` 在 `codex/account-deletion-integrated-candidate`、`ba2f7a84`，有未追蹤文件及檔案。另有 `665e648` 與 `ace0a8d` 的舊副本，均未切換、清理或覆蓋 |
| 設計分支 | `design/markit-mist-v3` 為 `f345b1c2ba284b2683edf51ad018fb92b7af96d8`，父提交即主線。相較 main 僅新增 FLOW.md、preview.html，Git blob 與包內 branch.json 相符，未合進產品 |
| 新工作樹 | 同一倉庫以 `git worktree add -b codex/markit-mist-v3 <本案>/work/markit main` 建立。路徑 `C:/Users/chean/Documents/Codex/2026-12-26/markit-v3-uiux-markit-v3-1/work/markit`。HEAD 仍在主線 SHA，五份文件位於 `docs/mist-v3/`，未提交。原型、測試輔助檔與輸出均在工作樹外 |
| GitHub CI | 精確 SHA 的 [Web launch quality gates](https://github.com/KL-4ndroid/markit/actions/runs/51946874398) 成功，[MUX mobile browser fixture](https://github.com/KL-4ndroid/markit/actions/runs/51946874404) 失敗。未觸發重跑，未檢查或變更部署，無上線結論 |

**開工規範。** 已核對 `AGENTS.md`、跨平台守則、MUX 計畫目前優先段落及最新紀錄、Jakub UIUX 指南與本地技能、FDR 計畫、Design System 2、`DESIGN.md`、VI 與現行 token、訂閱索引相關部分及 DBR 治理界線。舊 FDR 限定當次只換主題，DESIGN 提到選三案。本次已指定 V3，視為方向決定，不重啟其他試作。仍保留平台、主題、無障礙、訂閱及安全門檻。沿用 V2.4.1 文字匯入驗收，未新增 Capacitor、原生專案或外部路由。既有 DBR 治理與刪帳風險不因本次審查解除。

## 測試總表

| 證據 | 實際結果 | 可以證明的範圍 |
|---|---|---|
| 包內 `baseline.mjs` 原樣重跑 | 51 項斷言、15 處程式定位，結果檔與原證據 SHA-256 相同 | 固定版產品純函式及部分提案函式。當中包括確認現有落差的斷言，不能讀成 51 項新版功能已通過 |
| 交付 HTML，以 Playwright 1.56.1 直接開啟 | Chromium 141.0.7390.37、WebKit 26.0 各完成 18 組、46 次抽查。頁面錯誤、HTTP 請求與掃描問題各 0。按引擎排序後與包內 JSON 完全一致 | 同一批合成情境在兩引擎跑，含插單、跨入口、失敗、離線示意、收攤及尺寸。未驗真登入、產品相機及雲端 |
| `scripts/test-files.txt` | 清單 524 項。核心選 100 檔、跨區再選 30 檔，130/130 都以結束碼 0 完成，沒有重複計數 | 沒有執行整份 manifest。含純函式、資料投影、合成儲存、元件及源碼斷言，不能以檔數推定端對端覆蓋 |
| 清單外補查 | 另跑 11 檔，9 過、2 失敗。合計 **141 檔中 139 過、2 失敗** | 保留兩個既有失敗，另有遠端 MUX 失敗。原型和下列探針不併入檔數 |
| 新增工作樹外探針 | 12 組時段與入口、9 組員工能力、3 種日期投影、2 個返回網址、5 組記憶體資料庫寫入及 3 組真實今日卡合成渲染 | 對照主線行為，揭露缺口。均未修改原始碼，未做伺服器授權或真機認證 |

### 為什麼不能說主線全綠

1. GitHub 工作 [160609716493 · step 28](https://github.com/KL-4ndroid/markit/actions/runs/51946874404/job/160609716493) 在 `Run real React home loading fixture` 編譯失敗。`scripts/mux-mobile-home-loading-browser.mjs:41` 的 db/hooks 替身缺 `recordInteraction`，而 `components/sales/InteractionButtons.tsx:7,84` 已匯入且呼叫。這是測試覆蓋中斷，不能從失敗推論正式首頁崩潰。
2. 逐一比對 Git 追蹤的 550 個 `tests/*.test.ts*` 檔，27 個不在預設清單。清單另含一個 `ui-copy-inventory.test.mjs`。未列入不等於沒有其他獨立執行管道。選 11 個與改版有關且可隔離的測試補跑。
3. `p5-4e-p5-7-role-ui.test.ts` 要求 OfflineBanner 在 RoleStatusBanner 之前，實際 `components/auth/AuthGuard.tsx:80–81` 相反。應驗同時出現時的可讀性、優先順序、離線限制及焦點，再決定原規格如何維護。
4. `p5-5-operator-interaction.test.ts` 比對固定解構字串及同一條 `!isFuture && canAddRevenue`。`StaffMarketDetailView.tsx:105` 已多讀 roleRefreshState。`DailyRevenueStats.tsx:267,357,367` 有最近可補日及分層條件。須分別測授權／拒絕、未來日、快捷補登和明細內補登。不把字串不符直接判成業務失效，不刪斷言。

## 實測一 · 主線場日與權限

時區 Asia/Taipei，日期為合成資料。表中「詳情」指場次時段及預設頁的產品函式，未登入點擊正式頁面。

| ID／測試時間 | 主線實際結果 | V3 要守住的條件 |
|---|---|---|
| N1 · 26 日 22:00–隔日 02:00，27 日 00:30 | 詳情 operating，營業日 26、可記帳。今日空，市集 ended | 兩邊都能回到 26 日的現場 |
| N2 · 連續兩晚，同時刻 | 詳情仍屬 26 日，市集 active 卻顯示 27 日 | 顯示真實所屬日，勿以手機日期覆蓋 |
| N3 · 27 日 00:20 開始，26 日 23:50 | 時段 early-window 允許確認早開，今日未列，清單列 27 日準備 | 讓有權者找得到下一場，未確認不可成交 |
| C1 · 26–27 日 13:00–18:00，26 日 16:00 已收 | 今日「查看今日回顧」，通用主理人 manage、員工 tasks，清單顯示下一日準備 | 用已收日期指定回顧，員工僅看授權內容 |
| C2、C3 · 26 日 20:00 與 27 日 15:00 | 先改成翌日 upcoming，今日變「查看開場準備」。翌日 15:00 正常營業 | 保留原日回顧，也不鎖後續日期 |
| A1–A5、A3-real | 同日兩場都列出。待繳與取消不可記，早開窗未確認不可記。正常略過資料 skipped＋cancelled 兩入口均隱藏、時段不可交易。另造不一致的 skipped＋paid，清單隱藏但時段函式單看仍可記 | 矛盾案例只用於防禦測試，不代表正常略過會產生該狀態。另補恢復單次的可發現入口 |
| 員工事件 | 有效快取的 manager 具基本編輯能力，送 operationPhase／operationSessionDate 至檢查函式得 staff_write_field_denied。Operator 與 viewer 不得編輯該項。Viewer 成交與互動皆被拒 | 不放寬白名單。確認 UI 與實際可寫動作相符 |
| 路由 | 傳入提案的 sessionDate 後，現行產生的 day-review 與商品返回網址仍只有 id、task、returnTo | 保留既有報告 reportDate，把查閱日、交易日、返回資訊分開 |

**真實元件的受限入口。** 以已編譯的 TodayMarketCard、OperatingInteractionPanel 和 InteractionButtons 在 Chromium 掛載，傳入營業場次、isStaff 與 canRecord，隔離方案來源、連結與事件寫入。免費主理人和員工受限情境都看到「快速收款」與三個互動鍵，點快速呼叫一次導航回呼、點互動觸發一次拒寫替身。員工情境還顯示「開始交易」。該元件沒有 viewer 角色輸入，測到的是受限 props 下的行為。沒有透過完整身分防護、沒有寫入正式資料，無法據此認定未授權交易成功。

## 實測二 · 真的走一次本機成交與回沖

以 Node 內的 fake-indexeddb 建立拋棄式資料庫，拒絕網路，模擬 27 日 00:30。每列不同測試場次，營業日應為 26 日。商品 800、庫存起始 5。走主線 `recordDealWithOptionalSalesPhotoEvidence` 和 Dexie 事件處理，互動用原 `recordInteraction`。這些是刻意獨立測試寫入層，沒有聲稱使用者已通過前端開攤或授權。

| 案例 | 實際入日統 | 補登 | 已售／庫存 | 收入／成交 | 刪除後 |
|---|---|---|---|---|---|
| 現有商品呼叫，不帶日期 | 27 日 | 否 | 1／4 | 800／1 | 0 元、庫存 5 |
| 商品內容中帶 dealDate=26，第二參數留空 | 26 日 | 否 | 1／4 | 800／1 | 0 元、庫存 5 |
| 第二個參數填 26 日 | 26 日 | **是** | 1／5 | 800／1 | 0 元、庫存 5 |
| 現有快速手動 880 | 27 日 | 否 | 0／5 | 880／1 | 0 元、庫存 5 |
| 互動 touch | 27 日 | 不適用 | 0／5 | 0／0 | 未測互動回沖 |

四組成交皆驗證未給刪除許可時拒絕、模擬主理人允許後回沖一次、重複刪除被拒。事件狀態皆為 local_only。資料重播、遠端授權、跨裝置及交易與照片共同故障仍須驗。第二列只證明現有本機路徑可行，未核准修改寫入或同步。

## 實測三 · 原型操作審查

- 實際開啟包內 HTML，完成「商品 2 件、卡／轉帳 → 快速 880、行動支付 → 回今日 → 市集 → 原單」。原型收入 4,640 → 5,520，商品維持 2 件／1,600，Esc 關閉核對面板後焦點回本單。包內測試再減一件成交至 6,320，示意庫存剩 4。
- 另存 15 個原型畫面，涵蓋入口、兩模式、成交、返回、收攤、次日準備、員工與唯讀。合成營業卡、狀態文字和未送出提示可支援 V3 層級。原型工具列、照片示意、預設數量、固定日期和時間、十位數限制不能作成正式規格。
- 從今日進快速後，焦點在 canvas，直接用實體鍵事件送入 880 仍為 0，原型鍵盤監聽要求焦點在 .direct 內。320×568、根字級 200% 的快速區可視 510px、內容 810px，需捲動。商品頁同條件為 510／628px。未判定付款不可達，須另驗短畫面、鍵盤、焦點及真實文字放大。
- 視覺抽查不涵蓋所有主題、對比組合、長資料、完整讀屏或動畫。原型使用示意帳款、員工記錄未寫進示範事件陣列，模擬離線僅改計數。`flow.mjs` 與 `Studio.jsx` 的演示身分和任務沒有產品權限語意。未重建供應商原始碼，未自行重驗全部上游來源或原型重建的逐位元一致性。

## 重跑與證據

**本次環境**　Windows、Git 2.49.0、Node 24.22.3、tsx 4.22.3、Playwright 1.56.1。所有自製測試輔助碼與套件僅置於工作樹外。初次找到的暫存 Playwright 缺檔，已在工作目錄獨立補齊。核心 100 檔首跑 65 過，其餘有缺少依賴問題。接入本機同版依賴後 98 過，兩檔因重複 React 實例失敗。把 Next 16.4.6 與 React 放到同一隔離依賴樹後原批次 100 全過。既有 Capacitor core 8.5.3 以 NODE_PATH 唯讀解析，未安裝原生套件。未調整產品斷言。報表只採最後完整批次，不把初次重試疊加。

隨附驗證包內 `evidence/` 有原型結果、補充量測、畫面、主線探針、測試逐檔狀態及清單差異，`replay/` 有獨立重跑腳本。詳見內附 README。重跑僅限可信的隔離工作目錄，先確認無正式環境檔、既有測試依賴及瀏覽器可用。包內相對路徑以 replay 為根，markit 是同版工作樹，package 是原 ZIP 解壓副本。在本案可直接以 work 為根。

~~~powershell
# 在工作樹外執行。MARKIT_PLAYWRIGHT 指向本機 Playwright 1.56.1。
$env:TZ = 'Asia/Taipei'
$env:MARKIT_PLAYWRIGHT = (Resolve-Path './node_modules/playwright').Path
Set-Location evidence
node ../qa-deps/baseline.mjs ../markit
node ../package/source/qa.cjs ../package/MARKIT-Mist-V3.html
Set-Location ..
node explore.cjs
node home.cjs
Set-Location markit
node ../final.cjs
node ../extra.cjs
node ../omitted.cjs
node ../node_modules/tsx/dist/cli.mjs ../probes.cjs
node ../node_modules/tsx/dist/cli.mjs ../local-writer.cjs
~~~

`omitted.cjs` 在這個基準會以失敗狀態退出，須保留。產品正式全套應另走 `scripts/run-tests.mjs`、獨立登入流程與 MUX 瀏覽器工作，不把這次抽測當完整 CI。

## 未完成與下一步

- [待確認] [開發計畫](DEVELOPMENT_PLAN.md) D1–D5。建議下一批 1A 只修復測試替身、補基準反例與核對未列入的測試，之後再接任務。
- [未執行] 產品程式修改、完整 CI、完整登入與後端授權、真實裝置離線重播、照片儲存、原生、完整可及性、資料庫和部署驗收。既有風險均未關閉。
- [後續紀錄格式] 每次追加日期、基準與分支、授權範圍、實際檔案、測試命令及結果、變更前後證據、未完成、風險 ID、退回方式與下一批。Phase 1–5 均未開始。

## Phase 1A（2026-12-27，本地隔離分支 codex/markit-mist-v3，基準 b99aee6）
- 修首頁瀏覽器替身：`scripts/mux-mobile-home-loading-browser.mjs` 補 rejecting `recordInteraction`（計 writeAttempts，R12）。
- 調查 2 失敗：皆舊源碼 regex 與現行結構不符（AuthGuard 橫幅順序、StaffMarketDetailView 解構新增欄位、DailyRevenueStats 巢狀條件），行為仍在；更新等價斷言後 7/7 與全 ok，未降低標準。兩檔註冊進 `scripts/test-files.txt`。
- 新增 `tests/mist-v3-phase1a-baseline.test.ts`：7 pass、3 XFAIL（R01 跨午夜今日缺席、R03 今日卡未以 canRecord 閘門互動、R05 雙模式共用 paymentMethod）。XFAIL 意外通過會使測試失敗，迫使後續翻正。
- 相關批次 7 檔全 exit 0（TZ=Asia/Taipei）。未跑全套 524 檔與雙引擎瀏覽器（本機無 Playwright 環境），列未驗。
- 未改產品功能、未 push/PR/合併/部署、未連正式 DB。

## Phase 1B（2026-12-27，主理人確認 D2–D5）
- 新增共用純函式 `lib/markets/workspace-resolver.ts`：sessionDate／zone（live/overview/manage、staff live/records/tasks、免費 arrangement）／task 白名單／disabledReason／safeReturn／viewDate 驗證。入口只傳任務，URL 不帶交易／授權。
- 今日清單納入跨午夜進行中場次（R01 翻正），item 帶 sessionDate。
- TodayMarketCard 快速收款與互動以 `isStaff || canRecord` 閘門（R03 翻正；員工權利不以主理人方案代判）。
- 返回白名單補 products；task 參數白名單化。
- 測試：1B 8 pass；1A 基線 9 pass／1 XFAIL（R05 留 2A）；相關 7 檔 PASS；tsc 無錯誤。未驗：全套、雙引擎瀏覽器、真機、捲動/焦點恢復實機。

## Phase 2A（2026-12-27，本地分支，未 push）
- 新增 `lib/sales/transaction-drafts.ts`：兩份草稿（quick/products 各自金額/品項/付款/備註/錯誤）、scope=使用者×品牌×場次×營業日×模式、單一提交控制器（雙擊/Enter 競爭拒絕、失敗保留、成功只清提交單）、偏好 key 與壞值 fallback quick。
- TransactionWorkspace 接線：付款 per-mode 獨立（R05 翻正）、成功只清該模式並寫偏好（失敗不重試交易）、beforeunload 關閉保護。面板 hidden 不卸載，查價回單保留。
- 測試：2A 6 pass（T01-T05/T09 邏輯層）；1A 基線 10 pass/0 XFAIL；1B 8 pass；tsc 無錯誤。未驗：全套、瀏覽器雙引擎、真機、子元件金額/品項草稿同步（仍在子元件內部）、偏好 user/brand/device 實際身分注入（目前 anon/default/this-device 佔位）。

## Phase 2B（2026-12-27，本地分支 codex/markit-mist-v3，未 push/部署）
- 新增 lib/sales/submission-controller.ts：單一提交鎖、未知結果鎖單以原 dealEventId 查證（無 ID 保持鎖定）、已知失敗可重試、時段/身分再驗、照片獨立重試、待同步標示、刪除回沖判定 shouldRestoreStock。
- R01 交易歸屬修正：resolveDealModeFlags 明示 isBackfill:false + sessionDate 為現場交易（扣庫存），明示 true 為補登，undefined+日期維持舊補登相容。補登呼叫端皆明示 true 已核對。
- TransactionWorkspace 跨模式 processing 鎖（提交中不可換模式）；deal-closed 回呼帶 dealEventId；成功標示「本機已記 · 待同步」。
- events.ts deal_deleted 改用 shouldRestoreStock（行為等價，僅原扣減有限庫存回補）。
- 測試：phase2b 8 pass（T06-T12/O01-O06 邏輯層）、deal-mode-flags、1A 10/0、1B 8、2A 6 全 pass，tsc 無錯誤。未驗：全套、瀏覽器/真機、IndexedDB 實寫回沖、離線重播、照片實機。

## Phase 3A（2026-12-27，本地分支 codex/markit-mist-v3，未 push/部署）
- 霧藍語意色：globals 新增 --mist-primary #4C6972 / --mist-soft #E7EFF1 / --mist-canvas #FAFAF8 / --mist-ink #253E43，tailwind mist-* 對映；元件不硬寫色碼，主題 inline 變數可覆寫。
- 今日卡 mist 表面、CTA「記一筆」、首頁不放錢；市集頁 mist canvas；記帳區「快速記帳/商品點單」分段、mist 選中態、aria-busy 接 sharedSubmissionController、收據 pendingSyncLabel；收據/待補照卡 mist 表面。
- 測試：phase3a 5 pass、1A 10/0、2B 8 pass、tsc 無錯誤；Tailwind 編譯產出 mist classes。
- 未驗：375/768/1280 截圖（本機無瀏覽器、登入牆）、全套、真機；next build webpack 型別檢查卡既有 sales-photo-evidence upload route（未觸及檔案），Turbopack 卡 worktree node_modules symlink 解析。

## Phase 3B（2026-12-27，本地分支，未 push/部署）
- 全站霧藍一致：japanese-app 改平面 mist-canvas/mist-ink（移除 radial 漸層）；分析/商品/地區/排程/員工/訂閱(免費)/關於/救援/加入頁根改 bg-mist-canvas；SettingsPageShell（更多/帳號/設定）與 PublicDocumentShell（支援/隱私/刪除）同步。回顧/管理沿詳情頁既有 mist 表面與 resolver zone。
- 逐角色：resolver zone 不變（主理人 live/overview/manage、員工 live/records/tasks、免費 arrangement），權限閘門未動，首頁不放錢。
- 功能對照 65 項去處：核心任務今日/市集/現場/記帳(3A)、回顧管理排程商品心得員工免費分析報表帳號設定支援(3B 霧藍化+既有入口保留)，未接回項維持舊入口，詳見報告。
- 測試：phase3b 4 pass、3A 5、1A 10/0。tsc 僅 .next 產生型別既有錯誤（未觸及檔案）。未驗：三寬度截圖、全套、真機、雙引擎。

## Phase 4（2026-12-27，本地分支，未 push/部署/正式 DB）
- 全清單 532 檔分批平行跑完：初跑 525 PASS／4 FAIL／3 BLOCKED（隔離登入 fixture）。4 FAIL 皆本次改版源碼斷言回歸，修復後逐檔 PASS：sales-checkout-photo-evidence-uiux、operating-market-workbench、atelier-visual-pilot 更新等價斷言（per-mode 付款/completeTransactionFor/pendingSyncLabel）；market-detail-static-route 修 task 白名單補 'pending photos'。修復後有效結果 529 PASS／0 FAIL／3 BLOCKED。
- 型別：tsc 18 錯誤全在 .next 產生型別（未觸及 route 匯出），產品碼 0 錯誤。
- 平台邊界：新增三純函式模組無 Capacitor/window/localStorage 直接存取。
- Build：build:mobile 卡 worktree node_modules symlink Turbopack 解析；webpack build 卡既有 .next route 型別（未觸及檔案）。皆 BLOCKED_ENV，非本次回歸，未宣稱 PASS。
- 隔離登入/斷線重播/多帳號/雙裝置/真機：BLOCKED（需 loopback fixture、裝置與帳號），未代填 PASS。
- 退版演練文件：見 Phase4 報告（停新提交→核對進行中單→保全草稿/待送/照片→退回 b99aee6 呈現→比對日計庫存；禁止清 IndexedDB/刪事件/倒帶 DB/自動重送）。未實際執行退版（本地未提交變更即退版單位，git stash/discard 需主理人授權）。

## Phase 5（2026-12-27）
- 逐場景證據彙整、瀏覽器驗收手冊、決策紀錄 D1–D5、整合部署前置清單完成，見 Phase5 報告。
- 未 push/PR/合併/部署；整合部署待主理人授權。


## 2026-12-27　V3 本機整合進度

已接工作區、記帳入口、角色與草稿生命週期、交易守衛、商品快篩、統計與設定。首次開發型別檢查的兩個錯誤已修正，集中檢查 TypeScript noEmit 退出碼 0。這個結果不含 Next 建置產生的型別。批次狀態保存在工作樹外的 runv3/results.json。

## 2026-12-27　單人續接存檔

以 PR #69 的 a1f3693d235ce4dcf032ca612d7d3ebe840285a0 為基準，隔離分支 codex/mist-v3-integration。僅在本機保存，未推送、合併或部署。未修改正式資料庫、資料結構、同步契約或訂閱規則。

- 今日與市集共用工作區，依角色與營業日開啟現場、回顧或管理。一般記帳入口沿用上次成功模式，舊連結仍可指定模式。待補照片與日期回顧保留正確目的地。
- 快速記帳與商品點單共用交易提交邏輯。兩種模式分開保留付款方式、金額或購物車與備註。成功成交才更新偏好。未完成單提供離開提醒，角色切換清除舊上下文。結果不明時先鎖單並查回原 ID。補傳照片不重扣庫存。
- 整理首頁、主理人與員工市集、商品、分析報表、更多、設定和導覽。商品待補貨篩選保留返回狀態。手機收款區將付款選項與按鈕放在一起，減少窄螢幕遮擋。

- 第一批共 544 項，535 通過、9 失敗。修正安裝與 API 測試環境、工作區與配色斷言、首頁載入等待和 WebKit 量測後，只複驗失敗項並補跑缺少的 14 組瀏覽器檢查。
- 累計紀錄 558 項皆通過，含 530 個一般測試檔、23 組行動瀏覽器腳本、3 項台北時區加測、型別及色票檢查。此為不同時間的結果彙整，未對存檔版本重跑全套。
- 獨立回環測試環境使用合成帳號，Stage1 共 7/7 通過，涵蓋清單剩餘的 3 個登入檔及 4 組同步／隔離檢查。清單共 533 個測試檔已覆蓋。臨時服務和網路已釋放。
- Web 和行動版建置退出碼均為 0。行動版以 https://mobile-api.invalid 作為佔位位址，只證明建置可完成。兩次建置均早於最後收款區排版調整。
- 本機元件在瀏覽器使用真實 IndexedDB，登入身分與導覽使用測試替身。375、768、1280px 模擬跨夜及跨入口插單。保留商品 1,600 元與刷卡方式，先行動支付 880 元，再回原單減為 800 元成交。兩筆不同 ID 合計 1,680 元，庫存 5 → 4，皆歸 12 月 26 日，狀態 local_only。
- 收款區最後調整後，375px Chromium 和 390px WebKit 測得付款選項未與按鈕重疊，插單資料一致。另複驗收款瀏覽器腳本、營業工作區與照片收款介面，共 3 項皆通過，與總表重疊，不另加總。

下一步依驗收清單集中補齊真機和授權測試環境的證據。

## 2026-12-28　正式版交易問題修復與隔離複驗

基準為 main 的 `06ffb8475639bed02eda64fe03221b53725f8f28`。本機分支 `codex/mist-v3-transaction-safety`。本輪不修改資料表、同步欄位、訂閱規則或正式資料，無提交、推送、合併與部署。

- A-01 至 A-03　交易送出前先記錄原 ID 與範圍。所有分頁以 events 的讀寫交易依序檢查本機復原標記。僅能取消尚未到達提交邊界的原 ID，之後的晚到寫入會回滾。找不到已進入提交階段的原單時仍保留鎖定。切場與查證回覆互相隔離。全站提示限原身分且須有權限，可在隔日核對。
- A-04 至 A-05、C-01　帳號與品牌的草稿歸屬跟隨記憶體儲存區，重掛載後仍能辨認切換。商品與快速金額使用安全整數與逐項驗算，保留既有零元商品。收款面板增加市集與營業日。未送出的草稿不持久化。
- B　現場成交在網路失敗時沿用仍有授權的原工作區身分。明確無登入、角色過期、身分或品牌不符時拒絕。異帳號及尚未歸屬的舊成交不自動改綁。雲端已有 ID 與 23505 衝突均須比對原單，資料不符就保留待送。
- Q08　互動取消依原始互動日與類型扣回，更新缺失市集停止寫入。相關同步事件與投影一併回滾，沒有回填歷史資料。
- 測試清單 535 個檔案，含 532 個一般測試與 3 個隔離登入測試。一般測試加 23 個手機瀏覽器腳本、3 個台北時區案例、型別與色碼檢查共 560 項。另有 7 組本機隔離驗證，已含 3 個隔離登入測試，不能再把 535 加總。不同修訂沿用不受影響的結果，非一次全綠。
- 手機相簿 WebKit 844px 橫向取消按鈕首輪未通過可達性檢查，原腳本未改，單跑通過，原因未確認。第二個分頁在另一頁核對後留下鎖定已重現並修正。新測試原先搜尋鎖定時已隱藏的購物車按鈕，改查可見的忙碌按鈕及商品分頁均停用，解鎖後仍須保留 1,600 元與刷卡方式。Chromium 及 WebKit 通過。
- 隔離登入與同步首輪 5/7。主動登出後重複清除快取導致異帳戶登入被拒。調整為主動登出只經一次保護流程，被動登出保留原帳號，登入等待前一個被動檢查。複驗成功換帳。FS03 首輪重試仍在同步中，單獨複驗成功，未放寬時限或更改游標規則，保留首次超時。兩次皆使用暫時本機服務及合成身分，測後釋放。
- 終止與還原測試使用真實瀏覽器 IndexedDB、合成身分及攔截網路。提交前重載可取消原單，提交後重載隔日核對僅一筆 800 元、庫存 5 → 4，原帳號以外無提示。兩分頁競爭只入帳一次。隸屬同頁、同裝置的情境沒有取代兩台真機。

最後兩項修正完成後，型別、登入快取保護、變更檔 ESLint、手機與網頁建置均通過。手機版使用無效測試 API 網域，25 個路由別名通過。未做正式部署或實機連線驗證。

下一階段若獲授權，依驗收清單集中補測付費站點及雙裝置。未收到正式放行前暫停新發行。

### 2026-12-28 離線補登與重連

- 先前候選版在離線補登後只能送出 0/2 筆。簡易、完整與附照片入口現在都會在建立時傳入操作者、品牌、市集、補登日及授權檢查。保留補登原有的歷史日期與不扣庫存規則。沒有改綁舊資料。
- 18 個相關測試檔、補登瀏覽器腳本與型別檢查共 20 項通過，變更檔 ESLint 通過。新增補登回歸測試後清單共 536 個檔案。
- Chromium 390 × 844 在隔離的本機 Auth、PostgREST、Postgres 與 IndexedDB 上執行真實補登視窗。斷網補登 500 元和 800 元，換帳號推送 0 筆，原帳號以同步服務送出原 ID 兩筆，重試 0 筆。伺服器讀回兩筆共 1,300 元，另一帳號讀回 0 筆。本機日計仍為 2 筆 1,300 元，庫存維持 10。測試帳號及資料皆為合成，未測實機背景喚醒。
- PR #71 首輪 ea148cc 的 Web 檢查停在手機補登按鈕舊斷言。保留原有送出中、金額與購物車限制，新增兩種模式必須檢查成交權限的斷言。另補查 7 個相關測試檔，均通過。產品程式碼未再變動。
- 同版以獨立 WebKit 375 × 812 登入本機測試帳號，從空事件表讀取指定兩個原始 ID，使用主理人重播服務連續套用兩次。兩次結果均與 Chromium 相同。此項只涵蓋指定事件，不含完整登入拉取排程或兩台實機。

### 2026-12-28　員工補登回覆中斷修復

- 修復前在隔離環境重現簡易補登 500 元（成本留空）與 510 元（成本 70 元）雲端已入帳，本機仍待送。唯讀對照證明員工端無法區分成本 0 與 70 元。
- 原單不可直接讀取時，員工簡易補登改經伺服器驗證身分、原建立者、品牌、市集、可見權限、方案與完整內容摘要。伺服器只核對本人提交的手動成本，無權、缺欄位或不相符都保留原單。回覆不含金額、成本、原始內容或摘要。已讀到不同內容、讀取報錯或撤權時不得改綁。
- 對照組與兩個失敗案例合批驗證。伺服器收單後切斷 3 次回覆，以相同 ID 重送。500、510 元簡易補登均恢復同步，880 元現場刷卡在正常拉取後恢復。重試前後伺服器均為 3 筆 1,890 元。錯誤成本、不同帳號、品牌、市集、額外欄位與撤權均未核准。使用臨時本機服務、合成 manager 帳號和實際路由處理函式，未測付費 Preview 或實機。
- 另補強多分頁逾時處理。寫入確認前重新核對 IndexedDB 原單，避免晚到的網路失敗改回已同步狀態。同步靜態檢查首輪要求直接寫入狀態，改為同時檢查呼叫端與共用函式內的原單比對及狀態限制，複驗通過。
- 最終本機檢查通過。17 個相關測試檔含新核對路由與異常回覆案例，另驗變更檔 ESLint、型別、Web 及行動版建置（25 個靜態路由別名）。測試清單現為 537 檔。本次沒有重跑整份清單，原 PR 的平台結果不代表修復分支。
