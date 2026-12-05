-- Exact member read candidate. No product writes, public endpoint or sample grants.
BEGIN;
DO $install$
BEGIN
  -- The deployed account-deletion engine pins the exact public access catalog.
  -- Do not install this package until its public ACL, RLS and trigger delta is reviewed.
  IF to_regclass('deletion_engine_private.approved_access') IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE='55000', MESSAGE='admin_install_requires_deletion_catalog_review';
  END IF;
  IF current_user <> 'postgres'
    OR to_regprocedure('stallight_admin_private.current_admin_grants(text,uuid,uuid)') IS NULL
    OR NOT EXISTS (SELECT FROM pg_class WHERE oid = 'public.profiles'::regclass AND relrowsecurity)
    OR NOT EXISTS (SELECT FROM pg_class WHERE oid = 'public.subscription_accounts'::regclass AND relrowsecurity) THEN
    RAISE EXCEPTION 'Admin exact member read preflight failed';
  END IF;
END
$install$;
CREATE ROLE stallight_admin_lookup_executor NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
GRANT stallight_admin_lookup_executor TO postgres WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA stallight_admin_private TO stallight_admin_lookup_executor;
CREATE ROLE stallight_admin_lookup_api NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
GRANT USAGE ON SCHEMA stallight_admin_private TO stallight_admin_lookup_executor, stallight_admin_lookup_api;
GRANT EXECUTE ON FUNCTION stallight_admin_private.current_admin_grants(text,uuid,uuid) TO stallight_admin_lookup_executor;
GRANT SELECT(id) ON public.profiles TO stallight_admin_lookup_executor;
GRANT EXECUTE ON FUNCTION public.read_subscription_account_for_actor(uuid,uuid) TO stallight_admin_lookup_executor;
CREATE POLICY stallight_admin_exact_read_profile ON public.profiles FOR SELECT TO stallight_admin_lookup_executor USING (true);

CREATE TABLE stallight_admin_private.member_lookup_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  principal_id uuid NOT NULL REFERENCES stallight_admin_private.admin_principals(id),
  owner_id uuid NOT NULL,
  outcome text NOT NULL CHECK(outcome IN ('found','not_found')),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
REVOKE ALL ON stallight_admin_private.member_lookup_audit FROM PUBLIC, anon, authenticated, service_role;
GRANT INSERT(principal_id,owner_id,outcome) ON stallight_admin_private.member_lookup_audit TO stallight_admin_lookup_executor;

CREATE FUNCTION stallight_admin_private.read_exact_admin_member(p_digest text,p_subject uuid,p_session uuid,p_owner uuid)
RETURNS TABLE(found boolean,plan_code text,plan_source text,billing_status text,entitlement_status text,
  entitlement_ends_at timestamptz,updated_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $fn$
  WITH authorized AS MATERIALIZED (
    SELECT DISTINCT g.principal_id
    FROM stallight_admin_private.current_admin_grants(p_digest,p_subject,p_session) g
    WHERE (g.owner_id=p_owner AND g.capability='member.read_minimal')
       OR (g.owner_id IS NULL AND g.capability='member.manage_platform')
  ), target AS MATERIALIZED (
    SELECT DISTINCT g.principal_id,p.id IS NOT NULL AS found,a.plan_code,a.plan_source,a.billing_status,
      a.entitlement_status,a.entitlement_ends_at,a.updated_at
    FROM authorized g LEFT JOIN public.profiles p ON p.id=p_owner
    LEFT JOIN LATERAL public.read_subscription_account_for_actor(p.id,p.id) a ON a.access_allowed AND a.account_exists
    WHERE p_owner IS NOT NULL
  ), audit AS (
    INSERT INTO stallight_admin_private.member_lookup_audit(principal_id,owner_id,outcome)
    SELECT t.principal_id,p_owner,CASE WHEN t.found THEN 'found' ELSE 'not_found' END FROM target t
  )
  SELECT t.found,t.plan_code,t.plan_source,t.billing_status,t.entitlement_status,t.entitlement_ends_at,t.updated_at
  FROM target t;
$fn$;
ALTER FUNCTION stallight_admin_private.read_exact_admin_member(text,uuid,uuid,uuid) OWNER TO stallight_admin_lookup_executor;
REVOKE ALL ON FUNCTION stallight_admin_private.read_exact_admin_member(text,uuid,uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION stallight_admin_private.read_exact_admin_member(text,uuid,uuid,uuid) TO stallight_admin_lookup_api;
REVOKE CREATE ON SCHEMA stallight_admin_private FROM stallight_admin_lookup_executor;
REVOKE stallight_admin_lookup_executor FROM postgres;
COMMIT;
