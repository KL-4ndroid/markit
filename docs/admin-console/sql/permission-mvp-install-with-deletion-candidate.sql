-- Generated from four SHA-256-pinned Permission MVP installation files.
BEGIN;
SET LOCAL search_path=public,pg_catalog;
SET LOCAL lock_timeout='5s';
SET LOCAL statement_timeout='60s';
SELECT pg_advisory_xact_lock(hashtextextended('feria:account-deletion:migration:096',0));
LOCK TABLE public.profiles,public.subscription_accounts,public.subscription_write_guard_owners,
  public.account_deletion_requests IN ACCESS EXCLUSIVE MODE;
DO $preflight$
DECLARE installed deletion_release_private.installation%ROWTYPE;
BEGIN
  IF session_user<>'postgres' OR current_user<>'postgres'
    OR current_setting('stallight.admin_install_project',true) IS DISTINCT FROM 'fgejncfsvvsayiequubm'
    OR current_setting('stallight.admin_install_payload',true) IS DISTINCT FROM '423335be179dac94cf3b60603c315a7bc83918b03c59118870148f0cfaaeeedf'
    OR NOT ((current_database()='postgres'
      AND current_setting('stallight.admin_install_target',true) IS NOT DISTINCT FROM
        'https://api.supabase.com/v1/projects/fgejncfsvvsayiequubm/database/query'
      AND coalesce(current_setting('stallight.admin_install_nonce',true),'')~'^[0-9a-f]{64}$')
      OR (current_database()='deletion_engine_test'
        AND current_setting('stallight.admin_install_target',true) IS NOT DISTINCT FROM 'isolated'))
  THEN RAISE EXCEPTION 'admin_catalog_install_target_unverified'; END IF;
  SELECT * INTO STRICT installed FROM deletion_release_private.installation FOR UPDATE;
  IF installed.project_ref IS DISTINCT FROM 'fgejncfsvvsayiequubm'
    OR installed.version IS DISTINCT FROM '096-account-deletion-candidate-v2'
    OR installed.payload_sha IS DISTINCT FROM 'c449baff62f39e53b6851e8c1af4e4866ca79baa923b78092eae5c50686cc40e'
    OR installed.target_ack->'registration097'->>'version' IS DISTINCT FROM '097-account-deletion-registration-v1'
    OR installed.target_ack->'registration097'->>'payloadSha' IS DISTINCT FROM '4e267826eb84b971035142097da47e90073e376621138a4edec0a52b693d154a'
    OR installed.target_ack ? 'permissionMvp10'
    OR to_regnamespace('stallight_admin_private') IS NOT NULL
    OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname LIKE 'stallight\_admin\_%')
    OR NOT EXISTS(SELECT 1 FROM deletion_release_private.controls WHERE slot AND NOT runtime_enabled)
    OR EXISTS(SELECT 1 FROM deletion_engine_private.frozen)
    OR EXISTS(SELECT 1 FROM public.account_deletion_requests WHERE status='processing')
    OR to_regclass('deletion_release_private.preview_grant') IS NOT NULL
  THEN RAISE EXCEPTION 'admin_catalog_install_prerequisites_failed'; END IF;
  IF installed.schema_hash IS DISTINCT FROM (SELECT md5(jsonb_build_object(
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
  THEN RAISE EXCEPTION 'admin_catalog_baseline_drift'; END IF;
  PERFORM deletion_engine_private.assert_catalog();
END
$preflight$;

-- 096 includes relation/operation ACLs. Compare column grants independently.
CREATE FUNCTION pg_temp.admin_column_acl() RETURNS jsonb LANGUAGE sql STABLE AS $acl$
  SELECT coalesce(jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attname,a.attacl)
    ORDER BY n.nspname,c.relname,a.attnum),'[]'::jsonb)
  FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
  WHERE a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL
    AND (n.nspname='public' OR n.nspname LIKE 'deletion_%');
$acl$;
CREATE TEMP TABLE permission_mvp_baseline ON COMMIT DROP AS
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
  )::text)) AS catalog_hash,
    deletion_engine_private.access_catalog() AS access_contract, pg_temp.admin_column_acl() AS column_acl;

