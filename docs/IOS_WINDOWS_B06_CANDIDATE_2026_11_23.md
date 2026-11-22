# B06 Windows 最終候選檢查與 Mac 交接

開始：2026-11-22；Windows 本機交付完成：2026-11-23，Asia/Taipei。基線 417036e；固定程式候選 **e525fd78e3fda0d4e389715e245ff1fc4a4f9aea**（56ce6ec 的工程修正及 e525fd7 的型別收尾）。文件／證據另行本機提交。本文件不代表已編譯 iOS、簽署、TestFlight 或正式付款／刪帳啟用；本批未推送或部署。

## 本批修正與界線

- 以全新、沒有 .env 的忽略目錄安裝 lockfile，不停掉使用者原有開發程序或搬動其 node_modules。正常 npm ci 執行並驗證既有 Auth 相容修補；Mac 依同一鎖檔安裝。
- Next／eslint-config-next 固定 16.4.6、nanoid 保持 5.x 並固定 5.1.16、Sharp 0.35.5、PostCSS 8.5.33；修補可相容範圍內的相依安全版本。Sharp 明列 production dependency，所有使用它的依賴統一到已審查版本。
- scoped xcode→uuid 11.1.1 override 保留 CJS 與 v4 API，修補 CLI 舊 uuid 相依；由實際 CLI 範本／私有 plugin 發現與冪等測試驗證。沒有升級 Capacitor 8.5.3、React 18.3.1 或 Auth SDK 2.106.1。
- Xcode 與生成的 CapApp-SPM 最低版本對齊 iOS 16.4，符合現有 Web runtime 與 StoreKit source 的需求；既有更高設定不降級。這是來源／範本驗證，真正 Swift／SPM 編譯留 Mac。
- Mac 生成與 unsigned preflight 共用公開 Supabase 設定防線；錯誤／secret／service_role key 或 fixture host 在打包前拒絕。仍須以實際環境驗證 CORS、登入與權益，不能把格式檢查當成連線成功。
- 價格、角色、資料保留、購買／刪帳 runtime、SQL 與遠端設定不改。12/1 之後的 E01 與 Apple E02 外部整合維持各自未完成狀態。

## 集中驗收

以 Node 24.22.3 的全新忽略目錄完成安裝與集中驗收；12 個本批來源／鎖檔與程式候選逐檔 SHA-256 一致。原工作樹的開發 server 與 node_modules 沒有停用或置換；後續要在原工作樹啟用這組套件，先結束既有 server，再執行 npm ci，勿把舊 node_modules 當作本批驗收環境。

| 項目 | 實際結果 |
| --- | --- |
| npm ci／Auth postinstall | 正常乾淨安裝通過，既有 Auth SDK 相容修補確認通過 |
| npm audit | production 與全部依賴均 0 findings；是本次安裝／通報時點結果 |
| 完整測試 manifest | **484／484 通過**；只跑一次全套，兩項建置型別收尾另做定向複驗 |
| ESLint | **0 errors／4 warnings**（1284 個檔案）；未降低規則或隱藏警告 |
| TypeScript | Web build 含根測試型別通過；mobile 與 staff-typed-client 專用設定通過 |
| Web production build | Next 16.4.6 建置通過；合成公開設定、無真實服務 key |
| Web 本機發布 smoke | 固定 e525fd7：測試／救援路由與 dev API 正確拒絕，PWA 9 個圖檔／SW／manifest、公開草案說明 4 路由通過 |
| Mobile API build | --require-api-base 通過；325 檔、19.63 MiB；資產邊界通過，generic static smoke 11 項通過 |
| 真本機登入與讀回 | 正式 mobile bundle → 一次性 GoTrue／PostgREST／既有 handler → 市集畫面；320／400 CSS px、詳情與明確返回通過；清單有自己的場次，沒有其他品牌場次 |
| 權益與資料回應 | account-capabilities OPTIONS 204／GET 200、financial-review RPC 200，重試後顯示高階工作台；未觀察到 hydration／React render error |
| 候選指紋與發布矩陣 | 096 候選／migration／097 compatibility 三包 check 通過；launch／manual checklist 通過，原生外部 gate 不變 |
| Mac 前置 | sourceReady=true；Windows 正確回報 macos_required、原生專案／最終公開設定未提供，並拒絕生成；沒有把預期阻擋列為原生編譯成功 |

[機器證據](evidence/ios-windows-b06-candidate-2026-11-23.json)保存來源 SHA-256、版本、數量、結果、非敏感 log 指紋與外部缺項。B01–B05 的 [基線](IOS_WINDOWS_B01_BASELINE_2026_11_19.md)、[刪帳](IOS_WINDOWS_B02_DELETION_COMPAT_2026_11_20.md)、[手機核心](IOS_WINDOWS_B03_MOBILE_CORE_2026_11_20.md)、[Apple 後端](IOS_WINDOWS_B04_APPLE_BACKEND_2026_11_20.md)、[購買體驗](IOS_WINDOWS_B05_PURCHASE_EXPERIENCE_2026_11_20.md)證據沿用，未重跑相同整合矩陣。

建置型別收尾：新增公開設定驗證器的 .d.cts 宣告；新版 Next AppRouterInstance 的測試 router 補 bfcacheId。二者皆已定向複驗，之後 Web／mobile 完整建置通過，不改產品操作規則。

本機瀏覽器限制：既有一次性 origin 的舊 refresh token 已失效，App 回登入後使用這輪新帳號；不宣稱乾淨 profile 的首次登入計時。只對固定 loopback API Fetch／XHR 以開發代理轉回同一 loopback HTTP，未繞過憑證警告或關閉 TLS 驗證，不能用來證明正式 TLS／ATS／原生 CORS。最初因代理讀取延後觸發方案未知，立即排空請求後按「重新確認」恢復；這是測試代理延遲，不當成正式效能缺陷或通過證據。驗收後代理、尺寸覆寫、測試分頁與一次性 Docker services／network 皆已移除。產出的 .invalid／loopback bundle 不可簽署或上架，Mac 必須用核定公開設定重新建置。

