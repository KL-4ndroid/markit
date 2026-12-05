-- Candidate for review. Run only after target, policy source and rollout approval.
BEGIN;
DO $guard$
BEGIN
  -- The deployed account-deletion engine pins the exact public access catalog.
  -- Do not install this package until its public ACL, RLS and trigger delta is reviewed.
  IF to_regclass('deletion_engine_private.approved_access') IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE='55000', MESSAGE='admin_install_requires_deletion_catalog_review';
  END IF;
  IF current_user <> 'postgres' OR NOT has_schema_privilege(current_user, 'auth', 'USAGE')
     OR row_security_active('auth.sessions'::regclass)
     OR row_security_active('auth.mfa_factors'::regclass) THEN
    RAISE EXCEPTION 'Provider observation installation preflight failed';
  END IF;
END
$guard$;
CREATE ROLE stallight_admin_observer NOLOGIN NOBYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
CREATE SCHEMA stallight_admin_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA stallight_admin_private FROM PUBLIC, anon, authenticated, service_role;

CREATE TABLE stallight_admin_private.provider_observation_subject (
  singleton boolean PRIMARY KEY CHECK (singleton),
  subject_id uuid NOT NULL,
  enabled boolean NOT NULL DEFAULT false
);
REVOKE ALL ON stallight_admin_private.provider_observation_subject FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION stallight_admin_private.observe_provider_session(p_subject uuid, p_session uuid)
RETURNS TABLE(user_id uuid, session_id uuid, assurance text, has_totp boolean, bound_totp boolean,
              created_at timestamptz, refreshed_at timestamptz, not_after timestamptz, has_verified_factor boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $observe$
  SELECT s.user_id, s.id, COALESCE(s.aal::text, 'aal1'),
    EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = s.user_id
      AND f.status = 'verified' AND f.factor_type = 'totp'),
    EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.id = s.factor_id AND f.user_id = s.user_id
      AND f.status = 'verified' AND f.factor_type = 'totp'),
    s.created_at, s.refreshed_at, s.not_after,
    EXISTS (SELECT 1 FROM auth.mfa_factors f WHERE f.user_id = s.user_id AND f.status = 'verified')
  FROM stallight_admin_private.provider_observation_subject configured
  JOIN auth.sessions s ON s.user_id = configured.subject_id
  WHERE configured.singleton AND configured.enabled
    AND configured.subject_id = p_subject AND s.id = p_session;
$observe$;
REVOKE ALL ON FUNCTION stallight_admin_private.observe_provider_session(uuid, uuid)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA stallight_admin_private TO stallight_admin_observer;
GRANT EXECUTE ON FUNCTION stallight_admin_private.observe_provider_session(uuid, uuid) TO stallight_admin_observer;
COMMIT;
