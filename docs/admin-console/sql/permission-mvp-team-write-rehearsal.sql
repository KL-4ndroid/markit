-- Permission MVP 1.1 transaction rehearsal. NOT production-installable.
BEGIN;
DO $guard$
BEGIN
  IF current_database()<>'admin_fixture_db' OR current_user<>'postgres'
     OR to_regnamespace('admin_fixture') IS NULL
     OR to_regclass('deletion_engine_private.approved_access') IS NOT NULL
     OR to_regprocedure('stallight_admin_private.authorize_pro_write(text,uuid,uuid,uuid,text,bigint)') IS NULL
  THEN RAISE EXCEPTION 'plan_v11_requires_disposable_rehearsal'; END IF;
END
$guard$;

-- Only the two existing write policies change. No additional product table ACLs.
ALTER POLICY stallight_admin_pro_insert_plan ON public.subscription_accounts
  WITH CHECK (plan_code IN ('pro','team') AND plan_source='admin' AND billing_status='none');
ALTER POLICY stallight_admin_pro_update_plan ON public.subscription_accounts
  USING ((plan_code='free' AND plan_source='free') OR (plan_code IN ('pro','team') AND plan_source='admin'))
  WITH CHECK (plan_code IN ('pro','team') AND plan_source='admin' AND billing_status='none');

GRANT stallight_admin_pro_executor TO postgres WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA stallight_admin_private TO stallight_admin_pro_executor;
CREATE TABLE stallight_admin_private.plan_previews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_session_id uuid NOT NULL REFERENCES stallight_admin_private.admin_sessions(id),
  owner_id uuid NOT NULL,
  target_plan text NOT NULL CHECK(target_plan IN ('free','pro','team')),
  before_plan text NOT NULL CHECK(before_plan IN ('free','pro','team')),
  -- NULL is permanent for a paid-tier admin grant, and no grant for Free.
  grant_until timestamptz,
  expected_version timestamptz,
  valid_until timestamptz NOT NULL,
  reason text NOT NULL CHECK(reason IN ('support_resolution','approved_exception')),
  CHECK(target_plan<>'free' OR grant_until IS NULL)
);
CREATE TABLE stallight_admin_private.plan_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  preview_id uuid UNIQUE NOT NULL REFERENCES stallight_admin_private.plan_previews(id),
  before_plan text NOT NULL CHECK(before_plan IN ('free','pro','team')),
  after_plan text NOT NULL CHECK(after_plan IN ('free','pro','team')),
  committed_at timestamptz NOT NULL
);
REVOKE ALL ON stallight_admin_private.plan_previews,stallight_admin_private.plan_receipts
  FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT,INSERT ON stallight_admin_private.plan_previews,stallight_admin_private.plan_receipts
  TO stallight_admin_pro_executor;

-- All v1.1 transitions deliberately require the already-issued platform capability.
-- Do not silently expand old exact-member grants from Pro-only to Team writes.
CREATE FUNCTION stallight_admin_private.authorize_plan_v11(p_digest text,p_subject uuid,p_provider uuid,
  p_owner uuid,p_target text,p_mfa_at bigint)
RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $fn$
DECLARE sid uuid;
BEGIN
  IF p_target IS NULL OR p_target NOT IN ('free','pro','team') THEN RETURN NULL; END IF;
  sid := stallight_admin_private.authorize_pro_write(p_digest,p_subject,p_provider,p_owner,
    CASE WHEN p_target='free' THEN 'revoke' ELSE 'grant' END,p_mfa_at);
  IF sid IS NULL THEN RETURN NULL; END IF;
  PERFORM 1 FROM stallight_admin_private.admin_sessions s
    JOIN stallight_admin_private.platform_member_grants g ON g.principal_id=s.principal_id
    WHERE s.id=sid AND g.capability='member.manage_platform' FOR SHARE OF g NOWAIT;
  RETURN CASE WHEN FOUND THEN sid ELSE NULL END;
END
$fn$;
ALTER FUNCTION stallight_admin_private.authorize_plan_v11(text,uuid,uuid,uuid,text,bigint) OWNER TO stallight_admin_pro_executor;
REVOKE ALL ON FUNCTION stallight_admin_private.authorize_plan_v11(text,uuid,uuid,uuid,text,bigint)
  FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION stallight_admin_private.preview_admin_plan(p_digest text,p_subject uuid,p_provider uuid,
  p_owner uuid,p_target text,p_mfa_at bigint,p_grant_until timestamptz,p_reason text)
