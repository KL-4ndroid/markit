# Admin permission MVP tracker

## 2026-12-04

Baseline `92326d6733940489f0dd2cddaa015e3e74e3e774`, PR #18 Draft. GitHub showed 4/4 successful jobs on this baseline, including the R4a final ACL matrix. The worktree uses the candidate branch `codex/admin-mvp-permissions`. The checked-out commit containing each entry identifies that candidate; the baseline CI does not attest to the candidate.

| Task | Status | Changes and evidence | Remaining |
|---|---|---|---|
| P0-00 baseline and scope | Complete | Checked archive checksums, source and CI, and created a separate worktree. Existing shell, Auth/MFA, RBAC, session, quota and audit remain available for reuse. | Compare original design files if supplied. |
| P0-01 R4b | Partial | Baseline CI verifies R4a catalog matrix and earlier fixed operation boundaries. The candidate retires the four legacy groups' explicit privileges after their behavioral tests and checks the resulting ACL in the final matrix. | Legacy ownership and defaults, remaining executor projections, new operation role isolation, real LOGIN and Data API rehearsal for the new surface. |
| P0-02 login | Blocked for live integration | Existing production auth and overview stay unavailable. | Authoritative provider session/TOTP/policy observation with least privilege, isolated SDK and runtime validation. |
| P0-03 search and diagnostics | Contract candidate | Exact account query with quota, existing scoped read policy, separate resolved-owner scope, canonical capability resolver, masked projection and audit. | Authoritative relationship/plan adapter, browser UI, persistent quota and audit ports, fault and integration evidence. |
| P0-04 grant and revoke | Contract candidate | Proposes canonical finite Pro/Team admin-source rows and inactive revocation. Confirmation binds the server-stored preview, exact principal/session, version and retry key, and reauthorizes before handing the change to the fixed operation. | Separate explicit write grants and durable authorization, preview/receipt storage, recent MFA, PostgreSQL implementation and rollback proof, audit/readback and browser acceptance. |
| P0-05 staging and release | Blocked | No release candidate, deployment or production authorization. | STG-01–10, policy approvals, isolated commercial hosting/cost, independent review, reviewed migration and separately authorized production release. |

## Contracts and follow-up

The read input is an exact canonical account UUID. The fixture contract does not define an email search or a general list. A verified platform admin must hold the existing `member.read_minimal` account grant for the input before the directory lookup and for the resolved owner before reading `subscription_accounts`. An unresolved relationship fails closed. A repository failure is distinct from an authorized, confirmed missing subscription row. No raw account identifiers appear in the returned diagnostic.

The grant/revoke planner accepts a typed intent and authoritative target state from the server. Confirmation recomputes it against locked data and requires recent MFA and exact-owner authorization through trusted transaction ports. It binds the operation to a server-stored preview with a candidate lifetime of at most five minutes. A version conflict, billing/promotion ownership, an unresolved deletion fence or unavailable staff dependency evidence denies the corresponding operation. The PostgreSQL adapter must enforce atomic effect/audit/receipt, preview expiry and unique actor key/consumed preview. Contract tests exercise the coordination with synthetic ports.

The next integration milestone is an authorized synthetic lookup over the isolated database and a fixed operation that persists the effect, receipt and audit atomically. Test timeouts, collisions, concurrent updates, direct database permissions and the product resolver against the database result. Keep the production routes unavailable.

Git deployment configuration excludes both the integration branch and this candidate branch from automatic Vercel deployments. This uses the existing branch-specific setting. The candidate branch is for GitHub Actions verification.

## 原站後台入口

擁有者核准在產品 Web 網站使用 `/admin`，經候選 PR 與驗收後納入正式分支。此決策暫停原先以獨立 Vercel 專案提供正式入口的方向。候選只加入封閉的 Web 路由，回傳 503、no-store 與禁止索引。該路由不載入產品 App shell、使用者工作階段或本機合成工具。原有獨立 Admin build 保留為隔離測試用。

正式啟用前需在相同 origin 威脅模型下重新審查產品腳本、跨頁請求與 service worker，證明管理員登入和產品工作階段分離、寫入需重新驗證、續期與撤銷符合既有閘門。產品現行 service worker 無 fetch 攔截，既有 PWA 測試仍必須通過。Web 組件隔離檢查只允許封閉的根入口，原生輸出仍排除後台，正式部署以 GitHub exact SHA 與 Vercel production branch 讀回為準。

首位管理員使用擁有者已指定的既有 Supabase Auth 帳號。正式授權以經確認的 Auth UUID 綁定獨立 Admin principal 與明確 grants。個人識別留在授權的管理介面。候選驗證現要求 AAL2 JWT 的已驗證 AMR 同時包含 password 與 TOTP，AAL1 仍可進入合法的首次綁定。此驗證仍依賴可信的即時 session、因素和政策來源。正式入口在該來源及相同 origin 授權驗收完成前繼續拒絕。

