# Permission MVP 1.0 發布候選審查

Draft PR #21。本候選採 Free 與管理員授予的 Pro 之間切換。Team 查看仍可使用，Team 寫入排入 1.1，既有 Team 演練保留。

## RC-01｜瀏覽器與 TLS

使用 Playwright 1.64.1 Chromium、GoTrue 2.199.0、PostgreSQL 17.12 與真實 SDK。新容器的未信任瀏覽器先證明會拒絕憑證，再把專用 CA 匯入另一個臨時瀏覽器信任庫。全程保持 HTTPS 錯誤檢查，只允許測試瀏覽器經容器內的 loopback TCP relay 連到本機測試網站。測試使用合成憑證，不改使用者的 Windows CA 信任庫。

驗收範圍為同源 `/admin`、鍵盤登入與首次 TOTP、精確 UUID 查詢、預覽、Pro 授予與撤銷、稽核回條、Team 唯讀、登出與舊 Cookie 的讀寫拒絕。原 Team 寫入演練仍支援 Free → Pro → Team → Free。瀏覽器候選使用同一套正式候選 SQL、分開的專用 LOGIN 與持久預覽。產品部署入口維持 503。

## RC-02｜最小寫入

Free／Pro 限制使正式候選完全避開 Team 轉入、轉出、員工邀請與 Team 恢復規則的改寫。移轉 088 的原有 owner 鎖仍用於序列化方案與測試覆寫。候選拒絕既有 Team 列、任何有效測試覆寫、非 admin/free 來源及刪帳進行中的帳號。

刪帳原有交易缺少共用鎖。候選新增狹窄 trigger，在刪帳請求加入或改變作用中帳號／狀態時，與 Pro 確認以相同的 owner 限定交易鎖序列化。只改排序，沒有改刪帳允許條件、狀態轉換或產品資料。Admin 遇到競爭就拒絕。對版本不同、已過期或授權已撤回的寫入同樣拒絕。先讀完整權益列，讓 RLS 的 UPDATE 政策不會把 Team 誤判成缺列。實際 INSERT/UPDATE 仍受獨立的 Pro-only RLS 和版本條件約束。

持久預覽綁定 Admin Session、精確 owner、操作、原因、權益期限、版本與五分鐘確認期。確認需要相同的有效 Session、即時 provider/TOTP 證據及近期 MFA，再讀即時 grants。資料庫只接受五分鐘內的 MFA 時間，且由信任的伺服器 adapter 在查核後傳入。授予上限 30 天。效果與稽核回條同交易提交，並行僅成功一次，相同預覽重試可取回原回條。撤銷僅停用 admin Pro。

隔離 SQL 驗收使用移轉 063、071、082 的有效方案函式及 088 的鎖和 trigger。與核心無關的原生產品物件使用最小 fixture。已測試實際受限 LOGIN、過期預覽、近期 MFA 拒絕、範圍授權撤回、Team／覆寫拒絕、產品刪帳 RPC 持鎖與提交後拒絕、兩條同時寫入及稽核失敗回滾。

## RC-03｜安裝與權限讀回

**正式安裝需要獨立許可。** PostgreSQL 17 前提。核對目標專案、無角色／Schema 碰撞、Auth 執行角色欄位權限、移轉 063／071／082／088 的實際版本、兩個 Team 觸發程序、RLS、Data API 未暴露私有 Schema，以及託管 postgres 可建立執行角色及指派函式所有權。任何不符即停止。

2026-12-05 正式唯讀查核確認 PostgreSQL 17.11，postgres 有 CREATEROLE 與 BYPASSRLS，無 superuser。四張產品依賴表由 postgres 擁有且啟用 RLS，兩個 Team 觸發程序皆啟用。postgres 具有 observer 所需的全部欄位 SELECT，兩張 Auth 表的 RLS 對該角色皆不生效。私有 Admin Schema 與專用角色尚未安裝。候選安裝只在交易內授予 executor 所有權轉移所需的臨時成員資格及 Schema CREATE，提交前收回。

