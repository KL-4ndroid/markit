---
name: markit-design
description: Markit 拾光日子 UI 設計規範；開發或修改任何頁面/元件前使用。Apple HIG + Material 3 為主、Carbon 密度為輔，色彩用既有 VI token。
---
# Markit Design Skill
1. 改頁面前先讀根目錄 `DESIGN.md`、`docs/brand/VI_DESIGN_TOKENS.md`、`lib/design/design-tokens.ts`。
2. 色彩只用既有 CSS 變數/Tailwind token（primary 霧藍、secondary 暖木、米白底），禁止硬寫 hex；新色先補 token 三處（globals.css、tailwind.config.ts、VI 文件）。
3. 間距 4px 基準（4/8/12/16/20/24/32/40/48）；手機邊距 16、平板 24、桌機 32、內容最大寬 1152。
4. 字階 xs12/sm14/base16/lg18/xl20/2xl24/3xl30；金額 tabular-nums 右對齊；輸入字 ≥16 防 iOS 放大。
5. 觸控 ≥44px、主按鈕 ≥48px、列表列 ≥52px；底部避 safe-area；一畫面一主 CTA。
6. 圓角 control 16 / card·dialog 24；陰影用 atelier 系列。
7. 新元件優先復用成熟開源庫（Sonner/cmdk/Embla/dnd-kit/DayPicker/TanStack Table/Floating UI），需要才裝，不手寫重造、不引入第二套設計語言。
8. 完成後實際渲染檢查 375/768/1280 三寬度：溢出、對比 AA、觸控、safe-area；有證據才回報完成。
9. 改版/新頁面前先提 3 種風格迥異方案供選（參考 lounchpad 風格、cta.gallery CTA、reactbits 微互動、affectui 元件狀態），選定才實作；避免 AI 模板感，但記帳核心頁效率/可讀優先，不做 3D/捲動特效與 landing page 式版面（recordmee/landingfolio 明確排除於核心頁）。
10. 動畫用 design-tokens motion 常數（120/200/320ms、ease-out 進/ease-in 出），克制可中斷、尊重 prefers-reduced-motion，不延遲記帳操作。
