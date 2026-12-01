-- Disposable CI only, never a production migration.
BEGIN;
CREATE ROLE fixture_login_store NOLOGIN;
CREATE ROLE fixture_session_store NOLOGIN;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_login_store, fixture_session_store;
CREATE TABLE admin_fixture.pending_logins (
  handle_digest text PRIMARY KEY CHECK (handle_digest ~ '^[0-9a-f]{64}$'),
  expires_at_ms bigint NOT NULL,
  nonce text NOT NULL CHECK (length(nonce)=16),
  ciphertext text NOT NULL CHECK (length(ciphertext) BETWEEN 1 AND 64000),
  tag text NOT NULL CHECK (length(tag)=22)
);
CREATE INDEX pending_login_expiry ON admin_fixture.pending_logins(expires_at_ms);
ALTER TABLE admin_fixture.pending_logins ENABLE ROW LEVEL SECURITY;
CREATE POLICY pending_insert ON admin_fixture.pending_logins FOR INSERT TO fixture_login_store WITH CHECK (true);
CREATE POLICY pending_read ON admin_fixture.pending_logins FOR SELECT TO fixture_login_store USING (true);
CREATE POLICY pending_take ON admin_fixture.pending_logins FOR DELETE TO fixture_login_store USING (true);
GRANT SELECT, INSERT, DELETE ON admin_fixture.pending_logins TO fixture_login_store;
CREATE TABLE admin_fixture.admin_session_handles (
  handle_digest text PRIMARY KEY CHECK (handle_digest ~ '^[0-9a-f]{64}$'),
  principal_id uuid NOT NULL REFERENCES admin_fixture.principals(id),
  provider_session_id uuid NOT NULL,
  issued_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  CHECK (issued_at <= last_seen_at AND last_seen_at < expires_at),
  CHECK (expires_at > issued_at AND expires_at <= issued_at + interval '8 hours'),
  CHECK (revoked_at IS NULL OR revoked_at >= issued_at)
);
CREATE INDEX admin_session_expiry ON admin_fixture.admin_session_handles(expires_at);
ALTER TABLE admin_fixture.admin_session_handles ENABLE ROW LEVEL SECURITY;
CREATE POLICY session_store_principal_read ON admin_fixture.principals FOR SELECT TO fixture_session_store USING (true);
GRANT SELECT ON admin_fixture.principals TO fixture_session_store;
CREATE POLICY session_handle_read ON admin_fixture.admin_session_handles FOR SELECT TO fixture_session_store USING (true);
CREATE POLICY session_handle_insert ON admin_fixture.admin_session_handles FOR INSERT TO fixture_session_store WITH CHECK (true);
CREATE POLICY session_handle_update ON admin_fixture.admin_session_handles FOR UPDATE TO fixture_session_store USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON admin_fixture.admin_session_handles TO fixture_session_store;
GRANT UPDATE(last_seen_at, revoked_at) ON admin_fixture.admin_session_handles TO fixture_session_store;
COMMIT;