-- Candidate for review. Run only after target, policy source and rollout approval.
DO $guard$
BEGIN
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

-- Permission MVP identity/storage candidate. Review only. Requires the observer install.
DO $install$
BEGIN
  IF current_user <> 'postgres'
     OR current_setting('server_version_num')::integer / 10000 <> 17
     OR to_regprocedure('stallight_admin_private.observe_provider_session(uuid,uuid)') IS NULL THEN
    RAISE EXCEPTION 'Admin identity storage preflight failed';
  END IF;
END;
$install$;
CREATE ROLE stallight_admin_identity_executor NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
GRANT stallight_admin_identity_executor TO postgres WITH INHERIT TRUE, SET TRUE;
GRANT CREATE ON SCHEMA stallight_admin_private TO stallight_admin_identity_executor;
CREATE ROLE stallight_admin_session_api NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
CREATE ROLE stallight_admin_quota_api NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION;
GRANT USAGE ON SCHEMA stallight_admin_private TO stallight_admin_identity_executor, stallight_admin_session_api, stallight_admin_quota_api;

CREATE TABLE stallight_admin_private.runtime_gate (
  singleton boolean PRIMARY KEY CHECK (singleton),
  enabled boolean NOT NULL DEFAULT false
);
INSERT INTO stallight_admin_private.runtime_gate(singleton) VALUES (true);
CREATE TABLE stallight_admin_private.admin_principals (
  id uuid PRIMARY KEY,
  provider_user_id uuid UNIQUE NOT NULL,
  active boolean NOT NULL DEFAULT false
);
CREATE TABLE stallight_admin_private.permission_grants (
  principal_id uuid NOT NULL REFERENCES stallight_admin_private.admin_principals(id),
  owner_id uuid NOT NULL,
  capability text NOT NULL CHECK (capability IN ('member.read_minimal','member.entitlement.grant','member.entitlement.revoke')),
  PRIMARY KEY(principal_id,owner_id,capability)
);
-- Platform membership is explicit. Keep the existing exact grants separate.
CREATE TABLE stallight_admin_private.platform_member_grants (
  principal_id uuid PRIMARY KEY REFERENCES stallight_admin_private.admin_principals(id),
  capability text NOT NULL CHECK(capability='member.manage_platform')
);
CREATE TABLE stallight_admin_private.pending_auth (
  digest text PRIMARY KEY CHECK(digest ~ '^[a-f0-9]{64}$'),
  expires_at_ms bigint NOT NULL,
  database_deadline timestamptz NOT NULL DEFAULT clock_timestamp()+interval '5 minutes',
  nonce text NOT NULL CHECK(nonce ~ '^[A-Za-z0-9_-]{16}$'),
  ciphertext text NOT NULL CHECK(length(ciphertext) BETWEEN 1 AND 65536 AND ciphertext ~ '^[A-Za-z0-9_-]+$'),
  tag text NOT NULL CHECK(tag ~ '^[A-Za-z0-9_-]{22}$')
);
CREATE INDEX pending_auth_expires ON stallight_admin_private.pending_auth(expires_at_ms);
CREATE TABLE stallight_admin_private.admin_sessions (
  id uuid PRIMARY KEY,
  principal_id uuid NOT NULL REFERENCES stallight_admin_private.admin_principals(id),
  provider_session_id uuid NOT NULL UNIQUE,
  digest text UNIQUE NOT NULL CHECK(digest ~ '^[a-f0-9]{64}$'),
  issued_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  refresh_generation integer CHECK(refresh_generation >= 0),
  refresh_lease uuid,
  refresh_lease_until timestamptz,
  CHECK ((refresh_lease IS NULL) = (refresh_lease_until IS NULL)),
  key_id text NOT NULL CHECK(key_id ~ '^[A-Za-z0-9_-]{1,40}$'),
  nonce text NOT NULL CHECK(nonce ~ '^[A-Za-z0-9_-]{16}$'),
  ciphertext text NOT NULL CHECK(length(ciphertext) BETWEEN 1 AND 22000 AND ciphertext ~ '^[A-Za-z0-9_-]+$'),
  tag text NOT NULL CHECK(tag ~ '^[A-Za-z0-9_-]{22}$'),
  CHECK (expires_at > issued_at AND expires_at <= issued_at + interval '60 minutes'),
  CHECK (last_seen_at >= issued_at),
  CHECK (revoked_at IS NULL OR revoked_at >= issued_at)
);
CREATE TABLE stallight_admin_private.admin_session_audit (
  session_id uuid NOT NULL REFERENCES stallight_admin_private.admin_sessions(id),
  event text NOT NULL CHECK(event IN ('issued','revoked')),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(session_id,event)
);
CREATE TABLE stallight_admin_private.request_quota (
  bucket text PRIMARY KEY CHECK(bucket IN ('ingress','password','mfa','logout','member_read','member_write')),
  window_seconds integer NOT NULL CHECK(window_seconds > 0),
  max_hits integer NOT NULL CHECK(max_hits > 0),
  opened_at timestamptz,
  hits integer NOT NULL DEFAULT 0 CHECK(hits >= 0)
);
INSERT INTO stallight_admin_private.request_quota(bucket,window_seconds,max_hits)
VALUES ('ingress',60,60), ('password',600,5), ('mfa',600,15), ('logout',60,15),
       ('member_read',60,25), ('member_write',60,15);

