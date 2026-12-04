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

GoTrue v2.199.0 將 `AllowLowAAL` 定義為可選的期間。若其值非零且該 session 的 AAL 低於帳號目前可達的最高 AAL，GoTrue 會在自建立起超過該期間後判定它失效。這會影響已綁定 TOTP 的帳號從 AAL1 進入 MFA 流程。官方公開 Management API 的 Auth config 回應規格未列出這個欄位。正式部署值仍未知，觀察器會拒絕未知值、舊快照和取樣錯誤。後台部署不應持有可讀取完整 Auth 設定的管理憑證。

- [GoTrue 設定](https://github.com/supabase/auth/blob/v2.199.0/internal/conf/configuration.go)
- [GoTrue 工作階段判定](https://github.com/supabase/auth/blob/v2.199.0/internal/models/sessions.go)
- [Management API Auth 設定規格](https://supabase.com/docs/reference/api/v1-get-auth-service-config)

1. 透過授權的 Dashboard 或 Management API 核對有效 JWT expiry、timebox、inactivity、single-session 及低 AAL 政策。管理 API 回傳可能含敏感設定，只取必要欄位。後台 runtime 需有可信政策來源，未知時維持拒絕。
2. 完成其餘正式持久化 adapters、獨立連線、會員查詢／交易 ACL、同源瀏覽器驗收與發布審查。此 SQL 只處理 provider observer。
3. 確認私有 schema 未列於 Data API、驗證實際 project ref，凍結核准的 SQL 與 checksum，再申請正式安裝。SQL 預設空白且無授權。安裝後先讀回 ACL，專用 LOGIN 僅繼承 observer 的操作權，不得切換成 owner，不使用 `postgres` 或 `service_role` 當 runtime。
4. 確認指定既有 Auth UUID 後，在管理介面用參數化 SQL 寫入固定 subject，另以核准 grants 建立獨立 Admin principal。預設停用，完成核准才同意啟用。UUID、登入憑證和加密金鑰不入 repo。本人在正式頁完成首次 MFA。
5. 停用時先關閉 /admin，按候選停用 SQL 停止 observer，再依核准的 runbook 撤銷 Admin sessions/grants。保留產品權益及稽核，復原不得復活已撤銷工作階段。
