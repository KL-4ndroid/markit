-- Disabled-by-default Free / administrator Pro write candidate; review only.
BEGIN;
DO $preflight$
BEGIN
  -- The deployed account-deletion engine pins the exact public access catalog.
  -- Do not install this package until its public ACL, RLS and trigger delta is reviewed.
  IF to_regclass('deletion_engine_private.approved_access') IS NOT NULL THEN
    RAISE EXCEPTION USING ERRCODE='55000', MESSAGE='admin_install_requires_deletion_catalog_review';
  END IF;
  IF current_user <> 'postgres' OR to_regclass('stallight_admin_private.admin_sessions') IS NULL
     OR NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='public.subscription_accounts'::regclass
          AND tgname='sync_team_plan_staff_suspension' AND tgenabled IN ('O','A'))
     OR NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='public.subscription_write_guard_owners'::regclass
          AND tgname='sync_team_override_staff_suspension' AND tgenabled IN ('O','A')) THEN
    RAISE EXCEPTION 'Expected identity SQL and enabled product Team synchronization triggers';
  END IF;
END
$preflight$;

CREATE ROLE stallight_admin_pro_executor NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
GRANT stallight_admin_pro_executor TO postgres WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA stallight_admin_private TO stallight_admin_pro_executor;
CREATE ROLE stallight_admin_pro_api NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
GRANT USAGE ON SCHEMA stallight_admin_private TO stallight_admin_pro_executor, stallight_admin_pro_api;

CREATE TABLE stallight_admin_private.pro_previews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_session_id uuid NOT NULL REFERENCES stallight_admin_private.admin_sessions(id),
  owner_id uuid NOT NULL,
  action text NOT NULL CHECK(action IN ('grant','revoke')),
  grant_until timestamptz,
  expected_version timestamptz,
  valid_until timestamptz NOT NULL,
  reason text NOT NULL CHECK(reason IN ('support_resolution','approved_exception')),
  CHECK ((action='grant')=(grant_until IS NOT NULL))
);
CREATE TABLE stallight_admin_private.pro_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  preview_id uuid UNIQUE NOT NULL REFERENCES stallight_admin_private.pro_previews(id),
  before_plan text NOT NULL CHECK(before_plan IN ('free','pro')),
  after_plan text NOT NULL CHECK(after_plan IN ('free','pro')),
  committed_at timestamptz NOT NULL
);
REVOKE ALL ON stallight_admin_private.pro_previews, stallight_admin_private.pro_receipts
  FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, INSERT ON stallight_admin_private.pro_previews, stallight_admin_private.pro_receipts TO stallight_admin_pro_executor;

GRANT SELECT(enabled) ON stallight_admin_private.runtime_gate TO stallight_admin_pro_executor;
GRANT SELECT(id,provider_user_id,active), UPDATE(active) ON stallight_admin_private.admin_principals TO stallight_admin_pro_executor;
GRANT SELECT, UPDATE(capability) ON stallight_admin_private.permission_grants,
  stallight_admin_private.platform_member_grants TO stallight_admin_pro_executor;
GRANT SELECT(id,digest,principal_id,provider_session_id,last_seen_at,expires_at,revoked_at,refresh_lease), UPDATE(last_seen_at)
  ON stallight_admin_private.admin_sessions TO stallight_admin_pro_executor;
GRANT SELECT(id), UPDATE(id) ON public.profiles TO stallight_admin_pro_executor;
CREATE POLICY stallight_admin_pro_read_profile ON public.profiles FOR SELECT TO stallight_admin_pro_executor USING (true);
CREATE POLICY stallight_admin_pro_lock_profile ON public.profiles FOR UPDATE TO stallight_admin_pro_executor USING (true) WITH CHECK (false);
GRANT SELECT(owner_id,plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at,updated_at),
      INSERT(owner_id,plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at),
      UPDATE(plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at)
  ON public.subscription_accounts TO stallight_admin_pro_executor;