RETURNS TABLE(preview_id uuid,before_plan text,after_plan text,grant_until timestamptz,valid_until timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='750ms' AS $fn$
DECLARE sid uuid; a record; prior text; n timestamptz := clock_timestamp();
BEGIN
  sid := stallight_admin_private.authorize_plan_v11(p_digest,p_subject,p_provider,p_owner,p_target,p_mfa_at);
  IF sid IS NULL OR p_reason IS NULL OR p_reason NOT IN ('support_resolution','approved_exception')
     OR (p_target='free' AND p_grant_until IS NOT NULL)
     OR (p_grant_until IS NOT NULL AND (NOT isfinite(p_grant_until) OR p_grant_until<=n OR p_grant_until>n+interval '8760 hours'))
     OR NOT stallight_admin_private.lock_pro_target(p_owner) THEN RETURN; END IF;
  SELECT owner_id,plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at,updated_at
    INTO a FROM public.subscription_accounts WHERE owner_id=p_owner;
  IF FOUND AND NOT (a.billing_status='none' AND
    ((a.plan_code='free' AND a.plan_source='free') OR
     (a.plan_code IN ('pro','team') AND a.plan_source='admin' AND a.entitlement_status IN ('active','inactive'))))
    THEN RETURN; END IF;
  prior := CASE WHEN a.plan_source='admin' AND a.entitlement_status='active'
    AND (a.entitlement_ends_at IS NULL OR a.entitlement_ends_at>=n) THEN a.plan_code ELSE 'free' END;
  -- An expired but still active admin row may be explicitly revoked.
  IF p_target='free' AND NOT coalesce(a.plan_source='admin' AND a.entitlement_status='active',false) THEN RETURN; END IF;
  RETURN QUERY INSERT INTO stallight_admin_private.plan_previews AS v
    (admin_session_id,owner_id,target_plan,before_plan,grant_until,expected_version,valid_until,reason)
    VALUES(sid,p_owner,p_target,prior,p_grant_until,a.updated_at,n+interval '5 minutes',p_reason)
    RETURNING v.id,v.before_plan,v.target_plan,v.grant_until,v.valid_until;
END
$fn$;

CREATE FUNCTION stallight_admin_private.confirm_admin_plan(p_digest text,p_subject uuid,p_provider uuid,
  p_preview uuid,p_mfa_at bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='750ms' AS $fn$
DECLARE v stallight_admin_private.plan_previews%ROWTYPE; a record; sid uuid; receipt uuid;
  prior text; n timestamptz;
BEGIN
  SELECT * INTO v FROM stallight_admin_private.plan_previews WHERE id=p_preview;
  IF NOT FOUND THEN RETURN NULL; END IF;
  sid := stallight_admin_private.authorize_plan_v11(p_digest,p_subject,p_provider,v.owner_id,v.target_plan,p_mfa_at);
  IF sid IS DISTINCT FROM v.admin_session_id OR NOT stallight_admin_private.lock_pro_target(v.owner_id) THEN RETURN NULL; END IF;
  SELECT id INTO receipt FROM stallight_admin_private.plan_receipts WHERE preview_id=v.id;
  IF FOUND THEN RETURN receipt; END IF;
  SELECT owner_id,plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at,updated_at
    INTO a FROM public.subscription_accounts WHERE owner_id=v.owner_id FOR UPDATE NOWAIT;
  n := clock_timestamp();
  IF v.valid_until<=n OR a.updated_at IS DISTINCT FROM v.expected_version
    OR (a.owner_id IS NOT NULL AND NOT (a.billing_status='none' AND
      ((a.plan_code='free' AND a.plan_source='free') OR
       (a.plan_code IN ('pro','team') AND a.plan_source='admin' AND a.entitlement_status IN ('active','inactive')))))
    OR stallight_admin_private.authorize_plan_v11(p_digest,p_subject,p_provider,v.owner_id,v.target_plan,p_mfa_at) IS DISTINCT FROM sid
    THEN RETURN NULL; END IF;
  prior := CASE WHEN a.plan_source='admin' AND a.entitlement_status='active'
    AND (a.entitlement_ends_at IS NULL OR a.entitlement_ends_at>=n) THEN a.plan_code ELSE 'free' END;
  IF prior IS DISTINCT FROM v.before_plan THEN RETURN NULL; END IF;
  IF v.target_plan IN ('pro','team') AND
      (v.grant_until IS NULL OR (isfinite(v.grant_until) AND v.grant_until>n AND v.grant_until<=n+interval '8760 hours')) THEN
    IF a.owner_id IS NULL THEN
      INSERT INTO public.subscription_accounts(owner_id,plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at)
        VALUES(v.owner_id,v.target_plan,'admin','none','active',v.grant_until) ON CONFLICT(owner_id) DO NOTHING;
    ELSE
      UPDATE public.subscription_accounts SET plan_code=v.target_plan,plan_source='admin',billing_status='none',
        entitlement_status='active',entitlement_ends_at=v.grant_until
        WHERE owner_id=v.owner_id AND updated_at=v.expected_version;
    END IF;
  ELSIF v.target_plan='free' AND a.plan_source='admin' AND a.entitlement_status='active' THEN
    UPDATE public.subscription_accounts SET entitlement_status='inactive'
      WHERE owner_id=v.owner_id AND updated_at=v.expected_version;
  ELSE RETURN NULL; END IF;
  IF NOT FOUND THEN RETURN NULL; END IF;
  -- Existing 088 product triggers suspend retained staff relationships when Team
  -- access is lost or renewed after expiry. Never delete staff relationships here.
  INSERT INTO stallight_admin_private.plan_receipts(preview_id,before_plan,after_plan,committed_at)
    VALUES(v.id,prior,v.target_plan,n) RETURNING id INTO receipt;
  RETURN receipt;
END
$fn$;

ALTER FUNCTION stallight_admin_private.preview_admin_plan(text,uuid,uuid,uuid,text,bigint,timestamptz,text) OWNER TO stallight_admin_pro_executor;
ALTER FUNCTION stallight_admin_private.confirm_admin_plan(text,uuid,uuid,uuid,bigint) OWNER TO stallight_admin_pro_executor;
REVOKE ALL ON FUNCTION stallight_admin_private.preview_admin_plan(text,uuid,uuid,uuid,text,bigint,timestamptz,text),
  stallight_admin_private.confirm_admin_plan(text,uuid,uuid,uuid,bigint) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION stallight_admin_private.preview_admin_plan(text,uuid,uuid,uuid,text,bigint,timestamptz,text),
  stallight_admin_private.confirm_admin_plan(text,uuid,uuid,uuid,bigint) TO stallight_admin_pro_api;
CREATE FUNCTION stallight_admin_private.read_admin_plan_audit(p_digest text,p_subject uuid,p_provider uuid,p_owner uuid)
RETURNS TABLE(receipt uuid,action text,reason text,before_plan text,after_plan text,occurred_at timestamptz,grant_until timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $fn$
 WITH authorized AS MATERIALIZED (
   SELECT FROM stallight_admin_private.current_admin_grants(p_digest,p_subject,p_provider) g
   WHERE (g.owner_id=p_owner AND g.capability='member.read_minimal')
      OR (g.owner_id IS NULL AND g.capability='member.manage_platform')
 ), ledger AS (
   SELECT r.id AS receipt,v.action,v.reason,r.before_plan,r.after_plan,r.committed_at AS occurred_at,v.grant_until
    FROM stallight_admin_private.pro_receipts r JOIN stallight_admin_private.pro_previews v ON v.id=r.preview_id
    WHERE v.owner_id=p_owner
   UNION ALL
   SELECT r.id,CASE WHEN v.target_plan='free' THEN 'revoke' ELSE 'grant' END,v.reason,r.before_plan,r.after_plan,r.committed_at,v.grant_until
    FROM stallight_admin_private.plan_receipts r JOIN stallight_admin_private.plan_previews v ON v.id=r.preview_id
    WHERE v.owner_id=p_owner
 )
 SELECT l.* FROM ledger l WHERE EXISTS(SELECT FROM authorized) ORDER BY l.occurred_at DESC,l.receipt LIMIT 20;
$fn$;
ALTER FUNCTION stallight_admin_private.read_admin_plan_audit(text,uuid,uuid,uuid) OWNER TO stallight_admin_pro_executor;
REVOKE ALL ON FUNCTION stallight_admin_private.read_admin_plan_audit(text,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION stallight_admin_private.read_admin_plan_audit(text,uuid,uuid,uuid) TO stallight_admin_pro_api;
REVOKE CREATE ON SCHEMA stallight_admin_private FROM stallight_admin_pro_executor;
REVOKE stallight_admin_pro_executor FROM postgres;

COMMIT;
