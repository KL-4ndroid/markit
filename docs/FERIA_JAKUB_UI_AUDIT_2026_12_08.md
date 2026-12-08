# Féria｜Jakub’s Skills 全站 UI 第一輪分析

日期 2026-12-08（Asia/Taipei）。使用者要求暫停 MUX-05b-2，先全專案 UI 分析。只讀產品；本次只封存報告及計畫，不修改 UI、不啟動 MUX-05c-1、不合併或發布。

## Scope and coverage

- 正式 main `01bde80779703adcd40cc3a4f4dadd7a5e42ac90`；開發 PR #34 基準 `517c83ad63d5833a6159bcd4c424b5f3e87f85ef`（含 Skills；產品 1f49728）；固定 upstream 102958398bc713f27ac352d84c0d3efce0544e95。React 18、Next、Tailwind、Headless UI、CSS semantic tokens、Lucide。核對 AGENTS／MUX／JAKUB_UIUX_SKILLS、VI_DESIGN_TOKENS、2026-10-25 UIUX 優化與再評估、2026-08-12 remediation plan。歷史證據不視為現版實測。
- 28 app page.tsx 入口均讀取；235 個 components TSX 為樹清冊數，不宣稱逐檔完整審查。重點下鑽共用 shell、buttons、StateView、header、Welcome/Login、清單、主要成交 UI、詳情、心得、分析與結算。Demo、公開頁、工具入口做路由初審，獨立 admin/native 不在正式 Web 本輪深審範圍。
- 已載入 better-interface + 七 owning skills，以及 review format、accessibility focus/keyboard 與 layout adaptivity references；未執行 user-invoked scratch harness 或修改產品。Browser list_tabs 需要 originating browser context，無登入畫面，未驗實際渲染、OS 鍵盤、實機、完整角色/方案與所有狀態。第一輪全站入口盤點及部分共用元件 source review，不是完整全域 UI/UX certification。

| Domain | Evidence inspected | Result |
|---|---|---|
| Accessibility | Button, IconButton, globals.css 297–310/369–372, Welcome, navigation, checkout, ContextHelp | 已見基礎焦點、44px、zoom/motion guards；導航 hidden 和對比需處理；未驗 AT、真實焦點/zoom |
| Layout | AppChrome、WorkspacePageHeader、SettingsPageShell、清單、首頁、工作台、圖表/報表入口 | 主流程已分層，header 長標題與高字級待驗，固定 dock pending |
| Writing | 今日首頁、StateView、analytics error、團隊/資料/公開頁 | 局部錯誤回復、角色詞彙；保留資料可信度與操作安全提示 |
| Typography | CSS、summary、ProductCard、TopProductsCard、BasicProductRankingCard | 多處已有 tabular-nums；商品排行局部不足，截斷待觸控驗證 |
| Colors | VI 文件、live CSS token、Welcome、首頁、settings header | 主要實色白字計算合格，淡色文字 source contrast leads、VI 文件過時需對齊 |
| UI polish | 共用 Button/IconButton、卡片/標題、MarketListCard/ProductCard | 既有日系 Atelier 風格保留，陰影與 hover 的實際效果未驗 |
| Motion | globals.css global reduced-motion reset、button/card transitions | CSS 全域 gate 存在；觸控 hover、高頻動效待驗，不宣稱 reduced-motion regression；JS motion 未逐檔審查 |

## Findings and leads (rank by impact and reach)

分類：S = source 可確認；L = source risk lead/需實際驗證，不冒稱 WCAG fail。以下是第一輪合併清單，不是七領域完整 Approve。