1. 正式使用下方 096／097 相容版的一份原子安裝 SQL。四份來源檔供審查與獨立演練。安裝預設 gate 關閉，沒有 principal、grants 或管理員 Session。
2. 執行 observer 與 MVP 讀回 SQL。比對函式 owner、`search_path`、RLS、執行與直接表 ACL，以及三個交易相關 trigger。建立專用 TLS LOGIN，分別只繼承一個 API 群組，使用 `INHERIT TRUE, SET FALSE, ADMIN FALSE`，再以實際登入驗證。
3. 發布審查通過後，獨立核對既有 Auth UUID、建立預設停用 principal，對已核准的首位經營者授予一次平台 capability `member.manage_platform`。資格與範圍由固定 SQL 檢查。正式啟用另受許可。首次 MFA 由本人操作，驗證後以核准合成目標確認查詢、寫入、稽核及登出。
4. 緊急停用先使同源入口回到 503，執行完整停用 SQL。它關閉 gate、停用 principal 與 observer、清除待驗證登入、撤銷 Session 並保留稽核與既有權益。以舊 Cookie 驗證不可讀寫。
5. 復原前比對 SQL 及 ACL、重新驗證受控 SDK 刷新及即時因素查核、輪換受影響的連線與加密金鑰。經許可才恢復 observer 執行權和核准 principal。撤銷 Session 永不復活，登入重新核發。緊急停止保留刪帳序列化 trigger 及核准目錄；其移除須另審查交易、權限及核准目錄的復原。

## SQL 指紋

| SQL | SHA-256 |
| --- | --- |
| `provider-observer-install-candidate.sql` | `ec316573b4c8e6b714bfa7099c571c2b867a6e5bcfb027ca3fef5344fbd5fca9` |
| `permission-mvp-identity-install-candidate.sql` | `403deaae7a3bf787e6ccd378168ecab5dc1d1b62133d397b3f90cac46cff6fa5` |
| `permission-mvp-member-read-candidate.sql` | `a2e2906e6dd6327ef3aaee698817f529376efe276d8e01e90c007ca2bab0361f` |
| `permission-mvp-pro-write-candidate.sql` | `b9a5bb1812c2c9ce8ba111f23bc2a916c64617f43c6d250d2c5a745dbc0e064b` |
| `provider-observer-readback.sql` | `d33f08d36db2b4f29124042ebb159854a0b1549659042dfb3771c1f83fab5d80` |
| `permission-mvp-readback-candidate.sql` | `7511c689c5efb0973e5c42c677e3bc51b51039b6e6f2ca2f0c1cb3cfbd27bc07` |
| `permission-mvp-disable-candidate.sql` | `79d0aafd4fc52e0c4cae319d73a60e8a6f2243e7c66f30d30ef5619f59e93863` |
| `provider-observer-disable-candidate.sql` | `ff3cdd7474b18d6a098a78d8dc6b53a8a4022fdbdd4292a9ac5a8cb54938168f` |

## 正式環境設定候選

正式入口預設關閉，本表為產品同源部署的伺服器設定。Auth 與資料庫連線驗證 TLS。Runtime 只讀伺服器變數，避免擴及產品或公開 bundle。

| 環境變數 | 用途 |
| --- | --- |
| `ADMIN_RUNTIME_ENABLED` | 缺省或 `0` 關閉，僅在核准後設定 `1`，另需 DB gate 啟用 |
| `ADMIN_ORIGIN` | 核准 HTTPS origin |
| `ADMIN_SUPABASE_ORIGIN`, `ADMIN_SUPABASE_PUBLISHABLE_KEY` | 同一核准 project 的 Auth |
| `ADMIN_ENROLLED_EMAIL`, `ADMIN_ENROLLED_USER_ID` | 已核對的既有 Auth 帳號，需有獨立 principal |
| `ADMIN_OBSERVER_DATABASE_URL`, `ADMIN_SESSION_DATABASE_URL`, `ADMIN_QUOTA_DATABASE_URL` | 三個獨立 LOGIN，分別繼承 `stallight_admin_observer`、`stallight_admin_session_api`、`stallight_admin_quota_api` |
| `ADMIN_LOOKUP_DATABASE_URL`, `ADMIN_PRO_DATABASE_URL` | 獨立 LOGIN，分別繼承 `stallight_admin_lookup_api`、`stallight_admin_pro_api` |
| `ADMIN_PENDING_KEY`, `ADMIN_ACCESS_KEY`, `ADMIN_CSRF_KEY`, `ADMIN_ACCESS_KEY_ID` | 三把不同的 32-byte base64url 金鑰，不含 padding。ACCESS_KEY_ID 為 envelope 金鑰版本，輪換會撤銷舊 Session |
| `ADMIN_DATABASE_CA_PEM` | 可選 CA PEM。保留 TLS 憑證及主機名驗證。五個 URL 不接受 query 參數，密碼使用 URL 編碼 |
| 正式政策來源 | 同一 Supabase Auth project 的 refreshSession() 與私有即時因素查核 |

