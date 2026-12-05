-- Permission MVP 1.1. Incremental 096/097/1.0-compatible candidate.
-- Requires exact installed baseline and explicit target acknowledgement.
BEGIN;
SET LOCAL search_path=public,pg_catalog;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
SELECT pg_advisory_xact_lock(hashtextextended('feria:account-deletion:migration:096',0));
SELECT pg_advisory_xact_lock(78261204,1);
LOCK TABLE public.subscription_accounts,public.staff_relationships,public.staff_invitations IN ACCESS EXCLUSIVE MODE;
DO $preflight$
DECLARE i deletion_release_private.installation%ROWTYPE;
BEGIN
  IF session_user<>'postgres' OR current_user<>'postgres'
    OR current_setting('stallight.plan_v11_project',true) IS DISTINCT FROM 'fgejncfsvvsayiequubm'
    OR NOT ((current_database()='deletion_engine_test' AND current_setting('stallight.plan_v11_target',true) IS NOT DISTINCT FROM 'isolated')
       OR (current_database()='postgres' AND current_setting('stallight.plan_v11_target',true) IS NOT DISTINCT FROM 'https://api.supabase.com/v1/projects/fgejncfsvvsayiequubm/database/query'
         AND coalesce(current_setting('stallight.plan_v11_nonce',true),'')~'^[0-9a-f]{64}$'))
  THEN RAISE EXCEPTION 'plan_v11_target_unverified'; END IF;
  SELECT * INTO STRICT i FROM deletion_release_private.installation FOR UPDATE;
  IF i.project_ref IS DISTINCT FROM 'fgejncfsvvsayiequubm'
    OR i.version IS DISTINCT FROM '096-account-deletion-candidate-v2'
    OR i.payload_sha IS DISTINCT FROM 'c449baff62f39e53b6851e8c1af4e4866ca79baa923b78092eae5c50686cc40e'
    OR i.target_ack->'registration097'->>'version' IS DISTINCT FROM '097-account-deletion-registration-v1'
    OR i.target_ack->'permissionMvp10'->>'sourceSha256' IS DISTINCT FROM '423335be179dac94cf3b60603c315a7bc83918b03c59118870148f0cfaaeeedf'
    OR i.target_ack ? 'permissionMvp11'
    OR to_regclass('stallight_admin_private.plan_previews') IS NOT NULL
    OR NOT EXISTS(SELECT FROM deletion_release_private.controls WHERE slot AND NOT runtime_enabled)
    OR EXISTS(SELECT FROM deletion_engine_private.frozen)
    OR EXISTS(SELECT FROM public.account_deletion_requests WHERE status='processing')
    OR to_regclass('deletion_release_private.preview_grant') IS NOT NULL
  THEN RAISE EXCEPTION 'plan_v11_prerequisite_failed'; END IF;
  IF i.schema_hash IS DISTINCT FROM (SELECT md5(jsonb_build_object(
   'relations',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,c.relowner::regrole::text,c.relacl,c.reloptions,c.relrowsecurity,c.relforcerowsecurity,
     CASE WHEN c.relkind IN('v','m')THEN pg_get_viewdef(c.oid,true)END,
     (SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid),a.attidentity,a.attgenerated)ORDER BY a.attnum)
       FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
     (SELECT jsonb_agg(jsonb_build_array(x.conname,pg_get_constraintdef(x.oid,true),x.convalidated)ORDER BY x.conname)FROM pg_constraint x WHERE x.conrelid=c.oid),
     (SELECT jsonb_agg(pg_get_indexdef(x.indexrelid)ORDER BY x.indexrelid)FROM pg_index x WHERE x.indrelid=c.oid))ORDER BY n.nspname,c.relname)
     FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE (n.nspname='public' OR n.nspname LIKE 'deletion_%')AND c.relkind IN('r','p','v','m','f','S')),
   'routines',(SELECT jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),p.proowner::regrole::text,p.proacl)ORDER BY n.nspname,p.oid::regprocedure::text)
     FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='public' OR n.nspname LIKE 'deletion_%')AND p.prokind IN('f','p')),
   'triggers',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,t.tgname,pg_get_triggerdef(t.oid,true),t.tgenabled)ORDER BY n.nspname,c.relname,t.tgname)
     FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT t.tgisinternal AND(n.nspname='public' OR n.nspname LIKE 'deletion_%')),
   'policies',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,p.polname,p.polpermissive,p.polcmd,p.polroles,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid))ORDER BY n.nspname,c.relname,p.polname)
     FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' OR n.nspname LIKE 'deletion_%'),
   'schemas',(SELECT jsonb_agg(jsonb_build_array(nspname,nspowner::regrole::text,nspacl)ORDER BY nspname)FROM pg_namespace WHERE nspname='public' OR nspname LIKE 'deletion_%')
  )::text))
    OR i.target_ack->'permissionMvp10'->>'columnAclMd5' IS DISTINCT FROM md5((SELECT coalesce(jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attname,a.attacl)
    ORDER BY n.nspname,c.relname,a.attnum),'[]'::jsonb)
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
    AND (n.nspname='public' OR n.nspname LIKE 'deletion_%'))::text)
  THEN RAISE EXCEPTION 'plan_v11_baseline_drift'; END IF;
  PERFORM deletion_engine_private.assert_catalog();