| ID / priority | Domain / location | Before | After proposal / why |
|---|---|---|---|
| J01 HIGH 候選 L | Colors/accessibility: app/page.tsx:268; components/auth/WelcomeScreen.tsx:70–79; components/settings/SettingsPageShell.tsx:59; app/globals.css:17–30,105 | text-atelier-clay、text-muted-foreground/75、text-white/80 | 先量測實際渲染 pair；正常小字 4.5:1。RGB 理論示例：clay #D4A574 對 #FAFAF8 2.13:1、對白 2.23:1；muted #6B6B6B 75% 對 #FAFAF8 3.11:1；白 80% 對 header-secondary #8C6D4C 3.70:1。漸層/alpha 真實背景未驗。保留點綴色，改用合格 semantic ink 而非重設品牌色。 |
| J02 HIGH 候選 S/L | Accessibility/layout: components/navigation/AppBottomNavigationBar.tsx:56–59、components/AppChrome.tsx protected main、lib/navigation-store.ts | 正式版 hidden -bottom-24 translate-y-24，無 inert/aria-hidden；legacy 共用原因；固定 reserve | MUX-05 已有獨立 lease、React18 inert bridge、safe-area 候選；不重做/直接發布。正式 hidden focus/geometry 尚未實機，PR 14 profiles 尚未全通過；暫停。 |
| J03 MEDIUM S | Writing: app/analytics/page.tsx:127–128,581–586,630–632,645–646,668–669,691–692,705–706 | Error.message 直接傳 StateView description；各錯誤卡未配置局部 action | 已有 484 頂端「重新整理分析」，不是完全無 recovery。優先在失敗區塊提供安全的重試入口與明確說明（若確認重試適用）；技術詳情保留內部診斷，不修改計算或錯誤真相。 |
| J04 MEDIUM L | Layout: components/layout/WorkspacePageHeader.tsx:29–38; components/settings/SettingsPageShell.tsx:32–59 | header flex 左標題右 action；Workspace 左欄無 min-w-0，icon 未標 shrink-0 | 用現有 spacing、min-w-0 / flex-wrap、長中文/200% text 實測後決定 action reflow；不以固定高/hidden 掩蓋。 |
| J05 MEDIUM S/L | Typography: components/analytics/TopProductsCard.tsx:45,69,73,93,97; BasicProductRankingCard.tsx:23–27; app/markets/schedules/page.tsx:138 | 金額部分無 tabular-nums；商品名稱 truncate + title，固定安排名稱 truncate | 數字列統一 tabular-nums（已存在 utility）；實測手機可讀全名的路徑，若無可靠方式可換行或既有詳情，不能只靠 hover title。 |
| J06 MEDIUM S/L | Writing/accessibility: components/ui/StateView.tsx:5–41, app/analytics/page.tsx:581–586; app/markets/schedules/page.tsx:110–124 | 共用 StateView 只有 title/description/action，沒有狀態型別與 live announcement contract；不少 loading/error 由它渲染 | 先逐一查父層 live region，避免重複朗讀；建立 scoped loading/empty/error/permission variants、適切 role/status/action。未用 AT 測，不能斷言全部無公告。 |
| J07 MEDIUM S | Colors/consistency: docs/brand/VI_DESIGN_TOKENS.md 主色表 vs app/globals.css:17–31,100–112、tailwind.config.ts 頂部註解 | 舊文件 #6F8F86/#D9A66A/#F7F3EA，現行 CSS #607B82/#8C6D4C/#FAFAF8（較晚 Atelier/AA） | 以現行 token 為本，先同步規範及明確裝飾/語意 token 角色，不擅自換色。白字 primary 4.51、secondary 4.77、danger 4.52:1（理論實色）；非所有狀態都驗收。 |
| J08 LOW L | UI/motion: components/markets/MarketListCard.tsx:67; components/products/ProductCard.tsx:73; Button.tsx:51 | hover lift + shadow；全域 reduced-motion 已存在 | 確認 touch sticky hover、不同 elevation、頻繁操作是否必要；若重現，限 hover-capable 或移除位移，保留必要回饋。不是宣稱全站 motion 不合格。 |

## Route-group prioritization

- 首頁/今日：優先可讀狀態、主動作與待辦層級；已有今日場次語意與主卡，不回退十月修正。
- 市集/現場：新增→準備→現場收款/商品→回顧→管理；保留 04 已驗收與快捷、照片、權限、交易；下一輪重點看資訊密度/長標題及卡片一致性。
- 商品：現有搜尋、分類、44px 共用控制與數字對齊；清單/詳情返回及長名稱需要驗證，不變成本/庫存規則。
- 分析/縣市/結算：先資料可信度、狀態恢復，再長數字與圖表替代；DailyRevenueChart 已提供 table fallback，不重新列作缺失。
- 更多/設定/團隊/訂閱/復原：保留角色與方案邊界、確認/不可逆文案；再檢查詞彙、錯誤指引、狹窄布局。
- 登入/公開/支援/工具：保留 HF01 document scroll、V2.4.1 8/8；優先 legal link contrast、長字、鍵盤；Demo 只做隔離相容性回歸。

## Recommendation sequence (not implementation authorization)

A. 視覺及語意基礎：色彩/文字/spacing/elevation/status contracts，挑共享元件驗證 before/after。B. 今日/市集/商品工作流與 header/card 一致性。C. 現場/表單極端狀態（沿既有 MUX 安全），D. 分析/報表，E. 設定/登入/公開，F. 全站實機與差異驗收。不要以全面換色、換 framework 或新增動畫為前提；先針對已驗證問題逐批。
- MUX-05b-2 暫緩，不開始其 fixture 修正，保留 PR #34 完整現況與歷史驗收。若使用者後續同意實作新 UI 計畫，先確認分支基準/衝突，再決定與 MUX 重新排列，不混入未通過的導航候選發布。

## Verification / verdict

- Source read：28 route entries; targeted component and token source; no production transactions.
- RGB contrast 計算：sRGB alpha composite（假設背景）、WCAG relative luminance/contrast ratio；actual rendered color/gradient/hover not verified.
- PR #34 exact skills HEAD regular CI 47964412222 success, browser 47964412257 failure job 147134608240 same Demo selector line 73:184. Product HEAD 1f49728 Preview READY historically, not evidence of current UI completion. No new CI initiated manually or claims of latest deployment readiness.
- Browser unavailable (originating browser context); no fresh screenshot, screen reader, role/plan E2E, physical 320/200% verification. Historical synthetic tests and HF01 4/4 remain separate.
- Verdict: Block for new release (existing browser failure); full-site visual/accessibility verdict not issued because render evidence incomplete. This is source-level first round, not full seven-domain sign-off. No product implementation authorized in this round.
