# 正式 Session 查核的安裝審查

## 已證明的範圍

Supabase 2026-11-04 的官方作法允許 `postgres` 擁有的私有固定函式讀取必要 Auth 資料，runtime 只執行該函式。正式唯讀查核確認目前 `postgres` 可編譯及執行兩個精確欄位投影，兩張 Auth 表的 RLS 在該角色下均 inactive。本輪查核以恆假條件驗證權限，未讀取身分或工作階段資料列。正式 Auth schema、所有權、RLS 與政策均無變更。

- [官方指引](https://supabase.com/kb/troubleshooting/permission-errors-when-granting-custom-roles-access-to-the-auth-schema-9e32e7)
- `sql/provider-observer-install-candidate.sql` 建立未暴露的私有 schema、預設無授權的單一 subject 與固定查核。僅支援兩個 UUID 參數及有限投影。
- `sql/provider-observer-readback.sql` 檢查實際 owner、執行權限與直接讀取拒絕。
- `sql/provider-observer-disable-candidate.sql` 先停用 subject，再撤銷固定操作執行權。

## 正式安裝前的剩餘條件

2026-12-04 Dashboard 唯讀讀回正式專案。JWT 有效期為 3600 秒，timebox 與 inactivity 均為 0（never），single-session 關閉。refresh token 重用偵測開啟，允許重用區間為 10 秒。未儲存或變更任何設定。此為當次讀回。該頁未顯示低 AAL 政策，亦未提供供後台執行時查核的政策來源。

Session 候選上限為 60 分鐘與原始及重新驗證的 JWT 剩餘有效期三者最短值，閒置上限 30 分鐘。寫入近期 MFA 候選窗口為 5 分鐘，要求已驗簽的 TOTP AMR 時間、有效 JWT 和當前 session 綁定。完成登入後的 recheck 沿用 access-only envelope，沒有 refresh fallback；pending MFA 的 SDK renew 行為需單獨驗收。上述界線已有合約測試，正式 writer 串接與政策來源未完成。Dashboard 值不可替代執行時來源，亦不可因該頁未顯示低 AAL 而視為已停用。

GoTrue v2.199.0 將 `AllowLowAAL` 定義為可選的期間。若其值非零且該 session 的 AAL 低於帳號目前可達的最高 AAL，GoTrue 會在自建立起超過該期間後判定它失效。這會影響已綁定 TOTP 的帳號從 AAL1 進入 MFA 流程。官方公開 Management API 的 Auth config 回應規格未列出這個欄位。正式部署值仍未知，觀察器會拒絕需要低 AAL 政策卻無法確認其值的 AAL1 工作階段，也會拒絕過時快照和取樣錯誤。後台部署不應持有可讀取完整 Auth 設定的管理憑證。

- [GoTrue 設定](https://github.com/supabase/auth/blob/v2.199.0/internal/conf/configuration.go)
- [GoTrue 工作階段判定](https://github.com/supabase/auth/blob/v2.199.0/internal/models/sessions.go)
- [Management API Auth 設定規格](https://supabase.com/docs/reference/api/v1-get-auth-service-config)

1. 透過同一專案 Auth 的可信來源查核有效 JWT expiry、timebox、inactivity、single-session，以及低 AAL 規則適用時所需的期間。Management API 可能回傳敏感設定，須由獨立的受限服務過濾，不把管理憑證交給後台。
2. 完成其餘正式持久化 adapters、獨立連線、會員查詢／交易 ACL、同源瀏覽器驗收與發布審查。此 SQL 只處理 provider observer。
3. 確認私有 schema 未列於 Data API、驗證實際 project ref，凍結核准的 SQL 與 checksum，再申請正式安裝。SQL 預設空白且無授權。安裝後先讀回 ACL，專用 LOGIN 僅繼承 observer 的操作權，不得切換成 owner，不使用 `postgres` 或 `service_role` 當 runtime。
4. 確認指定既有 Auth UUID 後，在管理介面用參數化 SQL 寫入固定 subject，另以核准 grants 建立獨立 Admin principal。預設停用，完成核准才同意啟用。UUID、登入憑證和加密金鑰不入 repo。本人在正式頁完成首次 MFA。
5. 停用時先關閉 /admin，按候選停用 SQL 停止 observer，再依核准的 runbook 撤銷 Admin sessions/grants。保留產品權益及稽核，復原不得復活已撤銷工作階段。

## AAL1 與 AAL2 的驗收

固定查核只增加一個布林輸出，表示該帳號是否有任一已驗證因素。GoTrue v2.199.0 用它判定最高可達 AAL。即使已驗證因素是電話或 WebAuthn，AAL1 依然可能低於帳號可達的 AAL2。後台只接受目前 session 綁定的已驗證 TOTP 作為管理員 AAL2 證據，並要求已驗簽的密碼與 TOTP AMR。密碼流程與 pending 重查只接受 AAL1，且永遠不能發行 Admin session。

| 即時查核結果 | 低 AAL 規則 |
| --- | --- |
| AAL1，沒有任何已驗證因素 | 此規則不適用。只能進入待驗證流程 |
| AAL1，帳號至少有一項已驗證因素 | 確認規則已停用或候選 session 未達期限。規則未知、過期或缺失即拒絕 |
| AAL2，當前 session 綁定已驗證 TOTP | 此規則不適用。仍須通過其他政策、憑證及管理員授權檢查 |
| Session 缺失、不一致、因素移除或 AAL2 未綁定已驗證 TOTP | 拒絕 |

隔離 GoTrue 2.199.0、PostgreSQL 17.12 與真實 Supabase SDK 在本機 TLS 測試停用及開啟 30 秒兩種設定。已驗證因素存在時，新的 AAL1 僅可進入待驗證流程。將合成 session 的建立時間設為 31 秒前後，開啟設定的 GoTrue 拒絕刷新舊 AAL1，即使原 JWT 尚未到期且 getUser 成功。停用設定時仍可刷新。固定查核正確區分兩種結果，已綁定 TOTP 的 AAL2 在兩種設定下都有效。完整政策來源缺失會拒絕，即使 AAL2 也一樣。

其他政策一律需要當次查核的可信讀取。觀察器先取政策，再讀即時 session，整段最多 10 秒。拒絕查核開始前的時間戳、未來時間戳、時鐘倒退、缺值、無法支援的設定及查核超時。JWT 以簽章、簽發時間、到期時間及 Admin 上限判定。timebox 與 inactivity 必須有有效值與相對應的即時時間欄位。啟用 single-session 的情形尚未支援。隔離測試用實際讀取的 GoTrue 容器啟動配置，正式環境仍需證明政策來源可反映上線中 Auth 實例的有效設定。

## Supabase 支援問題與替代架構

請 Supabase 確認兩點。第一，託管 Auth 是否有專案限定、唯讀、足以判斷特定 session 是否通過有效 timebox、inactivity、single-session 和低 AAL 規則的非輪替介面。第二，若沒有，Management API 是否能提供已生效的政策值、配置生效時間或版本，以及低 AAL 的有效期間或停用狀態。需說明 JWT 尚有效但 session 已因政策失效時的行為，並確認適用資格與可用權限。

若提供有效配置來源，可使用獨立服務只投影必要欄位、專案身分及真實採樣時間，Admin Runtime 不持有管理憑證。若提供非輪替的 session 判定，優先接入該介面並保留固定資料庫 TOTP 綁定查核。若兩者都沒有，獨立 Admin 身分服務是備選，需另審查遷移、成本及緊急撤銷既有工作階段的能力。正式同源入口維持關閉。

## 正式審查清單

- 安裝前確認 project ref、Auth schema 讀權、無私有 schema 或角色碰撞、Data API 未暴露、最新 SQL 檔的 SHA-256，並凍結即時政策來源及許可設定。
- 設定來源與密鑰分開核對。後台使用固定 HTTPS Auth origin、publishable key、專用 TLS 資料庫連線、分開的 pending 與 access-envelope 加密金鑰，以及合格的政策來源。只在伺服器提供密鑰及資料庫連線。環境變數的確切名稱隨正式 Runtime 一起定案。
- 安裝後以專用帳號讀回私有函式與 ACL。預設 subject 停用。正式 principal 的最小 grants、首次 MFA 綁定、瀏覽器驗收及啟用依發布審查分開處理，先以核准測試目標驗收寫入與稽核。
- 緊急停用時封閉入口，撤回 observer 執行權、停用 principal 及撤銷 Admin sessions。保留有效產品權益、交易回條及稽核。回復先重新證明政策與 ACL，再重新授權及建立新 session。

這份清單的 SQL 只涵蓋 Auth 觀察器。正式 Admin Session、配額、會員查詢與權益交易的最小權限安裝包，以及登入到權益交易同一條瀏覽器路徑，仍須完成驗收。
