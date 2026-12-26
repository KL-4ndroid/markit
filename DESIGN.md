# Markit 拾光日子 — Design System (DESIGN.md)

> 建立：2026-12-26。適用：手機優先 PWA／市集攤商記帳。技術棧：Next.js + React + Tailwind（既有，不更換）。
> 既有品牌 VI token 為唯一色彩來源：`app/globals.css`（CSS 變數）＋ `tailwind.config.ts`（rgb(var(--x)/<alpha>)）＋ `docs/brand/VI_DESIGN_TOKENS.md`。本文件補上版面規則，不取代 VI。

## 規範選擇（不混 6 套）
- **主：Apple HIG** — 手機優先、留白、視覺層級、44pt 觸控目標、安全區（safe-area），攤商現場單手快速操作。
- **主：Material Design 3** — 跨手機/平板/桌機響應式、8dp 間距格、字階（type scale）、狀態層（pressed/disabled）。
- **輔：IBM Carbon** — 僅借資訊密度原則：記帳列表/表格數字對齊、緊湊列高、資料層級；不引入 Carbon 元件或色票。
- 不採用 Fluent 2 / Atlassian / Ant Design：偏辦公協作與後台 SaaS，與攤商手機場景不符，避免多套間距/字階互相衝突。

## 網格與響應式
- 手機（<640px）：單欄，左右邊距 16px（px-4），卡片間距 12–16px。
- 平板（640–1024px）：邊距 24px，列表可 2 欄。
- 桌機（>1024px）：內容最大寬 1152px（max-w-6xl）置中，邊距 32px；資料呈現/分析優先（見 AGENTS.md）。
- 底部導覽與主要 CTA 須避開 safe-area（env(safe-area-inset-bottom)）。

## 間距（4px 基準，8px 常用）
只用 4 的倍數：4/8/12/16/20/24/32/40/48。元件內距 12–16、區塊間距 24–32、頁面上下 16–24。禁止任意值（如 13px、18px）除非對齊既有 VI 元件。

## 字號（對齊既有使用分布）
text-xs 12（輔助/標籤）、text-sm 14（內文主力，現有最常用）、text-base 16（重要內文/輸入，防 iOS 自動放大）、text-lg 18（小標）、text-xl 20、text-2xl 24（頁標）、text-3xl 30（大數字/金額重點）。金額與數字用 tabular-nums 對齊。行高：內文 1.5、標題 1.25。

## 配色
一律用既有 token：primary 霧藍 #607B82、secondary 暖木 #8C6D4C、background 米白 #FAFAF8、card 白、foreground 柔黑 #3A3A3A、muted-foreground #6B6B6B、danger/warn/info 與 status-good/warn/danger 語義色、atelier 柔色表面。禁止硬寫 hex；新色先加 CSS 變數＋Tailwind 對映＋VI 文件。文字對比 ≥ WCAG AA（4.5:1 內文、3:1 大字）。

## 圓角 / 陰影 / 觸控
圓角：control 16px（rounded-control）、card/dialog 24px（rounded-card），小元件 12px。陰影用 atelier 系列（shadow-atelier 等），不用生硬黑影。觸控目標 ≥44×44px（HIG），主要按鈕高 ≥48px；列表列高 ≥52px。

## 對齊與留白
左對齊為主，金額右對齊；同組元素間距一致、不同組以留白分組（不靠加框線）。一畫面一個主要 CTA；次要動作降為文字/描邊按鈕。骨架載入用既有 skeleton，不用全屏 spinner 擋內容。

## 元件原則（優先復用開源組件，不重複造輪子）
新元件先查成熟開源庫（Sonner 彈窗、cmdk 搜尋、Embla 輪播、dnd-kit 拖拽、DayPicker 日曆、TanStack Table 表格、Floating UI 浮層等），專案需要才安裝、依其 README；外觀套本文件 token，不引入第二套設計語言。

## 每次改頁面前後
前：讀本文件＋VI_DESIGN_TOKENS.md＋目標頁現況。後：實際渲染檢查 375px（手機）/768px（平板）/1280px（桌機），確認無溢出、觸控目標、對比、safe-area；截圖或實機證據才算完成。

## 設計參考工作流（2026-12-26 提取自 7 設計參考站，依 Markit 用途篩選）
改版/新頁面動工前：先從參考來源提出 3 種風格迥異的方案（版面/配色/字體/動畫方向）供選擇，選定後才實作；目的是避免泛用 AI 模板感，但 Markit 是記帳工具，質感來自留白/層級/一致性，不追求行銷站式炫技，核心頁（記帳/市集/商品/分析）效率與可讀性優先於裝飾。
參考來源對應用途（只取靈感與模式，不複製版面、不引入其設計語言）：
- Style：lounchpad.com（真實設計與其 DESIGN.md）— 查同類工具型產品的版面/字階/留白處理。
- Buttons/CTA：cta.gallery — 主 CTA、結帳/確認、訂閱升級按鈕的層級與文案模式；仍守一畫面一主 CTA。
- Animations：reactbits.dev — 微互動靈感（數字變化、列表進場、按壓回饋）；實作優先復用成熟開源組件並套 motion token，動畫須克制、可中斷、尊重 prefers-reduced-motion。
- Components：affectui.com — 元件外觀與狀態（hover/pressed/disabled/empty）參考；實作仍先查既有開源庫清單。
明確排除（不適用記帳 PWA 核心頁）：
- design.recordmee.com / 3d.recordmee.com 的 3D 與捲動特效：增加載入與操作負擔，與現場快速記帳衝突；僅未來行銷/介紹頁經核准才考慮。
- landingfolio.com 的 landing page 模式：Markit 無行銷落地頁需求，登入/歡迎頁只借簡潔層級，不做長捲動行銷版面。
動畫規則：時長與 easing 用 lib/design/design-tokens.ts 的 motion token（fast 120ms 回饋、base 200ms 轉場、slow 320ms 進場；ease-out 進場、ease-in 退場）；禁止彈跳/誇張位移用於記帳操作，金額數字變化可用短時長滾動但不得延遲操作。