## Supabase 工作階段查核

保留查核失敗即拒絕。候選讓 Supabase 的 refreshSession() 判定有效政策，容器設定快照不接入正式 Runtime。正式資料庫安裝、配置與發布仍需批准。

## RELEASE 差異 · REL-01 與 REL-04

- REL-01 在隔離候選中，以同一 Supabase 實例的 SDK refreshSession() 對待驗證流程及後台請求取得政策判定，搭配簽章、固定 provider session ID、即時 TOTP 綁定與近期 MFA。Server-side refresh credential 的密文依 Session 及輪替世代綁定，DB 持久 claim 一次只交付給一個工作者。SDK 的重試不可再次送出已送過的 refresh token。拒絕、結果曖昧、輪替未提交或工作者失聯時，拒絕並撤銷或在 lease 到期後撤銷，已取得的憑證不重新使用。Admin 的絕對期限仍以簽發時設定為上限。登出及停用清除 Admin 密文並撤銷 Admin session，產品其他工作階段維持獨立。
- REL-04 增加明確的 member.manage_platform capability。它只允許固定會員查詢、稽核讀回、admin Pro 授予和撤銷。以精確 UUID 查詢任一符合條件的會員，無需預先逐戶設定 grants。既有具 owner 範圍的 grants 仍有效。平台 capability 由 DB 在讀／寫及確認時查核，禁止由瀏覽器、JWT 角色或產品角色宣告。刪帳、Team、測試覆寫、計費來源、並行及稽核交易限制仍依原來的固定操作判定。
- 首次配置由獲准的安裝者，於核對既有 Auth UUID 後建立預設停用的 Admin principal，並明確授予一次平台 capability。正式啟用後，日常查閱與 Pro 操作走後台。授權範圍撤回後，尚未確認的預覽會被拒絕。
- RELEASE 候選的瀏覽器與資料庫驗收使用合成資料與受限角色。正式 SQL、正式憑證及啟用閘門仍需獨立批准。