即時觀察現在分別要求帳號是否已有 TOTP，以及當前 session 是否仍綁定原本已驗證的 TOTP。當前 session 的 AAL 必須與已驗簽 claims 一致。隔離測試拒絕降級後的舊 AAL2 token 以及只剩另一個已驗證因素的情境。先前連線不包含目標專案，已使用列有目標的授權連線做唯讀 catalog 查核。正式 PostgreSQL 17.11 的 Auth catalog 有 session assurance、factor ID 與 factor 狀態欄位，Admin 私有 schema 尚未安裝。正式生效的 Auth 工作階段政策、授權後可用的最小權限查核介面及同源驗收仍待證明。

隔離 PostgreSQL 17.12 / GoTrue 2.199.0 / Supabase JS 2.106.1 以可信本機 TLS、合成身分與專用受限 LOGIN 驗收。受限 LOGIN 不能直接讀取 Auth 表或切換角色，只能呼叫固定觀察介面。真實密碼和 TOTP 通過，移除綁定因素或登出後舊 token 拒絕，未知政策及其他 session ID 拒絕。候選觀察合約評估已知期限，並拒絕未知及未支援政策。此驗收的政策來自受控本機啟動設定。正式兩個 Auth 表都由 `supabase_auth_admin` 擁有且啟用 RLS，讀回無既有 policies。隔離觀察 SQL 使用本地專用 RLS policies，正式相容性與授權需審查，禁止直接套用 fixture。

登入表單候選已接上固定 same-origin JSON client。未 hydration 時表單仍使用 POST，避免密碼或動態碼進入網址。頁面拒絕流程外的回應與任何 provider token。手動 TOTP 設定金鑰僅在使用者確認首次綁定後顯示。目前未掛載於正式或預覽路由。既有 MFA adapter 已在隔離真實 SDK 驗證密碼、首次綁定同意、挑戰、OTP 與當前 AAL2/TOTP 綁定。固定本地 600 秒 JWT 設定的測試通過。90 秒設定下，短 JWT 進入 SDK 的續期邊界時該流程拒絕；正式 JWT TTL 和續期行為仍待核對，不因此修改產品 Auth 設定。

## Permission MVP 交易演練

正式 Session 資料庫候選使用固定私有函式與參數化的 subject/session UUID。查無資料、資料重複、觀察無法比對或未知有效政策均拒絕。正式唯讀查核顯示現有連線不是 Auth 擁有者且無法代授 Auth schema USAGE。隔離用 Auth RLS 變更不能直接套用。正式核准前需確立供應商支援的窄讀路徑和有效政策來源。正式連線預計使用伺服器限定的資料庫連線資訊、獨立 pending 加密金鑰及已審查的 Supabase origin 與 publishable key。不得以 catalog 檢查帳號作為 runtime 連線。

### 正式安裝與停用順序

先驗收正式 Auth 政策來源、同源瀏覽器與真實獨立資料庫登入，再凍結正式 SQL 及回復 SQL 的 SHA-256。正式安裝先建立不暴露的私有 schema、角色與固定操作，保持 Web 關閉。安裝後讀回有效 ACL、Data API 拒絕及公開產品權限，才提出首位管理員綁定與啟用批准。發布後由本人完成首次 MFA，先驗收登入與退出，再對核准目標驗收寫入。

緊急停用先恢復 /admin 503 並關閉正式 Admin 執行介面，再撤銷後台工作階段與操作 grants。保留稽核、回條及既有產品權益。復原以最後通過驗收的程式及向前修復 SQL 為準，不重放舊 migration，也不讓已撤銷的 session 復活。

隔離 PostgreSQL 端到端測試改用候選登入組裝，包含既有加密 pending、quota 與持久 session 發行／撤銷。Supabase 工廠使用現有的有界 HTTPS fetch。正式端仍缺權威政策查核及經審查的持久化連線，沒有正式 fallback。

以 `6ead16dae9e3605014864792432d1aa213a9f88c` 為基準保存 loopback 交易驗收。使用 `node --import tsx --test apps/admin/rehearsal/member-mvp.test.mts` 驗收。Docker 專用的隔離 PostgreSQL 17 讀回授予期限，交易將權益與稽核回條一併寫入。無資料列時使用 insert-only，碰到另一來源已建立的資料列直接回報衝突。已有資料列則在鎖定後比對版本與來源再更新。合成期限為 1 至 30 天，正式期限仍待核准。演練使用本機合成身分，正式登入、正式會員資料源與寫入執行環境仍待接線。

Permission distribution document updated: yes. The staff permissions document describes the separation of platform grants and product roles. The subscription index links the new contracts. There is no browser or native runtime change in this batch.