END
$preflight$;
CREATE TEMP TABLE plan_v11_baseline ON COMMIT DROP AS
 SELECT (SELECT md5(jsonb_build_object(
   'relations',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,c.relowner::regrole::text,c.relacl,c.reloptions,c.relrowsecurity,c.relforcerowsecurity,
     CASE WHEN c.relkind IN('v','m')THEN pg_get_viewdef(c.oid,true)END,
     (SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid),a.attidentity,a.attgenerated)ORDER BY a.attnum)
       FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
     (SELECT jsonb_agg(jsonb_build_array(x.conname,pg_get_constraintdef(x.oid,true),x.convalidated)ORDER BY x.conname)FROM pg_constraint x WHERE x.conrelid=c.oid),
     (SELECT jsonb_agg(pg_get_indexdef(x.indexrelid)ORDER BY x.indexrelid)FROM pg_index x WHERE x.indrelid=c.oid))ORDER BY n.nspname,c.relname)
     FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE (n.nspname='public' OR n.nspname LIKE 'deletion_%')AND c.relkind IN('r','p','v','m','f','S')),
   'routines',(SELECT jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),p.proowner::regrole::text,p.proacl)ORDER BY n.nspname,p.oid::regprocedure::text)
     FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='public' OR n.nspname LIKE 'deletion_%')AND p.prokind IN('f','p')),
   'triggers',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,t.tgname,pg_get_triggerdef(t.oid,true),t.tgenabled)ORDER BY n.nspname,c.relname,t.tgname)
     FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT t.tgisinternal AND(n.nspname='public' OR n.nspname LIKE 'deletion_%')),
   'policies',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,p.polname,p.polpermissive,p.polcmd,p.polroles,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid))ORDER BY n.nspname,c.relname,p.polname)
     FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' OR n.nspname LIKE 'deletion_%'),
   'schemas',(SELECT jsonb_agg(jsonb_build_array(nspname,nspowner::regrole::text,nspacl)ORDER BY nspname)FROM pg_namespace WHERE nspname='public' OR nspname LIKE 'deletion_%')
  )::text)) AS catalog_hash, deletion_engine_private.access_catalog() AS access_contract,
        (SELECT coalesce(jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attname,a.attacl)
    ORDER BY n.nspname,c.relname,a.attnum),'[]'::jsonb)
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
    AND (n.nspname='public' OR n.nspname LIKE 'deletion_%')) AS column_acl;
CREATE TEMP TABLE plan_v11_staff_before(signature text PRIMARY KEY,definition text NOT NULL,definition_md5 text NOT NULL) ON COMMIT DROP;
INSERT INTO plan_v11_staff_before
 SELECT s.signature,pg_get_functiondef(s.signature::regprocedure),s.definition_md5
 FROM (VALUES
 ('public.accept_invitation_and_bind(text,uuid)','78255dea0a814daf3e6fd4b61ea466d0'),
 ('public.accept_staff_email_invitation(uuid)','864d18d22b48f470d189b946e23d2ada'),
 ('public.create_staff_invitation()','f98edfd9cf87d844724f3c87cc7b6e65'),
 ('public.invite_staff_member(text)','61fdeb9b849e867595be226e54b2f58e')
 ) s(signature,definition_md5);