[Supabase refreshSession](https://supabase.com/docs/reference/javascript/auth-refreshsession) · [Supabase Session 政策](https://supabase.com/docs/guides/auth/sessions)

## REL-02｜同源 Runtime 與發布核准

產品 Web 的唯一管理入口為 `/admin`。Node.js Route Handler 在伺服器端組裝既有 SDK、即時因素觀察器、Session、配額與固定資料庫操作。初次載入配置失敗、資料庫失聯、或 SQL gate 關閉時回傳 503。有有效 Session 才呈現會員查詢。寫入需要後台專用的近期 MFA、當前 RBAC 與一次性資料庫預覽，交易保護及產品判定規則沿用 RC1。Team 維持唯讀。

POST 必須來自配置的精確 HTTPS origin。原生 HTML 表單避免掛載產品 layout 或 client script；會員表單的 CSRF 值綁定 Session、動作及適用的會員／預覽。CSP 禁止載入腳本、嵌入及外部表單提交。管理 Cookie 使用 `__Host-`、Secure、HttpOnly、SameSite=Strict，產品 Cookie 不能授權後台。因為同源，產品來源的腳本和 Service Worker 仍屬於信任邊界，發布審查需確認 `/sw.js` 沒有代理或快取 `/admin`，以及 Web 靜態與 mobile 產物均未包含 Runtime。禁止以一個產品 Cookie 或 Supabase Cookie 同時登入兩端。

隔離驗收使用產品根目錄 Turbopack production build 及 Next production server。Chromium 以測試專用 CA 驗證 HTTPS，GoTrue SDK 與五個 LOGIN 實際接入 PostgreSQL。鍵盤完成首次 MFA、精確查詢、Pro 預覽、授予與撤銷、兩筆持久稽核回條、Team 唯讀、登出及舊 Cookie 拒絕。另驗證 SQL gate 停用回到 503、同源偽造與跨來源 POST 拒絕、產品 Cookie 保留，以及啟用既有 Service Worker 後離線無法載入管理頁。

正式主機目前回應 503。隔離驗收使用合成資料。正式 Vercel 環境變數、專用 LOGIN 連線、SQL 安裝與驗收測試帳號尚待核准。

### 096／097 與 Admin 同庫驗收

正式唯讀讀回顯示，096-v2 已安裝，刪帳 Runtime 關閉、處理中請求為 0，尚無 097 相容回條或 Admin Schema。既有 public 目錄差異對應 097 的 `owner_accessible_markets`、`project_market_registration_conditions()` 及事件 trigger。正式庫的兩個權益時間欄位預設為 `clock_timestamp()`。隔離資料庫的結構 fixture 補入這兩個已讀回的預設值。

重用既有 097 正式相容候選。它驗證 096 收據及確切 097 變更後，保留設備欄位及資料，恢復投影和本人視圖的凍結防護。既有歷史資料、Free 設備可見與財務欄位遮罩、其他品牌隔離、刪帳請求與取消均屬驗收範圍。 [097 相容設計及既有驗收](../IOS_WINDOWS_B02_DELETION_COMPAT_2026_11_20.md)

上次正式 097 嘗試由原本的完整目錄檢查拒絕，交易回滾且未留下回條。唯讀比對確認，正式 096 產生指紋時可見 extensions；在相同搜尋路徑只正規化已審查的 097 差異後，重現既有 096 指紋。修正版以 `pg_catalog,public,extensions` 核對正式 096 原指紋，097 寫入、回條、讀回與回復使用固定的 `public,pg_catalog`。既有資料與刪帳安全規則沿用原候選。正式安裝改用本表新 SHA-256，須另核准。

Admin 組合 SQL 綁定四份來源 SHA-256，並在同一交易比對 096／097 回條、隔離狀態與完整目錄。它在子交易中撤掉明列的 Admin 差異，核對完整 schema 指紋、public access contract 與欄位 ACL 全數回到原值，再回復該子交易並核發 Admin 收據。任何未列出的差異使整筆交易回滾。核准範圍為八條 RLS policy、固定的欄位與 RPC 權限、一條刪帳請求排序 trigger，以及 Pro NOLOGIN executor 對既有 `deletion_engine_private.assert_rpc(jsonb)` 所需的 USAGE/EXECUTE。安裝會檢查該 executor 對該 Schema 只有這個函式的執行權，無表或欄位權限。096 原有函式、條件與凍結資料維持原樣。

**隔離結果通過。** 以同一無網路 PostgreSQL 17 依序執行實際 096／097 和 Admin 安裝。以符合託管屬性的 `postgres`（CREATEROLE、BYPASSRLS、無 superuser）完成 Admin 安裝。比對所有合成 public/Auth 表的資料指紋，核對五個實際登入角色、RLS、跨連線刪帳請求持鎖、提交後照樣阻擋、一般會員 Free／Pro、Authenticated 出攤設備事件投影、另一品牌資料保留、停用及復原。舊登入仍撤銷，兩筆權益稽核保留，刪帳引擎維持關閉；097 直接回滾在 Admin 資料庫增量存在時拒絕。

離線重現命令，包含正式候選的生成檢查：

```powershell
node --import tsx scripts/prepare-permission-mvp-catalog.ts --check
node --import tsx scripts/verify-account-deletion-migration.ts --permission-mvp-isolated
```

| 正式變更檔 | SHA-256 |
| --- | --- |
| `097_deletion_compat_production.sql` | `1ebb9722ab25fd7af5fef6cb10157dab59b10c7fda9945307686a9f6bd7591af` |
| `097_deletion_compat_production_readback.sql` | `9986653d4cab80bc1b6fd4b9848da9aa3c72f2d6c055bdc18fb0db8a4764cc20` |
| `097_deletion_compat_production_rollback.sql` | `b7ffddc784a25ddcdf369d5ef0f1a0d62568ec1002ab1429b67be5e050ce9462` |
| `permission-mvp-install-with-deletion-candidate.sql` | `12c7b02cdb29878a2878be09751b96a438b5f8f9ffb6d059b69bd2b2161f54e0` |
| `permission-mvp-catalog-readback.sql` | `c2a78b210f59b54906e75ce87aac0a6734287d662f90aeefa834146b8d4ce155` |

Admin 交易內核對的 payload SHA-256 為 `423335be179dac94cf3b60603c315a7bc83918b03c59118870148f0cfaaeeedf`。

### 最終核准與操作順序

1. **097 變更許可。** 固定 Supabase production Management API 目標，重跑唯讀預檢，確認 096-v2、刪帳 Runtime 關閉、無凍結／處理中清理及 Preview grant。核對既有 097 相容安裝檔、checksum 及原有管理 transport 的目標證明。取得許可後只執行正式相容更新，執行 097 readback，再用 Admin catalog readback 確認 096、097、目錄、角色最小 Auth 讀取條件均匹配，Admin Schema 仍不存在。
2. **Admin SQL 安裝許可。** 驗證組合 SQL 和 payload 指紋，使用同一固定 Management API 路徑及新鮮 64 位十六進位 nonce，在單次已審查請求提交整份組合 SQL。session acknowledgements 為 `stallight.admin_install_project`（已核對的 project ref）、`stallight.admin_install_target`（固定 HTTPS Management API URL）、`stallight.admin_install_nonce` 與 `stallight.admin_install_payload`。這些值不能取代工具驗證實際目標。不要拆開執行四份來源 SQL。回應不明時先讀回，確認 Admin 收據、兩份刪帳清單及欄位 ACL，以及 Observer／MVP ACL；安裝後 Admin gate 為 false。
3. **合併與 Vercel 關閉狀態部署許可。** 核對待發布 SHA 與完整 CI，合併 Draft PR。維持 `ADMIN_RUNTIME_ENABLED=0`，核對 Production commit、`/admin` 503 與正常產品登入和網站。建立五個 TLS LOGIN 並驗證各自只繼承對應 API 群組、無 SET 或 ADMIN，具伺服器主機名驗證。確認 Data API 未暴露私有 Schema，填入後台專用 Vercel 伺服器設定。
4. **一次性管理員設定。** 私下核對既有 Auth UUID，建立停用的 principal 與 observer subject，授予一次 `member.manage_platform`。以正式 Runtime 可達的連線驗證最小權限；尚未取得啟用許可前維持兩個 Admin 閘門關閉。
5. **正式啟用及首次 MFA。** 在核准窗口啟用指定 principal、observer subject、DB gate 與 Vercel Runtime。由操作者輸入密碼並確認 MFA 綁定可能使同帳號其他工作階段登出，再親自綁定並輸入 OTP。用獲准測試帳號核對 Free→Pro、產品端生效、撤銷、稽核、登出與舊 Cookie 拒絕後才結案。刪帳 Runtime 全程維持關閉。
6. **停止及復原。** 執行兩份 Admin 停用 SQL 並將 Vercel 恢復為 0。核對舊 Session 拒絕及 503，保留產品資料、稽核、正式目錄與 096／097 回條。Admin 安裝失敗會整筆回滾。097 rollback 只用於尚未裝 Admin 的對應版本且須獨立批准；已裝 Admin 時不要直接執行，它會因目錄增量拒絕。復原採保留 SQL 的向前修復，核對組合 readback、角色和 observer，必要時輪換金鑰；經批准才能重啟，只核發新 Session。

[Supabase PostgreSQL 連線與 pooler](https://supabase.com/docs/guides/database/connecting-to-postgres)
