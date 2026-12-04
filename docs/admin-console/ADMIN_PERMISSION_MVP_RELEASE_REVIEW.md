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

2026-12-05 正式唯讀查核確認 PostgreSQL 17.11，postgres 有 CREATEROLE 與 BYPASSRLS，無 superuser。四張產品依賴表由 postgres 擁有且啟用 RLS，兩個 Team 觸發程序皆啟用，私有 Admin Schema 尚未安裝。候選安裝只在交易內授予 executor 所有權轉移所需的臨時成員資格及 Schema CREATE，提交前收回。

1. 依下列順序執行 4 份安裝 SQL，每份都在交易內。安裝預設 gate 關閉，沒有 principal、grants 或管理員 Session。
2. 執行 observer 與 MVP 讀回 SQL。比對函式 owner、`search_path`、RLS、執行與直接表 ACL，以及三個交易相關 trigger。建立專用 TLS LOGIN，分別只繼承一個 API 群組，使用 `INHERIT TRUE, SET FALSE, ADMIN FALSE`，再以實際登入驗證。
3. 發布審查通過後，獨立核對既有 Auth UUID、建立預設停用 principal，給已核准的精確會員讀／寫 grants。資格與 scope 由 SQL 固定配置。完整同源 Web 接線、C 軌處理及正式啟用另受許可。首次 MFA 由本人操作，驗證後以核准合成目標確認查詢、寫入、稽核及登出。
4. 緊急停用先使同源入口回到 503，執行完整停用 SQL。它關閉 gate、停用 principal 與 observer、清除待驗證登入、撤銷 Session 並保留稽核與既有權益。以舊 Cookie 驗證不可讀寫。
5. 復原前比對 SQL 及 ACL、重新驗證 C 軌、輪換受影響的連線與加密金鑰。經許可才恢復 observer 執行權和核准 principal。撤銷 Session 永不復活，登入重新核發。若須撤掉刪帳序列化 trigger，先維持 gate 關閉且撤銷 Pro API 寫入執行權，待所有 Admin 寫入交易結束後另經 DB 變更批准。重新啟用前必須重新安裝並驗證 trigger。

## SQL 指紋

| SQL | SHA-256 |
| --- | --- |
| `provider-observer-install-candidate.sql` | `265d90e56b794e226972df7406c8ccf78d61e5305ed8c251278c5dd7c6a17a79` |
| `permission-mvp-identity-install-candidate.sql` | `12fd1243593e1891c0e0edbda277a75f99986a8895d4365999a09507b2f00d0e` |
| `permission-mvp-member-read-candidate.sql` | `fd52bb765e0408bcd77c51c34af79de1e0b94a6f3d7357e70670d446ca55d208` |
| `permission-mvp-pro-write-candidate.sql` | `b99e7ea0f1dbdef676c88b16407e7fd29eaa7c40eed9a6b9f9e7d31554aa733d` |
| `provider-observer-readback.sql` | `d33f08d36db2b4f29124042ebb159854a0b1549659042dfb3771c1f83fab5d80` |
| `permission-mvp-readback-candidate.sql` | `7511c689c5efb0973e5c42c677e3bc51b51039b6e6f2ca2f0c1cb3cfbd27bc07` |
| `permission-mvp-disable-candidate.sql` | `79d0aafd4fc52e0c4cae319d73a60e8a6f2243e7c66f30d30ef5619f59e93863` |
| `provider-observer-disable-candidate.sql` | `ff3cdd7474b18d6a098a78d8dc6b53a8a4022fdbdd4292a9ac5a8cb54938168f` |

## 正式環境設定候選

變數名稱屬部署規格，正式入口與環境接線尚需發布許可。Auth 與資料庫連線驗證 TLS。Runtime 只讀伺服器變數，避免擴及產品或公開 bundle。

| 環境變數 | 用途 |
| --- | --- |
| `ADMIN_ORIGIN` | 核准 HTTPS origin |
| `ADMIN_SUPABASE_ORIGIN`, `ADMIN_SUPABASE_PUBLISHABLE_KEY` | 同一核准 project 的 Auth |
| `ADMIN_ENROLLED_EMAIL`, `ADMIN_ENROLLED_USER_ID` | 已核對的既有 Auth 帳號，需有獨立 principal |
| `ADMIN_OBSERVER_DATABASE_URL`, `ADMIN_SESSION_DATABASE_URL`, `ADMIN_QUOTA_DATABASE_URL` | 三個獨立 LOGIN，分別繼承 `stallight_admin_observer`、`stallight_admin_session_api`、`stallight_admin_quota_api` |
| `ADMIN_LOOKUP_DATABASE_URL`, `ADMIN_PRO_DATABASE_URL` | 獨立 LOGIN，分別繼承 `stallight_admin_lookup_api`、`stallight_admin_pro_api` |
| `ADMIN_PENDING_KEY`, `ADMIN_ACCESS_KEY`, `ADMIN_ACCESS_KEY_ID` | 獨立 32-byte pending/envelope key 與金鑰版本 |
| 正式政策來源 | 候選採同一 Supabase Auth project 的 refreshSession()，需完成 REL-01 驗收 |

## C 軌｜正式上線許可

保留查核失敗即拒絕。候選讓 Supabase 的 refreshSession() 判定有效政策，容器設定快照不接入正式 Runtime。正式資料庫安裝、配置與發布仍需批准。

## RELEASE 差異 · REL-01 與 REL-04

- REL-01 在隔離候選中，以同一 Supabase 實例的 SDK refreshSession() 對待驗證流程及後台請求取得政策判定，搭配簽章、固定 provider session ID、即時 TOTP 綁定與近期 MFA。Server-side refresh credential 的密文依 Session 及輪替世代綁定，DB 持久 claim 一次只交付給一個工作者。SDK 的重試不可再次送出已送過的 refresh token。拒絕、結果曖昧、輪替未提交或工作者失聯時，拒絕並撤銷或在 lease 到期後撤銷，已取得的憑證不重新使用。Admin 的絕對期限仍以簽發時設定為上限。登出及停用清除 Admin 密文並撤銷 Admin session，產品其他工作階段維持獨立。
- REL-04 增加明確的 member.manage_platform capability。它只允許固定會員查詢、稽核讀回、admin Pro 授予和撤銷。以精確 UUID 查詢任一符合條件的會員，無需預先逐戶設定 grants。既有具 owner 範圍的 grants 仍有效。平台 capability 由 DB 在讀／寫及確認時查核，禁止由瀏覽器、JWT 角色或產品角色宣告。刪帳、Team、測試覆寫、計費來源、並行及稽核交易限制仍依原來的固定操作判定。
- 首次配置由獲准的安裝者，於核對既有 Auth UUID 後建立預設停用的 Admin principal，並明確授予一次平台 capability。正式啟用後，日常查閱與 Pro 操作走後台。授權範圍撤回後，尚未確認的預覽會被拒絕。
- RELEASE 候選的瀏覽器與資料庫驗收使用合成資料與受限角色。正式站路由、正式憑證與啟用閘門仍需獨立接線、審查與批准。

[Supabase refreshSession](https://supabase.com/docs/reference/javascript/auth-refreshsession) · [Supabase Session 政策](https://supabase.com/docs/guides/auth/sessions)