CREATE POLICY stallight_admin_pro_read_plan ON public.subscription_accounts FOR SELECT TO stallight_admin_pro_executor USING (true);
CREATE POLICY stallight_admin_pro_insert_plan ON public.subscription_accounts FOR INSERT TO stallight_admin_pro_executor
  WITH CHECK (plan_code='pro' AND plan_source='admin' AND billing_status='none');
CREATE POLICY stallight_admin_pro_update_plan ON public.subscription_accounts FOR UPDATE TO stallight_admin_pro_executor
  USING ((plan_code='free' AND plan_source='free') OR (plan_code='pro' AND plan_source='admin'))
  WITH CHECK (plan_code='pro' AND plan_source='admin' AND billing_status='none');
GRANT SELECT(active_actor_id,status) ON public.account_deletion_requests TO stallight_admin_pro_executor;
CREATE POLICY stallight_admin_pro_read_deletion ON public.account_deletion_requests FOR SELECT TO stallight_admin_pro_executor USING (true);
GRANT SELECT(owner_id,enabled,allow_test_switch,test_plan_code,test_expires_at)
  ON public.subscription_write_guard_owners TO stallight_admin_pro_executor;
CREATE POLICY stallight_admin_pro_read_override ON public.subscription_write_guard_owners FOR SELECT TO stallight_admin_pro_executor USING (true);

-- All product deletion-request writes take the same owner-scoped transaction lock.
-- The trigger changes only ordering. It does not approve, reject or alter a request.
CREATE FUNCTION stallight_admin_private.serialize_account_deletion_for_pro()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $fn$
DECLARE
  owner uuid;
BEGIN
  IF TG_OP='UPDATE' AND OLD.active_actor_id IS DISTINCT FROM NEW.active_actor_id THEN
    FOR owner IN SELECT DISTINCT u FROM unnest(ARRAY[OLD.active_actor_id,NEW.active_actor_id]) u WHERE u IS NOT NULL ORDER BY u
    LOOP
      PERFORM pg_advisory_xact_lock(hashtextextended('admin-pro-delete:' || owner::text,0));
    END LOOP;
  ELSIF NEW.active_actor_id IS NOT NULL THEN
    PERFORM pg_advisory_xact_lock(hashtextextended('admin-pro-delete:' || NEW.active_actor_id::text,0));
  END IF;
  RETURN NEW;
END
$fn$;
REVOKE ALL ON FUNCTION stallight_admin_private.serialize_account_deletion_for_pro() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER stallight_admin_pro_deletion_fence
BEFORE INSERT OR UPDATE OF active_actor_id,status ON public.account_deletion_requests
FOR EACH ROW EXECUTE FUNCTION stallight_admin_private.serialize_account_deletion_for_pro();

CREATE FUNCTION stallight_admin_private.lock_pro_target(p_owner uuid)
RETURNS boolean LANGUAGE plpgsql SET search_path='' AS $fn$
BEGIN
  IF p_owner IS NULL
     OR current_setting('transaction_isolation') <> 'read committed'
     OR NOT pg_try_advisory_xact_lock(hashtextextended('admin-pro-delete:' || p_owner::text,0))
     OR NOT pg_try_advisory_xact_lock(hashtextextended('staff-plan:' || p_owner::text,0)) THEN
    RETURN false;
  END IF;
  -- A conflicting product writer may already hold a row lock and be waiting for
  -- the staff-plan lock. NOWAIT in the caller avoids a reverse-order wait.
  PERFORM id FROM public.profiles WHERE id=p_owner FOR KEY SHARE NOWAIT;
  RETURN FOUND AND NOT EXISTS (
    SELECT FROM public.account_deletion_requests WHERE active_actor_id=p_owner
      AND status IN ('requested','identity_confirmed','processing','failed_retryable','manual_review')
  ) AND NOT EXISTS (
    SELECT FROM public.subscription_write_guard_owners
    WHERE owner_id=p_owner AND enabled AND allow_test_switch AND test_plan_code IS NOT NULL
      AND test_expires_at>clock_timestamp()
  );