DO $staff_lock$
DECLARE r record; marker constant text := 'IF NOT public.has_authoritative_team_entitlement(v_owner_id) THEN';
BEGIN
 FOR r IN SELECT * FROM pg_temp.plan_v11_staff_before LOOP
   IF (length(r.definition)-length(replace(r.definition,marker,'')))/length(marker)<>1
     OR (current_database()='postgres' AND md5(r.definition)<>r.definition_md5)
   THEN RAISE EXCEPTION 'plan_v11_staff_definition_drift'; END IF;
   -- NOWAIT avoids a reverse row-lock wait in the invitation acceptance paths.
   EXECUTE replace(r.definition,marker,
     'IF NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(''staff-plan:'' || v_owner_id::text,0)) THEN RAISE EXCEPTION USING ERRCODE=''40001'', MESSAGE=''staff_plan_changed_retry''; END IF;'||E'\n  '||marker);
 END LOOP;
END
$staff_lock$;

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

DO $reviewed_delta$
DECLARE b record; r record;
BEGIN
 SELECT * INTO STRICT b FROM pg_temp.plan_v11_baseline;
 IF b.column_acl IS DISTINCT FROM (SELECT coalesce(jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attname,a.attacl)
    ORDER BY n.nspname,c.relname,a.attnum),'[]'::jsonb)
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
    AND (n.nspname='public' OR n.nspname LIKE 'deletion_%')) THEN RAISE EXCEPTION 'plan_v11_column_acl_drift'; END IF;
 BEGIN
   ALTER POLICY stallight_admin_pro_insert_plan ON public.subscription_accounts WITH CHECK (plan_code='pro' AND plan_source='admin' AND billing_status='none');
   ALTER POLICY stallight_admin_pro_update_plan ON public.subscription_accounts
     USING ((plan_code='free' AND plan_source='free') OR (plan_code='pro' AND plan_source='admin'))
     WITH CHECK (plan_code='pro' AND plan_source='admin' AND billing_status='none');
   FOR r IN SELECT * FROM pg_temp.plan_v11_staff_before LOOP EXECUTE r.definition; END LOOP;
   IF b.catalog_hash IS DISTINCT FROM (SELECT md5(jsonb_build_object(
   'relations',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,c.relowner::regrole::text,c.relacl,c.reloptions,c.relrowsecurity,c.relforcerowsecurity,
     CASE WHEN c.relkind IN('v','m')THEN pg_get_viewdef(c.oid,true)END,
     (SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid),a.attidentity,a.attgenerated)ORDER BY a.attnum)
       FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
     (SELECT jsonb_agg(jsonb_build_array(x.conname,pg_get_constraintdef(x.oid,true),x.convalidated)ORDER BY x.conname)FROM pg_constraint x WHERE x.conrelid=c.oid),
     (SELECT jsonb_agg(pg_get_indexdef(x.indexrelid)ORDER BY x.indexrelid)FROM pg_index x WHERE x.indrelid=c.oid))ORDER BY n.nspname,c.relname)
     FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE (n.nspname='public' OR n.nspname LIKE 'deletion_%')AND c.relkind IN('r','p','v','m','f','S')),
   'routines',(SELECT jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),p.proowner::regrole::text,p.proacl)ORDER BY n.nspname,p.oid::regprocedure::text)
     FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='public' OR n.nspname LIKE 'deletion_%')AND p.prokind IN('f','p')),
   'triggers',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,t.tgname,pg_get_triggerdef(t.oid,true),t.tgenabled)ORDER BY n.nspname,c.relname,t.tgname)
     FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT t.tgisinternal AND(n.nspname='public' OR n.nspname LIKE 'deletion_%')),
   'policies',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,p.polname,p.polpermissive,p.polcmd,p.polroles,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid))ORDER BY n.nspname,c.relname,p.polname)
     FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' OR n.nspname LIKE 'deletion_%'),
   'schemas',(SELECT jsonb_agg(jsonb_build_array(nspname,nspowner::regrole::text,nspacl)ORDER BY nspname)FROM pg_namespace WHERE nspname='public' OR nspname LIKE 'deletion_%')
  )::text)) OR b.access_contract IS DISTINCT FROM deletion_engine_private.access_catalog()
      OR b.column_acl IS DISTINCT FROM (SELECT coalesce(jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attname,a.attacl)
    ORDER BY n.nspname,c.relname,a.attnum),'[]'::jsonb)
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
    AND (n.nspname='public' OR n.nspname LIKE 'deletion_%'))
   THEN RAISE EXCEPTION 'plan_v11_unreviewed_delta'; END IF;
   RAISE SQLSTATE 'P1110' USING MESSAGE='plan_v11_delta_verified';
 EXCEPTION WHEN SQLSTATE 'P1110' THEN
   IF SQLERRM<>'plan_v11_delta_verified' THEN RAISE; END IF;
 END;
 UPDATE deletion_engine_private.approved_access SET contract=deletion_engine_private.access_catalog() WHERE contract=b.access_contract;
 IF NOT FOUND THEN RAISE EXCEPTION 'plan_v11_access_receipt_changed'; END IF;
 UPDATE deletion_release_private.installation SET schema_hash=(SELECT md5(jsonb_build_object(
   'relations',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relkind,c.relowner::regrole::text,c.relacl,c.reloptions,c.relrowsecurity,c.relforcerowsecurity,
     CASE WHEN c.relkind IN('v','m')THEN pg_get_viewdef(c.oid,true)END,
     (SELECT jsonb_agg(jsonb_build_array(a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,pg_get_expr(d.adbin,d.adrelid),a.attidentity,a.attgenerated)ORDER BY a.attnum)
       FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid=a.attrelid AND d.adnum=a.attnum WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),
     (SELECT jsonb_agg(jsonb_build_array(x.conname,pg_get_constraintdef(x.oid,true),x.convalidated)ORDER BY x.conname)FROM pg_constraint x WHERE x.conrelid=c.oid),
     (SELECT jsonb_agg(pg_get_indexdef(x.indexrelid)ORDER BY x.indexrelid)FROM pg_index x WHERE x.indrelid=c.oid))ORDER BY n.nspname,c.relname)
     FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE (n.nspname='public' OR n.nspname LIKE 'deletion_%')AND c.relkind IN('r','p','v','m','f','S')),
   'routines',(SELECT jsonb_agg(jsonb_build_array(n.nspname,p.oid::regprocedure::text,md5(pg_get_functiondef(p.oid)),p.proowner::regrole::text,p.proacl)ORDER BY n.nspname,p.oid::regprocedure::text)
     FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='public' OR n.nspname LIKE 'deletion_%')AND p.prokind IN('f','p')),
   'triggers',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,t.tgname,pg_get_triggerdef(t.oid,true),t.tgenabled)ORDER BY n.nspname,c.relname,t.tgname)
     FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT t.tgisinternal AND(n.nspname='public' OR n.nspname LIKE 'deletion_%')),
   'policies',(SELECT jsonb_agg(jsonb_build_array(n.nspname,c.relname,p.polname,p.polpermissive,p.polcmd,p.polroles,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid))ORDER BY n.nspname,c.relname,p.polname)
     FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' OR n.nspname LIKE 'deletion_%'),
   'schemas',(SELECT jsonb_agg(jsonb_build_array(nspname,nspowner::regrole::text,nspacl)ORDER BY nspname)FROM pg_namespace WHERE nspname='public' OR nspname LIKE 'deletion_%')
  )::text)),
   target_ack=target_ack||jsonb_build_object('permissionMvp11',jsonb_build_object(
     'version','permission-mvp-1.1-096-097-v1','previousSchemaHash',b.catalog_hash,
     'columnAclMd5',md5(b.column_acl::text)))
   WHERE schema_hash=b.catalog_hash;
 IF NOT FOUND THEN RAISE EXCEPTION 'plan_v11_catalog_receipt_changed'; END IF;
 PERFORM deletion_engine_private.assert_catalog();
END
$reviewed_delta$;
COMMIT;
