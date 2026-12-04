-- Loopback rehearsal only. Installed after migration 063 in a fresh disposable database.
BEGIN;
DO $guard$
BEGIN
  IF current_database() <> 'admin_fixture_db' OR current_user <> 'postgres'
     OR current_setting('server_version_num')::integer / 10000 <> 17 THEN
    RAISE EXCEPTION 'Expected disposable PostgreSQL 17 rehearsal database';
  END IF;
END
$guard$;
CREATE ROLE mvp_data_owner NOLOGIN NOBYPASSRLS;
CREATE ROLE mvp_executor NOLOGIN NOBYPASSRLS;
CREATE ROLE mvp_browser NOLOGIN NOBYPASSRLS;
CREATE SCHEMA mvp_rehearsal AUTHORIZATION mvp_data_owner;
REVOKE ALL ON SCHEMA mvp_rehearsal FROM PUBLIC;
GRANT USAGE ON SCHEMA mvp_rehearsal TO mvp_executor, mvp_browser;
ALTER DEFAULT PRIVILEGES FOR ROLE mvp_executor REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

CREATE TABLE mvp_rehearsal.targets (
  account_id uuid PRIMARY KEY REFERENCES public.profiles(id),
  deletion_clear boolean NOT NULL,
  active_staff boolean NOT NULL
);
CREATE TABLE mvp_rehearsal.grants (
  actor text NOT NULL,
  account_id uuid NOT NULL REFERENCES mvp_rehearsal.targets(account_id),
  action text NOT NULL CHECK (action IN ('grant','revoke')),
  PRIMARY KEY (actor, account_id, action)
);
CREATE TABLE mvp_rehearsal.events (
  receipt uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor text NOT NULL,
  account_id uuid NOT NULL REFERENCES mvp_rehearsal.targets(account_id),
  preview uuid NOT NULL UNIQUE,
  request_key uuid NOT NULL,
  action text NOT NULL CHECK (action IN ('grant','revoke')),
  reason text NOT NULL CHECK (reason IN ('support_resolution','approved_exception')),
  before_plan text NOT NULL,
  after_plan text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (actor, request_key)
);
ALTER TABLE mvp_rehearsal.targets OWNER TO mvp_data_owner;
ALTER TABLE mvp_rehearsal.grants OWNER TO mvp_data_owner;
ALTER TABLE mvp_rehearsal.events OWNER TO mvp_data_owner;
ALTER TABLE mvp_rehearsal.targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE mvp_rehearsal.targets FORCE ROW LEVEL SECURITY;
ALTER TABLE mvp_rehearsal.grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE mvp_rehearsal.grants FORCE ROW LEVEL SECURITY;
ALTER TABLE mvp_rehearsal.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE mvp_rehearsal.events FORCE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_accounts FORCE ROW LEVEL SECURITY;
CREATE POLICY mvp_targets ON mvp_rehearsal.targets FOR SELECT TO mvp_executor USING (true);
CREATE POLICY mvp_target_lock ON mvp_rehearsal.targets FOR UPDATE TO mvp_executor USING (true) WITH CHECK (false);
CREATE POLICY mvp_grants ON mvp_rehearsal.grants FOR SELECT TO mvp_executor USING (true);
CREATE POLICY mvp_events_read ON mvp_rehearsal.events FOR SELECT TO mvp_executor USING (true);
CREATE POLICY mvp_events_insert ON mvp_rehearsal.events FOR INSERT TO mvp_executor WITH CHECK (true);
CREATE POLICY mvp_accounts_read ON public.subscription_accounts FOR SELECT TO mvp_executor USING (true);
CREATE POLICY mvp_accounts_insert ON public.subscription_accounts FOR INSERT TO mvp_executor WITH CHECK (plan_source='admin');
CREATE POLICY mvp_accounts_update ON public.subscription_accounts FOR UPDATE TO mvp_executor
  USING (plan_source IN ('free','admin')) WITH CHECK (plan_source='admin');
GRANT SELECT ON mvp_rehearsal.targets, mvp_rehearsal.grants, mvp_rehearsal.events TO mvp_executor;
GRANT UPDATE(account_id) ON mvp_rehearsal.targets TO mvp_executor;
GRANT INSERT(actor,account_id,preview,request_key,action,reason,before_plan,after_plan) ON mvp_rehearsal.events TO mvp_executor;
GRANT SELECT(owner_id,plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at,updated_at),
      INSERT(owner_id,plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at),
      UPDATE(plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at)
  ON public.subscription_accounts TO mvp_executor;