4 則 lint 警告：team 設定及員工狀態 monitor 既有的硬式內頁跳轉共 3 則（新版 Next 規則提示），financial-reading hook 的既有依賴提示 1 則。沒有新增產品頁面程式；後續若調整登出／員工撤權的全頁重設或該 hook，需連同帳號／權限與財務讀取範圍評估，不在本批純為消警告改變語意。React 18 將於 Next 17 移除支援的警告亦保留，本批維持已驗證 React 18。

已唯讀確認正式站 /api/health 回 200，release.commitSha 為 417036e，對應上次推送。Vercel connector 當前 scope 不能讀取該專案控制台，因此不宣稱讀過其建置日誌；公開健康與版本讀回僅證明舊版部署，不代表本批已發布。

## Mac／iPhone 驗收表

依 [Mac 命令與設定](IOS_MAC_HANDOFF_2026_10_20.md)開始。同一候選、同一組合成資料完成整批，不逐頁重建環境。記錄一次 commit／OS／Xcode／Node／環境名稱即可。

| 步驟 | 操作與可觀察結果 | 未通過時回報 |
| --- | --- | --- |
| 1 | npm ci → bootstrap check → prepare project → unsigned check／build → media／navigation check；無遠端 server.url、正確品牌與 16.4+ 最低版本 | 命令、錯誤碼、工具版本；不貼 key 或完整 build log |
| 2 | Simulator 冷開、首頁／市集／內頁、進入與返回、重開內頁；可互動而非只有 SSR 畫面 | 路徑、哪個按鈕、實際結果 |
| 3 | iPhone 簽署安裝後，登入／離線草稿／重連／切帳號／鎖機／重開；舊草稿不能送到新帳號 | owner／staff 角色別與步驟，不提供客戶資料 |
| 4 | 免費報名、錄取與繳費、設備與抽成條件；輕量成交／商品／單場回顧；高階比較／完整網頁報告 | 方案與場次狀態、應有／實際入口 |
| 5 | 拍照／選圖、HEIC／方向／大圖、取消與照片重試；PDF 下載／QuickLook／分享取消；確認返回與暫存清理 | 檔案類型、裝置／權限狀態、錯誤碼 |
| 6 | 兩台實機修改、背景／終止／重裝後 Keychain／待傳資料；到期降級／員工恢復依既定規則 | 使用時間與衝突回饋；不以瀏覽器模擬取代 |
| 7 | E02 到位後才啟用真 StoreKit 沙盒：購買／取消／pending／恢復／管理／續訂／到期／退款／撤銷；確認跨 Web 權益 | 商品／環境代稱與伺服器安全代碼，不提供 JWS／金鑰 |
| 8 | TestFlight 安裝、更新與重新開啟；實際支援的 iPhone／iPad 家族、品牌、隱私、審核帳號及原生截圖 | binary build number、可重現步驟 |

沒有 iPhone 可達連線時，先完成 Simulator；不把後面六項自動勾選。Apple 會員與簽署可在需要真機／TestFlight 時接上；unsigned Simulator build 不需要付款或正式商店商品。

## 集中人工／外部待辦

1. 選定並保留最終 Bundle ID；確認同一環境的 API、Web origin、Supabase 公開值。不要把範例 ID、.invalid 輸出或測試管理金鑰帶入 binary。
2. Apple Developer／App Store Connect 身分、App、四商品及群組、合約／稅務／銀行、API／通知及沙盒必要設定；秘密由安全設定管道處理。
3. Mac／Xcode 26+、可達的 iPhone、簽署與 TestFlight；確認首發是否含原生 iPad，未驗的家族不直接宣稱支援。
4. E01 依原定 2026-12-01 後，對 test_prg／專用 R2／受保護 Preview 做託管刪帳整合。B04 私有 billing binding／receipt 的保留與刪帳 fence／FK 需在正式 SQL／讀取啟用前一起審查。
5. 法務／供應商保留、隱私問卷、對外網址、聯絡人、review 帳號與真機截圖最後一次集中核定。客服可收信及沒有自行備份已確認，不重問。

實際 Apple 付款、不可逆正式刪除及公開上架仍依對應退出條件執行。Windows 準備完成不會讓這些狀態自動變成 ready。

## 安全更新來源

2026-11-22 以 npm registry／audit 對照實際鎖檔，並查閱維護者來源；安裝結果與稽核是當時證據，不能保證未來永遠沒有新通報。

- [Next.js 維護者安全修補範圍](https://github.com/vercel/next.js/security/advisories/GHSA-rhh4-g77r-r9qj)、[16.x 升級文件](https://nextjs.org/docs/app/guides/upgrading/version-16)。
- [Sharp 維護者安全通報](https://github.com/lovell/sharp/security/advisories/GHSA-wq5f-xc86-pv6w)、[0.35.5 更新紀錄](https://sharp.pixelplumbing.com/changelog/v0.35.5/)。
- [PostCSS 維護者安全通報](https://github.com/postcss/postcss/security/advisories/GHSA-fxqj-rqcc-2cmp)。
- [UUID 維護者修補版本與受影響 API](https://github.com/uuidjs/uuid/security/advisories/GHSA-w5hq-g745-h8pq)。

Apple server SDK 的 jsrsasign 依賴仍有上游停維護警告；本批沒有自行改寫驗章或替換 Apple SDK。沒有已知 audit finding 不等同沒有上游維護風險；正式 E02 仍核對官方 SDK／憑證／服務狀態。