END
$fn$;
REVOKE ALL ON FUNCTION stallight_admin_private.lock_pro_target(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION stallight_admin_private.lock_pro_target(uuid) TO stallight_admin_pro_executor;

CREATE FUNCTION stallight_admin_private.authorize_pro_write(p_digest text,p_subject uuid,p_provider uuid,
  p_owner uuid,p_action text,p_mfa_at bigint)
RETURNS uuid LANGUAGE plpgsql SET search_path='' AS $fn$
DECLARE
  session_id uuid;
  principal uuid;
  n timestamptz := clock_timestamp();
  n_ms bigint := floor(extract(epoch FROM n)*1000);
BEGIN
  IF p_action IS NULL OR p_action NOT IN ('grant','revoke')
     OR p_mfa_at IS NULL OR p_mfa_at>n_ms OR p_mfa_at<=n_ms-300000
     OR NOT pg_try_advisory_xact_lock(78261204,1)
     OR NOT EXISTS (SELECT FROM stallight_admin_private.runtime_gate WHERE enabled) THEN
    RETURN NULL;
  END IF;
  SELECT s.id,p.id INTO session_id,principal FROM stallight_admin_private.admin_sessions s
    JOIN stallight_admin_private.admin_principals p ON p.id=s.principal_id AND p.active
  WHERE s.digest=p_digest AND s.provider_session_id=p_provider AND p.provider_user_id=p_subject
    AND s.revoked_at IS NULL AND s.refresh_lease IS NULL AND s.last_seen_at>n-interval '30 minutes'
    AND s.last_seen_at<=n AND s.expires_at>n
  FOR UPDATE OF s NOWAIT FOR SHARE OF p NOWAIT;
  IF NOT FOUND OR p_owner IS NULL THEN RETURN NULL; END IF;

  PERFORM 1 FROM stallight_admin_private.platform_member_grants g
  WHERE g.principal_id=principal AND g.capability='member.manage_platform'
  FOR SHARE NOWAIT;
  IF FOUND THEN RETURN session_id; END IF;

  PERFORM 1 FROM stallight_admin_private.permission_grants m
  JOIN stallight_admin_private.permission_grants w ON w.principal_id=m.principal_id AND w.owner_id=m.owner_id
    AND w.capability='member.entitlement.' || p_action
  WHERE m.principal_id=principal AND m.owner_id=p_owner AND m.capability='member.read_minimal'
  FOR SHARE OF m,w NOWAIT;
  RETURN CASE WHEN FOUND THEN session_id ELSE NULL END;
END
$fn$;
REVOKE ALL ON FUNCTION stallight_admin_private.authorize_pro_write(text,uuid,uuid,uuid,text,bigint)
  FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION stallight_admin_private.authorize_pro_write(text,uuid,uuid,uuid,text,bigint)
  TO stallight_admin_pro_executor;

CREATE FUNCTION stallight_admin_private.preview_admin_pro(p_digest text,p_subject uuid,p_provider uuid,
  p_owner uuid,p_action text,p_mfa_at bigint,p_grant_until timestamptz,p_reason text)
RETURNS TABLE(preview_id uuid,before_plan text,after_plan text,grant_until timestamptz,valid_until timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='750ms' AS $fn$
DECLARE
  session_id uuid;
  account record;
  prior_plan text;
  n timestamptz := clock_timestamp();
BEGIN
  session_id := stallight_admin_private.authorize_pro_write(p_digest,p_subject,p_provider,p_owner,p_action,p_mfa_at);
  IF session_id IS NULL OR p_reason NOT IN ('support_resolution','approved_exception') OR p_reason IS NULL
      OR (p_action='grant' AND (p_grant_until IS NULL OR p_grant_until<=n OR p_grant_until>n+interval '30 days'))
      OR (p_action='revoke' AND p_grant_until IS NOT NULL)
      OR NOT stallight_admin_private.lock_pro_target(p_owner) THEN RETURN; END IF;
  SELECT a.owner_id,a.plan_code,a.plan_source,a.billing_status,a.entitlement_status,a.entitlement_ends_at,a.updated_at
    INTO account FROM public.subscription_accounts a WHERE a.owner_id=p_owner;
  IF FOUND AND NOT ((account.plan_code='free' AND account.plan_source='free')
      OR (account.plan_code='pro' AND account.plan_source='admin' AND account.entitlement_status IN ('active','inactive'))) THEN
    RETURN;
  END IF;
  prior_plan := CASE WHEN account.plan_code='pro' AND account.entitlement_status='active'
    AND (account.entitlement_ends_at IS NULL OR account.entitlement_ends_at>=n) THEN 'pro' ELSE 'free' END;
  IF (p_action='grant' AND prior_plan<>'free') OR (p_action='revoke' AND prior_plan<>'pro') THEN RETURN; END IF;
  RETURN QUERY INSERT INTO stallight_admin_private.pro_previews AS v
    (admin_session_id,owner_id,action,grant_until,expected_version,valid_until,reason)
    VALUES (session_id,p_owner,p_action,p_grant_until,account.updated_at,n+interval '5 minutes',p_reason)
    RETURNING v.id,prior_plan,CASE WHEN p_action='grant' THEN 'pro' ELSE 'free' END,v.grant_until,v.valid_until;
END
$fn$;

CREATE FUNCTION stallight_admin_private.confirm_admin_pro(p_digest text,p_subject uuid,p_provider uuid,
  p_preview uuid,p_mfa_at bigint)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='750ms' AS $fn$
DECLARE
  v stallight_admin_private.pro_previews%ROWTYPE;
  account record;
  session_id uuid;
  receipt uuid;
  n timestamptz;
  before_plan text;
BEGIN
  SELECT * INTO v FROM stallight_admin_private.pro_previews WHERE id=p_preview;
  IF NOT FOUND THEN RETURN NULL; END IF;
  session_id := stallight_admin_private.authorize_pro_write(p_digest,p_subject,p_provider,v.owner_id,v.action,p_mfa_at);
  IF session_id IS DISTINCT FROM v.admin_session_id OR NOT stallight_admin_private.lock_pro_target(v.owner_id) THEN RETURN NULL; END IF;
  SELECT id INTO receipt FROM stallight_admin_private.pro_receipts WHERE preview_id=v.id;
  IF FOUND THEN RETURN receipt; END IF;
  SELECT a.owner_id,a.plan_code,a.plan_source,a.billing_status,a.entitlement_status,a.entitlement_ends_at,a.updated_at
    INTO account FROM public.subscription_accounts a WHERE a.owner_id=v.owner_id;
  n := clock_timestamp();
  IF v.valid_until<=n OR account.updated_at IS DISTINCT FROM v.expected_version
    OR (account.owner_id IS NOT NULL AND NOT (
        (account.plan_code='free' AND account.plan_source='free') OR
        (account.plan_code='pro' AND account.plan_source='admin' AND account.entitlement_status IN ('active','inactive'))))
    OR stallight_admin_private.authorize_pro_write(p_digest,p_subject,p_provider,v.owner_id,v.action,p_mfa_at)
       IS DISTINCT FROM session_id THEN RETURN NULL; END IF;
  before_plan := CASE WHEN account.plan_code='pro' AND account.entitlement_status='active'
    AND (account.entitlement_ends_at IS NULL OR account.entitlement_ends_at>=n) THEN 'pro' ELSE 'free' END;
  IF v.action='grant' AND before_plan='free' AND v.grant_until>n AND v.grant_until<=n+interval '30 days' THEN
    IF account.owner_id IS NULL THEN
      INSERT INTO public.subscription_accounts(owner_id,plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at)
        VALUES(v.owner_id,'pro','admin','none','active',v.grant_until) ON CONFLICT(owner_id) DO NOTHING;
    ELSE
      UPDATE public.subscription_accounts SET plan_code='pro',plan_source='admin',billing_status='none',
        entitlement_status='active',entitlement_ends_at=v.grant_until
      WHERE owner_id=v.owner_id AND updated_at=v.expected_version;
    END IF;
  ELSIF v.action='revoke' AND before_plan='pro' AND account.plan_code='pro' AND account.plan_source='admin' AND account.entitlement_status='active' THEN
    UPDATE public.subscription_accounts SET entitlement_status='inactive'
      WHERE owner_id=v.owner_id AND updated_at=v.expected_version;
  ELSE
    RETURN NULL;
  END IF;
  IF NOT FOUND THEN RETURN NULL; END IF;
  INSERT INTO stallight_admin_private.pro_receipts(preview_id,before_plan,after_plan,committed_at)
    VALUES(v.id,before_plan,CASE WHEN v.action='grant' THEN 'pro' ELSE 'free' END,n) RETURNING id INTO receipt;
  RETURN receipt;
END
$fn$;

-- API role has no access to the underlying tables or authorization helpers.
ALTER FUNCTION stallight_admin_private.preview_admin_pro(text,uuid,uuid,uuid,text,bigint,timestamptz,text) OWNER TO stallight_admin_pro_executor;
ALTER FUNCTION stallight_admin_private.confirm_admin_pro(text,uuid,uuid,uuid,bigint) OWNER TO stallight_admin_pro_executor;
REVOKE ALL ON FUNCTION stallight_admin_private.preview_admin_pro(text,uuid,uuid,uuid,text,bigint,timestamptz,text),
  stallight_admin_private.confirm_admin_pro(text,uuid,uuid,uuid,bigint) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION stallight_admin_private.preview_admin_pro(text,uuid,uuid,uuid,text,bigint,timestamptz,text),
  stallight_admin_private.confirm_admin_pro(text,uuid,uuid,uuid,bigint) TO stallight_admin_pro_api;
GRANT EXECUTE ON FUNCTION stallight_admin_private.current_admin_grants(text,uuid,uuid) TO stallight_admin_pro_executor;
CREATE FUNCTION stallight_admin_private.read_admin_pro_audit(p_digest text,p_subject uuid,p_provider uuid,p_owner uuid)
RETURNS TABLE(receipt uuid,action text,reason text,before_plan text,after_plan text,occurred_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $fn$
  WITH authorized AS MATERIALIZED (
    SELECT FROM stallight_admin_private.current_admin_grants(p_digest,p_subject,p_provider) g
    WHERE (g.owner_id=p_owner AND g.capability='member.read_minimal')
       OR (g.owner_id IS NULL AND g.capability='member.manage_platform')
  )
  SELECT r.id,v.action,v.reason,r.before_plan,r.after_plan,r.committed_at
  FROM stallight_admin_private.pro_receipts r JOIN stallight_admin_private.pro_previews v ON v.id=r.preview_id
  WHERE v.owner_id=p_owner AND EXISTS (SELECT FROM authorized)
  ORDER BY r.committed_at DESC,r.id LIMIT 20;
$fn$;
ALTER FUNCTION stallight_admin_private.read_admin_pro_audit(text,uuid,uuid,uuid) OWNER TO stallight_admin_pro_executor;
REVOKE ALL ON FUNCTION stallight_admin_private.read_admin_pro_audit(text,uuid,uuid,uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION stallight_admin_private.read_admin_pro_audit(text,uuid,uuid,uuid) TO stallight_admin_pro_api;
REVOKE CREATE ON SCHEMA stallight_admin_private FROM stallight_admin_pro_executor;
REVOKE stallight_admin_pro_executor FROM postgres;
COMMIT;