CREATE FUNCTION mvp_rehearsal.read_target(p_actor text, p_owner uuid)
RETURNS TABLE(owner_id uuid, plan_code text, plan_source text, billing_status text, entitlement_status text,
  entitlement_ends_at timestamptz, version text, updated_at timestamptz, deletion_clear boolean, active_staff boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT t.account_id,a.plan_code,a.plan_source,a.billing_status,a.entitlement_status,a.entitlement_ends_at,
    COALESCE(a.updated_at::text,'missing'),a.updated_at,t.deletion_clear,t.active_staff
  FROM mvp_rehearsal.targets t LEFT JOIN public.subscription_accounts a ON a.owner_id=t.account_id
  WHERE t.account_id=p_owner AND EXISTS(SELECT FROM mvp_rehearsal.grants g WHERE g.actor=p_actor AND g.account_id=p_owner);
$$;

CREATE FUNCTION mvp_rehearsal.recent_events(p_actor text,p_owner uuid)
RETURNS TABLE(receipt uuid,action text,reason text,before_plan text,after_plan text,occurred_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  SELECT e.receipt,e.action,e.reason,e.before_plan,e.after_plan,e.occurred_at
  FROM mvp_rehearsal.events e
  WHERE e.actor=p_actor AND e.account_id=p_owner
    AND EXISTS(SELECT FROM mvp_rehearsal.grants g WHERE g.actor=p_actor AND g.account_id=p_owner)
  ORDER BY e.occurred_at DESC,e.receipt LIMIT 20;
$$;

CREATE FUNCTION mvp_rehearsal.apply_change(p_actor text,p_owner uuid,p_action text,p_plan text,p_ends timestamptz,
  p_version text,p_valid_until timestamptz,p_reason text,p_preview uuid,p_key uuid)
RETURNS TABLE(outcome text,receipt_ref uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE
  v_target record;
  v_old record;
  v_receipt uuid;
  v_preview uuid;
  v_before text;
  v_after text;
  v_now timestamptz;
BEGIN
  IF NOT EXISTS(SELECT FROM mvp_rehearsal.grants g WHERE g.actor=p_actor AND g.account_id=p_owner AND g.action=p_action) THEN
    RETURN QUERY SELECT 'forbidden'::text,NULL::uuid; RETURN;
  END IF;
  SELECT t.deletion_clear,t.active_staff INTO v_target FROM mvp_rehearsal.targets t
    WHERE t.account_id=p_owner FOR UPDATE;
  IF NOT FOUND OR v_target.deletion_clear IS NOT TRUE THEN
    RETURN QUERY SELECT 'conflict'::text,NULL::uuid; RETURN;
  END IF;
  SELECT e.receipt,e.preview INTO v_receipt,v_preview FROM mvp_rehearsal.events e
    WHERE e.actor=p_actor AND e.request_key=p_key;
  IF FOUND THEN
    RETURN QUERY SELECT CASE WHEN v_preview=p_preview THEN 'committed'::text ELSE 'conflict'::text END,
      CASE WHEN v_preview=p_preview THEN v_receipt ELSE NULL::uuid END; RETURN;
  END IF;
  SELECT a.plan_code,a.plan_source,a.billing_status,a.entitlement_status,a.entitlement_ends_at,a.updated_at
    INTO v_old FROM public.subscription_accounts a WHERE a.owner_id=p_owner FOR UPDATE;
  v_now:=clock_timestamp();
  IF p_version IS DISTINCT FROM COALESCE(v_old.updated_at::text,'missing')
     OR p_valid_until IS NULL OR p_valid_until<=v_now OR p_valid_until>v_now+interval '5 minutes'
     OR p_reason IS NULL OR p_reason NOT IN ('support_resolution','approved_exception')
     OR (v_old.plan_source IS NOT NULL AND v_old.plan_source NOT IN ('free','admin'))
     OR (v_old.plan_source='admin' AND v_old.entitlement_status NOT IN ('active','inactive'))
     OR (v_old.plan_code='team' AND v_target.active_staff AND (p_action='revoke' OR p_plan IS DISTINCT FROM 'team'))
     OR EXISTS(SELECT FROM mvp_rehearsal.events e WHERE e.preview=p_preview) THEN
    RETURN QUERY SELECT 'conflict'::text,NULL::uuid; RETURN;
  END IF;
  v_before:=COALESCE(CASE WHEN v_old.entitlement_status='active' AND
    (v_old.entitlement_ends_at IS NULL OR v_old.entitlement_ends_at>=v_now) THEN v_old.plan_code END,'free');
  IF p_action='grant' AND p_plan IN ('pro','team') AND p_ends>v_now AND p_ends<=v_now+interval '30 days' THEN
    IF v_old.updated_at IS NULL THEN
      INSERT INTO public.subscription_accounts(owner_id,plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at)
        VALUES(p_owner,p_plan,'admin','none','active',p_ends)
        ON CONFLICT(owner_id) DO NOTHING;
    ELSE
      UPDATE public.subscription_accounts SET plan_code=p_plan,plan_source='admin',
        billing_status='none',entitlement_status='active',entitlement_ends_at=p_ends
      WHERE owner_id=p_owner AND updated_at=v_old.updated_at AND plan_source IN ('free','admin');
    END IF;
    IF NOT FOUND THEN
      RETURN QUERY SELECT 'conflict'::text,NULL::uuid; RETURN;
    END IF;
    v_after:=p_plan;
  ELSIF p_action='revoke' AND v_old.plan_source='admin' AND v_old.entitlement_status='active' THEN
    UPDATE public.subscription_accounts SET entitlement_status='inactive' WHERE owner_id=p_owner;
    v_after:='free';
  ELSE
    RETURN QUERY SELECT 'conflict'::text,NULL::uuid; RETURN;
  END IF;
  INSERT INTO mvp_rehearsal.events(actor,account_id,preview,request_key,action,reason,before_plan,after_plan)
    VALUES(p_actor,p_owner,p_preview,p_key,p_action,p_reason,v_before,v_after)
    RETURNING receipt INTO v_receipt;
  RETURN QUERY SELECT 'committed'::text,v_receipt;
END;
$$;

CREATE TABLE mvp_rehearsal.lookup_audit (
  actor text NOT NULL,
  account_id uuid NOT NULL,
  outcome text NOT NULL CHECK(outcome IN ('found','not_found')),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE mvp_rehearsal.lookup_audit OWNER TO mvp_data_owner;
ALTER TABLE mvp_rehearsal.lookup_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE mvp_rehearsal.lookup_audit FORCE ROW LEVEL SECURITY;
CREATE POLICY mvp_lookup_audit_insert ON mvp_rehearsal.lookup_audit FOR INSERT TO mvp_executor WITH CHECK (true);
GRANT INSERT(actor,account_id,outcome) ON mvp_rehearsal.lookup_audit TO mvp_executor;
CREATE FUNCTION mvp_rehearsal.record_lookup(p_actor text,p_account uuid,p_outcome text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
  INSERT INTO mvp_rehearsal.lookup_audit(actor,account_id,outcome) VALUES(p_actor,p_account,p_outcome);
$$;
ALTER FUNCTION mvp_rehearsal.record_lookup(text,uuid,text) OWNER TO mvp_executor;
ALTER FUNCTION mvp_rehearsal.read_target(text,uuid) OWNER TO mvp_executor;
ALTER FUNCTION mvp_rehearsal.recent_events(text,uuid) OWNER TO mvp_executor;
ALTER FUNCTION mvp_rehearsal.apply_change(text,uuid,text,text,timestamptz,text,timestamptz,text,uuid,uuid) OWNER TO mvp_executor;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA mvp_rehearsal FROM PUBLIC;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA mvp_rehearsal TO mvp_browser;
INSERT INTO public.profiles(id) VALUES ('00000000-0000-4000-8000-000000000101'),('00000000-0000-4000-8000-000000000102'),
  ('00000000-0000-4000-8000-000000000103');
INSERT INTO mvp_rehearsal.targets VALUES ('00000000-0000-4000-8000-000000000101',true,false),
  ('00000000-0000-4000-8000-000000000102',true,true),
  ('00000000-0000-4000-8000-000000000103',true,false);
INSERT INTO mvp_rehearsal.grants SELECT 'local-fixture', t.account_id,a FROM mvp_rehearsal.targets t CROSS JOIN unnest(ARRAY['grant','revoke']) a;
INSERT INTO public.subscription_accounts(owner_id,plan_code,plan_source,entitlement_ends_at) VALUES
  ('00000000-0000-4000-8000-000000000102','team','admin',clock_timestamp()+interval '10 days'),
  ('00000000-0000-4000-8000-000000000103','pro','admin',clock_timestamp()-interval '1 day');
COMMIT;
