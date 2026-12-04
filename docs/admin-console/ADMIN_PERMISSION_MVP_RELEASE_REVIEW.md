# Permission MVP 發布審查

基準為 Draft PR #21。此輪交付隔離 Runtime 與部分正式 SQL 候選。這份審查仍有未完成項目，尚不能標記 RC1。

## A 軌 · 隔離 Runtime

合成帳號透過同一 HTTPS origin 的 `/admin` 帳密及 MFA 表單進入後台。表單經既有 Admin Auth transport、真實 Supabase SDK、固定私有查核與獨立、加密的持久 Session。每次取得工作階段時重新查核 provider 身分與因素，再讀目前儲存的精確帳號 grants。使用既有權益交易和產品權益判定。寫入前再重查當前 TOTP 綁定與五分鐘內的 MFA 證據。演練的表單狀態及預覽使用本機程序記憶體，會員資料和權益交易使用獨立 PostgreSQL。交易核心未修改。

| 驗收 | 結果 |
| --- | --- |
| 同源 HTTPS 表單、真實密碼、首次 MFA、獨立持久 Session | 通過 |
| 精確 UUID 查詢、CSRF、跨來源、範圍之外拒絕 | 通過 |
| Free → Pro → Team → Free，期限預覽與回條 | 通過 |
| 登出及以舊 Cookie 重放讀寫 | 通過 |
| 產品端合約及一次性 PostgreSQL 的生效、到期、撤銷 | 通過 |
| 實體瀏覽器以同一條真實登入路徑驗收 | 未完成。本次以 HTTP 測試驅動與瀏覽器相同的表單，驗證 HTTPS 和 Cookie 旗標。瀏覽器受信任的隔離 TLS 與鍵盤驗收仍待完成 |

隔離 GoTrue 使用 2.199.0、PostgreSQL 17.12、鎖定的 Supabase SDK 與限定在本機的 CA。此組裝只存在於 rehearsal；產品和 Admin 的正式入口繼續封閉。

## B 軌 · 正式 SQL 候選

**只供審查，勿安裝到正式環境。** 預設 gate 關閉且無 principal、grants 或有效 Session。下列順序以一個乾淨私有 Schema、PostgreSQL 17、已核對目標 Project Ref 及沒有名稱衝突為前提。每個 SQL 檔在單一交易內進行。

1. 唯讀確認 `postgres` 具有 Auth 觀察器的精確欄位權限，確認 `public.profiles` 與 `public.subscription_accounts` 的 RLS，確認 Data API allowlist 未暴露私有 Schema，並驗證託管 postgres 有建立與指派 NOLOGIN executor 函式所有權的能力。
2. 依序執行 observer、identity、member read 候選，維持 gate 關閉。之後讀回 ownership、執行權、登入成員資格及直接表存取拒絕。
3. 建立專用非特權 LOGIN，分別僅繼承 observer、session、quota 或 lookup 所需群組。驗證 INHERIT TRUE、SET FALSE、ADMIN FALSE，且沒有額外 role memberships。證明實際 LOGIN 無法查詢 Auth、Session 或產品表。使用伺服器端 TLS 驗證專案與資料庫。
4. 完整寫入包與 C 軌通過後才安排正式安裝審查。在正式後台尚未啟用時，核對本人既有 Auth UUID，建立獨立、預設停用的 principal，以及確切帳號的讀取、授予與撤銷 grants。首次 MFA 由本人完成。
5. 緊急停用時先封閉入口，再執行停用 SQL。SQL 以同一把鎖序列化簽發與停用，關閉 gate、停用 principals 和觀察器、清除 pending、撤銷既有 Session 並留下稽核。保留已生效的產品權益。復原需重新查核政策與 ACL，撤銷過的 Session 保持無效，登入需要新 Session。