REVOKE ALL ON stallight_admin_private.runtime_gate, stallight_admin_private.admin_principals,
  stallight_admin_private.permission_grants, stallight_admin_private.platform_member_grants, stallight_admin_private.pending_auth,
  stallight_admin_private.admin_sessions, stallight_admin_private.admin_session_audit,
  stallight_admin_private.request_quota FROM PUBLIC, anon, authenticated, service_role;

-- API groups can only execute fixed functions. The executor has no LOGIN and
-- receives table privileges only for the state transitions it implements.
GRANT SELECT ON stallight_admin_private.runtime_gate, stallight_admin_private.admin_principals,
  stallight_admin_private.permission_grants, stallight_admin_private.platform_member_grants, stallight_admin_private.request_quota,
  stallight_admin_private.admin_sessions TO stallight_admin_identity_executor;
GRANT SELECT, INSERT, DELETE ON stallight_admin_private.pending_auth TO stallight_admin_identity_executor;
GRANT INSERT ON stallight_admin_private.admin_sessions, stallight_admin_private.admin_session_audit TO stallight_admin_identity_executor;
GRANT UPDATE(revoked_at,last_seen_at,key_id,nonce,ciphertext,tag,refresh_generation,refresh_lease,refresh_lease_until) ON stallight_admin_private.admin_sessions TO stallight_admin_identity_executor;
GRANT UPDATE(opened_at,hits) ON stallight_admin_private.request_quota TO stallight_admin_identity_executor;

