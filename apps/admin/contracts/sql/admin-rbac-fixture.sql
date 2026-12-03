-- Disposable PostgreSQL 17 rehearsal only; not a migration or a bootstrap.
BEGIN;
CREATE ROLE fixture_rbac_reader NOLOGIN;
CREATE ROLE fixture_rbac_read_executor NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE ROLE fixture_rbac_owner NOLOGIN NOINHERIT NOBYPASSRLS;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_rbac_reader,fixture_rbac_read_executor,fixture_rbac_owner;
ALTER DEFAULT PRIVILEGES FOR ROLE fixture_rbac_read_executor REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE fixture_rbac_owner REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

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
ALTER TABLE admin_fixture.admin_identity_links OWNER TO fixture_rbac_owner;
ALTER TABLE admin_fixture.admin_identity_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_fixture.admin_identity_links FORCE ROW LEVEL SECURITY;
REVOKE ALL ON admin_fixture.admin_identity_links FROM PUBLIC;
ALTER TABLE admin_fixture.admin_role_capabilities OWNER TO fixture_rbac_owner;
ALTER TABLE admin_fixture.admin_role_capabilities ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_fixture.admin_role_capabilities FORCE ROW LEVEL SECURITY;
REVOKE ALL ON admin_fixture.admin_role_capabilities FROM PUBLIC;
ALTER TABLE admin_fixture.admin_role_assignments OWNER TO fixture_rbac_owner;
ALTER TABLE admin_fixture.admin_role_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_fixture.admin_role_assignments FORCE ROW LEVEL SECURITY;
REVOKE ALL ON admin_fixture.admin_role_assignments FROM PUBLIC;
ALTER TABLE admin_fixture.admin_scope_grants OWNER TO fixture_rbac_owner;
ALTER TABLE admin_fixture.admin_scope_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_fixture.admin_scope_grants FORCE ROW LEVEL SECURITY;
REVOKE ALL ON admin_fixture.admin_scope_grants FROM PUBLIC;
CREATE POLICY rbac_link_read ON admin_fixture.admin_identity_links FOR SELECT TO fixture_rbac_read_executor USING (true);
CREATE POLICY rbac_catalog_read ON admin_fixture.admin_role_capabilities FOR SELECT TO fixture_rbac_read_executor USING (true);
CREATE POLICY rbac_assignment_read ON admin_fixture.admin_role_assignments FOR SELECT TO fixture_rbac_read_executor USING (true);
CREATE POLICY rbac_grant_read ON admin_fixture.admin_scope_grants FOR SELECT TO fixture_rbac_read_executor USING (true);
CREATE POLICY rbac_principal_read ON admin_fixture.principals FOR SELECT TO fixture_rbac_read_executor USING (true);
CREATE POLICY rbac_session_read ON admin_fixture.admin_session_handles FOR SELECT TO fixture_rbac_read_executor USING (true);
GRANT SELECT(principal_id,provider_user_id,linked_at,revoked_at) ON admin_fixture.admin_identity_links TO fixture_rbac_read_executor;
GRANT SELECT(role_name,capability,scope_kind) ON admin_fixture.admin_role_capabilities TO fixture_rbac_read_executor;
GRANT SELECT(id,principal_id,role_name,granted_at,revoked_at) ON admin_fixture.admin_role_assignments TO fixture_rbac_read_executor;
GRANT SELECT(assignment_id,role_name,capability,scope_kind,scope_id,granted_at,revoked_at) ON admin_fixture.admin_scope_grants TO fixture_rbac_read_executor;
GRANT SELECT(id,state) ON admin_fixture.principals TO fixture_rbac_read_executor;
GRANT SELECT(handle_digest,principal_id,provider_session_id,issued_at,last_seen_at,expires_at,revoked_at) ON admin_fixture.admin_session_handles TO fixture_rbac_read_executor;

-- Fixed scoped observation for an independently verified provider binding.
-- Keep the early rehearsal's historical unmanaged sessions; this is not a
-- production authentication or grant-administration endpoint.
CREATE FUNCTION admin_fixture.load_fixture_rbac(p_digest text,p_user uuid,p_provider uuid,p_exp_ms bigint)
RETURNS TABLE(principal_id uuid,provider_user_id uuid,provider_session_id uuid,
 issued_at timestamptz,last_seen_at timestamptz,checked_at timestamptz,expires_at timestamptz,roles jsonb,grants jsonb)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $rbac$
WITH eligible AS (
  SELECT p.id AS principal_id, l.provider_user_id, s.provider_session_id,
    s.issued_at, s.last_seen_at, statement_timestamp() AS checked_at,
    LEAST(s.expires_at,CASE WHEN $4 BETWEEN 0 AND 253402300799999 THEN to_timestamp($4::double precision/1000) ELSE NULL END) AS expires_at
  FROM admin_fixture.admin_session_handles s
  JOIN admin_fixture.principals p ON p.id=s.principal_id
  JOIN admin_fixture.admin_identity_links l ON l.principal_id=p.id
  WHERE $1 ~ '^[0-9a-f]{64}$' AND $4 BETWEEN 0 AND 253402300799999
    AND s.handle_digest=$1 AND l.provider_user_id=$2 AND s.provider_session_id=$3
    AND p.state='active' AND l.revoked_at IS NULL AND l.linked_at<=statement_timestamp()
    AND s.revoked_at IS NULL AND s.expires_at>statement_timestamp()
    AND s.last_seen_at>statement_timestamp()-interval '30 minutes'
    AND s.last_seen_at<=statement_timestamp()
    AND CASE WHEN $4 BETWEEN 0 AND 253402300799999 THEN to_timestamp($4::double precision/1000) ELSE NULL END>statement_timestamp()
), current_roles AS (
  SELECT a.id,a.role_name FROM admin_fixture.admin_role_assignments a
  JOIN eligible e ON e.principal_id=a.principal_id
  WHERE a.revoked_at IS NULL AND a.granted_at<=statement_timestamp()
), current_grants AS (
  SELECT DISTINCT g.capability, g.scope_kind, g.scope_id
  FROM admin_fixture.admin_scope_grants g
  JOIN current_roles a ON a.id=g.assignment_id AND a.role_name=g.role_name
  JOIN admin_fixture.admin_role_capabilities c ON c.role_name=g.role_name
    AND c.capability=g.capability AND c.scope_kind=g.scope_kind
  WHERE g.revoked_at IS NULL AND g.granted_at<=statement_timestamp()
)
SELECT e.*,
  COALESCE((SELECT jsonb_agg(role_name ORDER BY role_name) FROM current_roles),'[]'::jsonb) AS roles,
  COALESCE((SELECT jsonb_agg(jsonb_build_object('capability',capability,'scope',
    CASE WHEN scope_kind='platform' THEN jsonb_build_object('kind',scope_kind)
    ELSE jsonb_build_object('kind',scope_kind,'id',scope_id) END)
    ORDER BY capability,scope_kind,scope_id) FROM current_grants),'[]'::jsonb) AS grants
FROM eligible e;
$rbac$;
ALTER FUNCTION admin_fixture.load_fixture_rbac(text,uuid,uuid,bigint) OWNER TO fixture_rbac_read_executor;
REVOKE ALL ON FUNCTION admin_fixture.load_fixture_rbac(text,uuid,uuid,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION admin_fixture.load_fixture_rbac(text,uuid,uuid,bigint) TO fixture_rbac_reader;
COMMIT;