| SQL 檔 | SHA-256 |
| --- | --- |
| `provider-observer-install-candidate.sql` | `265d90e56b794e226972df7406c8ccf78d61e5305ed8c251278c5dd7c6a17a79` |
| `permission-mvp-identity-install-candidate.sql` | `c8ee4cfa85bc1888cfb00145f6b0766f5d351b6a311bd5e43d439ba7dbc51c92` |
| `permission-mvp-member-read-candidate.sql` | `6090d954bfe9c807e8da99a4708c19226ad727511c2fb779a36afd00c964e11e` |
| `provider-observer-readback.sql` | `d33f08d36db2b4f29124042ebb159854a0b1549659042dfb3771c1f83fab5d80` |
| `permission-mvp-readback-candidate.sql` | `d36681db00749f39a5fe3f71a53695c385b8b48268886ee0377ab4f84464ff3a` |
| `permission-mvp-disable-candidate.sql` | `57f91bdf63db0e672fbe21f2e31c0ad4b77028af451d1c65c12fe4424a2c6d12` |
| `provider-observer-disable-candidate.sql` | `ff3cdd7474b18d6a098a78d8dc6b53a8a4022fdbdd4292a9ac5a8cb54938168f` |

正式寫入還缺少資料庫內可驗證的持久預覽、近期 MFA、精確授予／撤銷權與產品寫入協調。演練的 `deletion_clear` 和 `active_staff` 固定值沒有正式等價來源。正式查詢沿用產品既有的權益讀取函式，保留移轉 082 的有效測試覆蓋優先順序。移轉 088 已讓 Team 復原與方案觸發程序共用每個 owner 的鎖，但現行邀請及刪帳請求未證明參與同一界線。產品刪帳請求刻意沒有使用者外鍵。既有員工邀請可先讀 Team 權益，再寫員工關係。因此只鎖定 `subscription_accounts` 或查一次刪帳／員工表，不能保證兩邊的交易互斥。需先驗證產品寫入路徑可共用的鎖或等效的原子交易界線，再准許候選寫入。正式 Session 的查核與已驗證身分綁定應由可信 Runtime 呼叫。既有產品計費、價格、角色及同步通路不在本輪變更範圍。

### 環境變數候選

下列名稱是部署規格草案，尚無正式 route 讀取。每個 DB 連線使用獨立 LOGIN 與 TLS 驗證，憑證維持伺服器專用。不得把管理 API、postgres 或 service role 當作 Runtime 憑證。

| 環境變數 | 值及用途 |
| --- | --- |
| `ADMIN_ORIGIN` | 核准 HTTPS origin，Cookie 及 CSRF 固定使用 |
| `ADMIN_SUPABASE_ORIGIN` | 同一核准 project 的 HTTPS origin |
| `ADMIN_SUPABASE_PUBLISHABLE_KEY` | 該 project 的 publishable key |
| `ADMIN_ENROLLED_EMAIL`, `ADMIN_ENROLLED_USER_ID` | 指定既有 Auth 帳號的伺服器端身分，需另綁定有效 principal |
| `ADMIN_OBSERVER_DATABASE_URL`, `ADMIN_SESSION_DATABASE_URL`, `ADMIN_QUOTA_DATABASE_URL`, `ADMIN_LOOKUP_DATABASE_URL` | 對應四個操作角色的專用連線 |
| `ADMIN_PENDING_KEY`, `ADMIN_ACCESS_KEY`, `ADMIN_ACCESS_KEY_ID` | 分開產生的 32-byte 加密金鑰與 Access envelope 的金鑰版本 |
| 正式政策來源 | 等待 C 軌。端點、身分與金鑰規格需依供應商證據定案 |

## C 軌 · 外部依賴

保留現有 fail-closed。Dashboard 既有讀回和本機 Docker 設定僅用於各自的觀察。正式 runtime 需 Supabase 提供可驗證的有效 Session 政策或非輪替即時判定。等待期間維持拒絕，無需修改產品登入政策或使用臨時固定快照。