CREATE FUNCTION stallight_admin_private.capture_admin_quota(p_bucket text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  n timestamptz := clock_timestamp();
BEGIN
  -- Logout stays available during an emergency stop.
  IF p_bucket IS DISTINCT FROM 'logout' AND NOT EXISTS
     (SELECT FROM stallight_admin_private.runtime_gate WHERE enabled) THEN
    RETURN NULL;
  END IF;
  UPDATE stallight_admin_private.request_quota q
    SET opened_at = CASE WHEN q.opened_at IS NULL OR q.opened_at + make_interval(secs => q.window_seconds) <= n THEN n ELSE q.opened_at END,
        hits = CASE WHEN q.opened_at IS NULL OR q.opened_at + make_interval(secs => q.window_seconds) <= n THEN 1 ELSE q.hits + 1 END
    WHERE q.bucket=p_bucket AND (q.opened_at IS NULL OR (q.opened_at <= n AND
      (q.opened_at + make_interval(secs => q.window_seconds) <= n OR q.hits < q.max_hits)));
  RETURN FOUND;
END
$fn$;

CREATE FUNCTION stallight_admin_private.store_admin_pending(p_digest text,p_exp bigint,p_nonce text,p_ciphertext text,p_tag text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  n bigint := floor(extract(epoch FROM clock_timestamp())*1000);
BEGIN
  PERFORM pg_advisory_xact_lock(78261204, 1);
  IF p_exp IS NULL OR p_exp<=n OR p_exp>n+300250 OR NOT EXISTS
     (SELECT FROM stallight_admin_private.runtime_gate WHERE enabled) THEN RETURN false; END IF;
  INSERT INTO stallight_admin_private.pending_auth(digest,expires_at_ms,nonce,ciphertext,tag)
    VALUES (p_digest,p_exp,p_nonce,p_ciphertext,p_tag)
    ON CONFLICT DO NOTHING;
  RETURN FOUND;
END
$fn$;

CREATE FUNCTION stallight_admin_private.consume_admin_pending(p_digest text)
RETURNS TABLE(expires_at_ms bigint,nonce text,ciphertext text,tag text)
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $fn$
  WITH taken AS (
    DELETE FROM stallight_admin_private.pending_auth p WHERE p.digest=p_digest
    RETURNING p.expires_at_ms,p.nonce,p.ciphertext,p.tag,p.database_deadline
  )
  SELECT t.expires_at_ms,t.nonce,t.ciphertext,t.tag FROM taken t
    WHERE t.expires_at_ms>floor(extract(epoch FROM clock_timestamp())*1000) AND t.database_deadline>clock_timestamp()
    AND EXISTS (SELECT FROM stallight_admin_private.runtime_gate WHERE enabled);
$fn$;

CREATE FUNCTION stallight_admin_private.issue_admin_session(p_id uuid,p_digest text,p_subject uuid,p_session uuid,
  p_issued timestamptz,p_expires timestamptz,p_key text,p_nonce text,p_ciphertext text,p_tag text,p_refresh boolean DEFAULT false)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  n timestamptz := clock_timestamp();
BEGIN
  PERFORM pg_advisory_xact_lock(78261204, 1);
  IF p_issued IS NULL OR p_issued>n+interval '250 milliseconds' OR p_issued<n-interval '10 seconds' OR p_expires IS NULL
     OR p_expires<=n OR p_expires>n+interval '60 minutes' OR p_expires>p_issued+interval '60 minutes' THEN RETURN false; END IF;
  INSERT INTO stallight_admin_private.admin_sessions
    (id,principal_id,provider_session_id,digest,issued_at,last_seen_at,expires_at,key_id,nonce,ciphertext,tag,refresh_generation)
  SELECT p_id,p.id,p_session,p_digest,p_issued,p_issued,p_expires,p_key,p_nonce,p_ciphertext,p_tag,CASE WHEN p_refresh THEN 0 END
  FROM stallight_admin_private.admin_principals p
  WHERE p.provider_user_id=p_subject AND p.active
    AND EXISTS (SELECT FROM stallight_admin_private.runtime_gate WHERE enabled)
    AND (EXISTS (SELECT FROM stallight_admin_private.permission_grants g WHERE g.principal_id=p.id AND g.capability='member.read_minimal')
      OR EXISTS (SELECT FROM stallight_admin_private.platform_member_grants g WHERE g.principal_id=p.id AND g.capability='member.manage_platform'))
  ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO stallight_admin_private.admin_session_audit(session_id,event) VALUES (p_id,'issued');
  RETURN true;
END
$fn$;

CREATE FUNCTION stallight_admin_private.load_admin_session(p_digest text)
RETURNS TABLE(id uuid,provider_user_id uuid,provider_session_id uuid,issued_at timestamptz,expires_at timestamptz,
  key_id text,nonce text,ciphertext text,tag text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $fn$
  SELECT s.id,p.provider_user_id,s.provider_session_id,s.issued_at,s.expires_at,s.key_id,s.nonce,s.ciphertext,s.tag
  FROM stallight_admin_private.admin_sessions s JOIN stallight_admin_private.admin_principals p ON p.id=s.principal_id
  WHERE s.digest=p_digest AND s.refresh_generation IS NULL AND p.active AND s.revoked_at IS NULL AND s.expires_at>statement_timestamp()
    AND s.last_seen_at>statement_timestamp()-interval '30 minutes' AND s.last_seen_at<=statement_timestamp()
    AND EXISTS (SELECT FROM stallight_admin_private.runtime_gate WHERE enabled);
$fn$;

CREATE FUNCTION stallight_admin_private.current_admin_grants(p_digest text,p_subject uuid,p_session uuid)
RETURNS TABLE(principal_id uuid,owner_id uuid,capability text,issued_at timestamptz,last_seen_at timestamptz,expires_at timestamptz)
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $fn$
  WITH live AS (
    UPDATE stallight_admin_private.admin_sessions s SET last_seen_at=statement_timestamp()
    FROM stallight_admin_private.admin_principals p
    WHERE s.digest=p_digest AND s.principal_id=p.id AND p.active AND p.provider_user_id=p_subject
      AND s.provider_session_id=p_session AND s.revoked_at IS NULL AND s.refresh_lease IS NULL AND s.expires_at>statement_timestamp()
      AND s.last_seen_at>statement_timestamp()-interval '30 minutes' AND s.last_seen_at<=statement_timestamp()
      AND EXISTS (SELECT FROM stallight_admin_private.runtime_gate WHERE enabled)
    RETURNING s.principal_id,s.issued_at,s.last_seen_at,s.expires_at
  )
  SELECT s.principal_id,g.owner_id,g.capability,s.issued_at,s.last_seen_at,s.expires_at
  FROM live s JOIN stallight_admin_private.permission_grants g ON g.principal_id=s.principal_id
  UNION ALL
  SELECT s.principal_id,NULL::uuid,g.capability,s.issued_at,s.last_seen_at,s.expires_at
  FROM live s JOIN stallight_admin_private.platform_member_grants g ON g.principal_id=s.principal_id;
$fn$;

CREATE FUNCTION stallight_admin_private.end_admin_session(p_digest text,p_pending text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  WITH revoked AS (
    UPDATE stallight_admin_private.admin_sessions SET revoked_at=clock_timestamp(),ciphertext='revoked',
      refresh_lease=NULL,refresh_lease_until=NULL
    WHERE digest=p_digest AND revoked_at IS NULL RETURNING id
  )
  INSERT INTO stallight_admin_private.admin_session_audit(session_id,event)
  SELECT id,'revoked' FROM revoked;
  DELETE FROM stallight_admin_private.pending_auth WHERE digest=p_pending;
  RETURN true;
END
$fn$;

CREATE FUNCTION stallight_admin_private.claim_admin_refresh(p_digest text,p_lease uuid)
RETURNS TABLE(id uuid,provider_user_id uuid,provider_session_id uuid,issued_at timestamptz,expires_at timestamptz,
  key_id text,nonce text,ciphertext text,tag text,refresh_generation integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='750ms' AS $fn$
BEGIN
  IF p_lease IS NULL THEN RETURN; END IF;
  WITH abandoned AS (
    UPDATE stallight_admin_private.admin_sessions s SET revoked_at=clock_timestamp(),ciphertext='revoked',
      refresh_lease=NULL,refresh_lease_until=NULL
    WHERE s.digest=p_digest AND s.revoked_at IS NULL AND s.refresh_lease_until<=clock_timestamp() RETURNING s.id
  )
  INSERT INTO stallight_admin_private.admin_session_audit(session_id,event)
    SELECT a.id,'revoked' FROM abandoned a;
  RETURN QUERY UPDATE stallight_admin_private.admin_sessions s
    SET refresh_lease=p_lease,refresh_lease_until=clock_timestamp()+interval '15 seconds'
  FROM stallight_admin_private.admin_principals p
  WHERE s.digest=p_digest AND s.refresh_generation IS NOT NULL AND s.refresh_lease IS NULL
    AND s.principal_id=p.id AND p.active AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
    AND s.last_seen_at>clock_timestamp()-interval '30 minutes' AND s.last_seen_at<=clock_timestamp()
    AND EXISTS (SELECT FROM stallight_admin_private.runtime_gate WHERE enabled)
  RETURNING s.id,p.provider_user_id,s.provider_session_id,s.issued_at,s.expires_at,s.key_id,s.nonce,s.ciphertext,s.tag,s.refresh_generation;
END
$fn$;

CREATE FUNCTION stallight_admin_private.complete_admin_refresh(p_digest text,p_lease uuid,p_revision integer,
  p_key text,p_nonce text,p_ciphertext text,p_tag text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET lock_timeout='750ms' AS $fn$
BEGIN
  UPDATE stallight_admin_private.admin_sessions s SET refresh_generation=p_revision+1,
    key_id=p_key,nonce=p_nonce,ciphertext=p_ciphertext,tag=p_tag,refresh_lease=NULL,refresh_lease_until=NULL
  FROM stallight_admin_private.admin_principals p
  WHERE s.digest=p_digest AND s.refresh_generation=p_revision AND s.refresh_lease=p_lease
    AND s.refresh_lease_until>clock_timestamp() AND s.principal_id=p.id AND p.active
    AND s.revoked_at IS NULL AND s.expires_at>clock_timestamp()
    AND EXISTS (SELECT FROM stallight_admin_private.runtime_gate WHERE enabled);
  RETURN FOUND;
END
$fn$;

CREATE FUNCTION stallight_admin_private.admin_runtime_available() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (SELECT FROM stallight_admin_private.runtime_gate WHERE enabled);
$$;
ALTER FUNCTION stallight_admin_private.admin_runtime_available() OWNER TO stallight_admin_identity_executor;
REVOKE ALL ON FUNCTION stallight_admin_private.admin_runtime_available() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION stallight_admin_private.admin_runtime_available() TO stallight_admin_session_api;

ALTER FUNCTION stallight_admin_private.claim_admin_refresh(text,uuid) OWNER TO stallight_admin_identity_executor;
ALTER FUNCTION stallight_admin_private.complete_admin_refresh(text,uuid,integer,text,text,text,text) OWNER TO stallight_admin_identity_executor;
REVOKE ALL ON FUNCTION stallight_admin_private.claim_admin_refresh(text,uuid),
  stallight_admin_private.complete_admin_refresh(text,uuid,integer,text,text,text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION stallight_admin_private.claim_admin_refresh(text,uuid),
  stallight_admin_private.complete_admin_refresh(text,uuid,integer,text,text,text,text) TO stallight_admin_session_api;

ALTER FUNCTION stallight_admin_private.capture_admin_quota(text) OWNER TO stallight_admin_identity_executor;
ALTER FUNCTION stallight_admin_private.store_admin_pending(text,bigint,text,text,text) OWNER TO stallight_admin_identity_executor;
ALTER FUNCTION stallight_admin_private.consume_admin_pending(text) OWNER TO stallight_admin_identity_executor;
ALTER FUNCTION stallight_admin_private.issue_admin_session(uuid,text,uuid,uuid,timestamptz,timestamptz,text,text,text,text,boolean) OWNER TO stallight_admin_identity_executor;
ALTER FUNCTION stallight_admin_private.load_admin_session(text) OWNER TO stallight_admin_identity_executor;
ALTER FUNCTION stallight_admin_private.current_admin_grants(text,uuid,uuid) OWNER TO stallight_admin_identity_executor;
ALTER FUNCTION stallight_admin_private.end_admin_session(text,text) OWNER TO stallight_admin_identity_executor;
REVOKE ALL ON FUNCTION stallight_admin_private.capture_admin_quota(text),
  stallight_admin_private.store_admin_pending(text,bigint,text,text,text), stallight_admin_private.consume_admin_pending(text),
  stallight_admin_private.issue_admin_session(uuid,text,uuid,uuid,timestamptz,timestamptz,text,text,text,text,boolean),
  stallight_admin_private.load_admin_session(text), stallight_admin_private.current_admin_grants(text,uuid,uuid),
  stallight_admin_private.end_admin_session(text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION stallight_admin_private.capture_admin_quota(text) TO stallight_admin_quota_api;
GRANT EXECUTE ON FUNCTION stallight_admin_private.store_admin_pending(text,bigint,text,text,text),
  stallight_admin_private.consume_admin_pending(text),
  stallight_admin_private.issue_admin_session(uuid,text,uuid,uuid,timestamptz,timestamptz,text,text,text,text,boolean),
  stallight_admin_private.load_admin_session(text), stallight_admin_private.current_admin_grants(text,uuid,uuid),
  stallight_admin_private.end_admin_session(text,text) TO stallight_admin_session_api;
-- Later installation steps delegate this one existing function, without
-- restoring general membership in the identity executor.
GRANT EXECUTE ON FUNCTION stallight_admin_private.current_admin_grants(text,uuid,uuid) TO postgres WITH GRANT OPTION;
REVOKE CREATE ON SCHEMA stallight_admin_private FROM stallight_admin_identity_executor;
REVOKE stallight_admin_identity_executor FROM postgres;

-- Exact member read candidate. No product writes, public endpoint or sample grants.
DO $install$
BEGIN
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

-- Disabled-by-default Free / administrator Pro write candidate; review only.
DO $preflight$
BEGIN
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

GRANT USAGE ON SCHEMA deletion_engine_private TO stallight_admin_pro_executor;
GRANT EXECUTE ON FUNCTION deletion_engine_private.assert_rpc(jsonb) TO stallight_admin_pro_executor;
DO $reviewed_delta$
DECLARE baseline pg_temp.permission_mvp_baseline%ROWTYPE;
BEGIN
  SELECT * INTO STRICT baseline FROM pg_temp.permission_mvp_baseline;
  IF (SELECT array_agg(p.oid::regprocedure::text ORDER BY p.oid) FROM pg_proc p
      WHERE p.pronamespace='deletion_engine_private'::regnamespace
        AND has_function_privilege('stallight_admin_pro_executor',p.oid,'EXECUTE'))
      IS DISTINCT FROM ARRAY['deletion_engine_private.assert_rpc(jsonb)']
    OR EXISTS(SELECT FROM pg_class c WHERE c.relnamespace='deletion_engine_private'::regnamespace
      AND c.relkind IN ('r','p','v','m','f')
      AND (has_table_privilege('stallight_admin_pro_executor',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege('stallight_admin_pro_executor',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')))
  THEN RAISE EXCEPTION 'admin_catalog_deletion_guard_privilege_exceeds_review'; END IF;
  BEGIN
    -- Prove the exact change by removing only the reviewed public delta in a
    -- subtransaction. The deliberate exception restores all verified DDL.
    REVOKE EXECUTE ON FUNCTION deletion_engine_private.assert_rpc(jsonb) FROM stallight_admin_pro_executor;
    REVOKE USAGE ON SCHEMA deletion_engine_private FROM stallight_admin_pro_executor;
    DROP TRIGGER stallight_admin_pro_deletion_fence ON public.account_deletion_requests;
    DROP POLICY stallight_admin_exact_read_profile ON public.profiles;
    DROP POLICY stallight_admin_pro_read_profile ON public.profiles;
    DROP POLICY stallight_admin_pro_lock_profile ON public.profiles;
    DROP POLICY stallight_admin_pro_read_plan ON public.subscription_accounts;
    DROP POLICY stallight_admin_pro_insert_plan ON public.subscription_accounts;
    DROP POLICY stallight_admin_pro_update_plan ON public.subscription_accounts;
    DROP POLICY stallight_admin_pro_read_deletion ON public.account_deletion_requests;
    DROP POLICY stallight_admin_pro_read_override ON public.subscription_write_guard_owners;
    REVOKE EXECUTE ON FUNCTION public.read_subscription_account_for_actor(uuid,uuid) FROM stallight_admin_lookup_executor;
    REVOKE SELECT(id) ON public.profiles FROM stallight_admin_lookup_executor;
    REVOKE SELECT(id), UPDATE(id) ON public.profiles FROM stallight_admin_pro_executor;
    REVOKE SELECT(owner_id,plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at,updated_at),
      INSERT(owner_id,plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at),
      UPDATE(plan_code,plan_source,billing_status,entitlement_status,entitlement_ends_at)
      ON public.subscription_accounts FROM stallight_admin_pro_executor;
    REVOKE SELECT(active_actor_id,status) ON public.account_deletion_requests FROM stallight_admin_pro_executor;
    REVOKE SELECT(owner_id,enabled,allow_test_switch,test_plan_code,test_expires_at)
      ON public.subscription_write_guard_owners FROM stallight_admin_pro_executor;
    IF baseline.catalog_hash IS DISTINCT FROM (SELECT md5(jsonb_build_object(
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
      OR baseline.access_contract IS DISTINCT FROM deletion_engine_private.access_catalog()
      OR baseline.column_acl IS DISTINCT FROM pg_temp.admin_column_acl()
    THEN RAISE EXCEPTION 'admin_catalog_unreviewed_delta'; END IF;
    RAISE SQLSTATE 'P1097' USING MESSAGE='admin_catalog_verified_restore';
  EXCEPTION WHEN SQLSTATE 'P1097' THEN
    IF SQLERRM <> 'admin_catalog_verified_restore' THEN RAISE; END IF;
  END;
  UPDATE deletion_engine_private.approved_access
  SET contract=deletion_engine_private.access_catalog() WHERE contract=baseline.access_contract;
  IF NOT FOUND THEN RAISE EXCEPTION 'admin_catalog_approval_changed'; END IF;
  UPDATE deletion_release_private.installation
  SET schema_hash=(SELECT md5(jsonb_build_object(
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
    target_ack=target_ack||jsonb_build_object('permissionMvp10',jsonb_build_object(
      'version','permission-mvp-1.0-096-097-v1','sourceSha256','423335be179dac94cf3b60603c315a7bc83918b03c59118870148f0cfaaeeedf','previousSchemaHash',baseline.catalog_hash,
      'columnAclMd5',md5(pg_temp.admin_column_acl()::text)))
  WHERE schema_hash=baseline.catalog_hash;
  IF NOT FOUND THEN RAISE EXCEPTION 'admin_catalog_receipt_changed'; END IF;
  PERFORM deletion_engine_private.assert_catalog();
  IF NOT EXISTS(SELECT FROM stallight_admin_private.runtime_gate WHERE singleton AND NOT enabled)
    OR EXISTS(SELECT FROM stallight_admin_private.admin_principals)
    OR NOT EXISTS(SELECT FROM deletion_release_private.controls WHERE slot AND NOT runtime_enabled)
  THEN RAISE EXCEPTION 'admin_catalog_install_must_remain_disabled'; END IF;
END
$reviewed_delta$;
DROP FUNCTION pg_temp.admin_column_acl();
COMMIT;
