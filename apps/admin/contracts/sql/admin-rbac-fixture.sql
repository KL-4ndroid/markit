-- Disposable PostgreSQL 17 rehearsal only; not a migration or a bootstrap.
BEGIN;
CREATE ROLE fixture_rbac_reader NOLOGIN;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_rbac_reader;

-- Auth identity is distinct from the admin principal and conveys no role.
CREATE TABLE admin_fixture.admin_identity_links (
  principal_id uuid PRIMARY KEY REFERENCES admin_fixture.principals(id),
  provider_user_id uuid NOT NULL UNIQUE,
  linked_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  revoked_at timestamptz,
  CHECK (revoked_at IS NULL OR revoked_at >= linked_at)
);

-- Fixed catalog, matching the existing read-policy.mjs matrix exactly.
CREATE TABLE admin_fixture.admin_role_capabilities (
  role_name text NOT NULL CHECK (role_name IN ('super_admin','ops','finance','product','support','developer','analyst')),
  capability text NOT NULL,
  scope_kind text NOT NULL CHECK (scope_kind IN ('platform','account','owner','ticket')),
  PRIMARY KEY (role_name,capability,scope_kind)
);
INSERT INTO admin_fixture.admin_role_capabilities VALUES
  ('super_admin','admin.roles.read','platform'),
  ('super_admin','audit.read','platform'),
  ('super_admin','governance.read_status','platform'),
  ('ops','overview.read','platform'),
  ('ops','member.read_minimal','account'),
  ('ops','beta.read','platform'),
  ('ops','announcement.read','platform'),
  ('finance','billing.read_summary','owner'),
  ('finance','price.read','platform'),
  ('finance','cost.read_aggregate','platform'),
  ('product','overview.read','platform'),
  ('product','analytics.read_aggregate','platform'),
  ('product','beta.read','platform'),
  ('product','release.read','platform'),
  ('support','support.assigned','ticket'),
  ('support','member.read_minimal','account'),
  ('developer','health.read_sanitized','platform'),
  ('developer','release.read','platform'),
  ('analyst','overview.read','platform'),
  ('analyst','analytics.read_aggregate','platform'),
  ('analyst','cost.read_aggregate','platform');

CREATE TABLE admin_fixture.admin_role_assignments (
  id uuid PRIMARY KEY,
  principal_id uuid NOT NULL REFERENCES admin_fixture.principals(id),
  role_name text NOT NULL CHECK (role_name IN ('super_admin','ops','finance','product','support','developer','analyst')),
  granted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  revoked_at timestamptz,
  UNIQUE (id,role_name),
  CHECK (revoked_at IS NULL OR revoked_at >= granted_at)
);
CREATE UNIQUE INDEX one_active_assignment
  ON admin_fixture.admin_role_assignments(principal_id,role_name) WHERE revoked_at IS NULL;

-- Grants belong to an assignment instance, not just the principal or role name.
-- Reassigning a revoked role under a NEW id cannot revive its previous grants.
CREATE TABLE admin_fixture.admin_scope_grants (
  id uuid PRIMARY KEY,
  assignment_id uuid NOT NULL,
  role_name text NOT NULL,
  capability text NOT NULL,
  scope_kind text NOT NULL,
  scope_id text NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  revoked_at timestamptz,
  FOREIGN KEY (assignment_id,role_name) REFERENCES admin_fixture.admin_role_assignments(id,role_name),
  FOREIGN KEY (role_name,capability,scope_kind) REFERENCES admin_fixture.admin_role_capabilities(role_name,capability,scope_kind),
  CHECK ((scope_kind='platform' AND scope_id='') OR
    (scope_kind IN ('account','owner','ticket') AND scope_id ~ '^[A-Za-z0-9_-]{1,128}$' AND scope_id <> 'all')),
  CHECK (revoked_at IS NULL OR revoked_at >= granted_at)
);
CREATE UNIQUE INDEX one_active_scope_grant
  ON admin_fixture.admin_scope_grants(assignment_id,capability,scope_kind,scope_id) WHERE revoked_at IS NULL;

-- Reader has no role/grant administration, pending secrets, quota or product data.
ALTER TABLE admin_fixture.admin_identity_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_fixture.admin_role_capabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_fixture.admin_role_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_fixture.admin_scope_grants ENABLE ROW LEVEL SECURITY;
CREATE POLICY rbac_link_read ON admin_fixture.admin_identity_links FOR SELECT TO fixture_rbac_reader USING (true);
CREATE POLICY rbac_catalog_read ON admin_fixture.admin_role_capabilities FOR SELECT TO fixture_rbac_reader USING (true);
CREATE POLICY rbac_assignment_read ON admin_fixture.admin_role_assignments FOR SELECT TO fixture_rbac_reader USING (true);
CREATE POLICY rbac_grant_read ON admin_fixture.admin_scope_grants FOR SELECT TO fixture_rbac_reader USING (true);
CREATE POLICY rbac_principal_read ON admin_fixture.principals FOR SELECT TO fixture_rbac_reader USING (true);
CREATE POLICY rbac_session_read ON admin_fixture.admin_session_handles FOR SELECT TO fixture_rbac_reader USING (true);
GRANT SELECT ON admin_fixture.admin_identity_links, admin_fixture.admin_role_capabilities,
  admin_fixture.admin_role_assignments, admin_fixture.admin_scope_grants,
  admin_fixture.principals, admin_fixture.admin_session_handles TO fixture_rbac_reader;
COMMIT;
