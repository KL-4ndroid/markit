-- Permission MVP identity/storage candidate. Review only. Requires the observer install.
BEGIN;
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
  stallight_admin_private.permission_grants, stallight_admin_private.pending_auth,
  stallight_admin_private.admin_sessions, stallight_admin_private.admin_session_audit,
  stallight_admin_private.request_quota FROM PUBLIC, anon, authenticated, service_role;

-- API groups can only execute fixed functions. The executor has no LOGIN and
-- receives table privileges only for the state transitions it implements.
GRANT SELECT ON stallight_admin_private.runtime_gate, stallight_admin_private.admin_principals,
  stallight_admin_private.permission_grants, stallight_admin_private.request_quota,
  stallight_admin_private.admin_sessions TO stallight_admin_identity_executor;
GRANT SELECT, INSERT, DELETE ON stallight_admin_private.pending_auth TO stallight_admin_identity_executor;
GRANT INSERT ON stallight_admin_private.admin_sessions, stallight_admin_private.admin_session_audit TO stallight_admin_identity_executor;
GRANT UPDATE(revoked_at,last_seen_at) ON stallight_admin_private.admin_sessions TO stallight_admin_identity_executor;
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
  p_issued timestamptz,p_expires timestamptz,p_key text,p_nonce text,p_ciphertext text,p_tag text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
DECLARE
  n timestamptz := clock_timestamp();
BEGIN
  PERFORM pg_advisory_xact_lock(78261204, 1);
  IF p_issued IS NULL OR p_issued>n+interval '250 milliseconds' OR p_issued<n-interval '10 seconds' OR p_expires IS NULL
     OR p_expires<=n OR p_expires>n+interval '60 minutes' OR p_expires>p_issued+interval '60 minutes' THEN RETURN false; END IF;
  INSERT INTO stallight_admin_private.admin_sessions
    (id,principal_id,provider_session_id,digest,issued_at,last_seen_at,expires_at,key_id,nonce,ciphertext,tag)
  SELECT p_id,p.id,p_session,p_digest,p_issued,p_issued,p_expires,p_key,p_nonce,p_ciphertext,p_tag
  FROM stallight_admin_private.admin_principals p
  WHERE p.provider_user_id=p_subject AND p.active
    AND EXISTS (SELECT FROM stallight_admin_private.runtime_gate WHERE enabled)
    AND EXISTS (SELECT FROM stallight_admin_private.permission_grants g WHERE g.principal_id=p.id AND g.capability='member.read_minimal')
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
  WHERE s.digest=p_digest AND p.active AND s.revoked_at IS NULL AND s.expires_at>statement_timestamp()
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
      AND s.provider_session_id=p_session AND s.revoked_at IS NULL AND s.expires_at>statement_timestamp()
      AND s.last_seen_at>statement_timestamp()-interval '30 minutes' AND s.last_seen_at<=statement_timestamp()
      AND EXISTS (SELECT FROM stallight_admin_private.runtime_gate WHERE enabled)
    RETURNING s.principal_id,s.issued_at,s.last_seen_at,s.expires_at
  )
  SELECT s.principal_id,g.owner_id,g.capability,s.issued_at,s.last_seen_at,s.expires_at
  FROM live s JOIN stallight_admin_private.permission_grants g ON g.principal_id=s.principal_id;
$fn$;

CREATE FUNCTION stallight_admin_private.end_admin_session(p_digest text,p_pending text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $fn$
BEGIN
  WITH revoked AS (
    UPDATE stallight_admin_private.admin_sessions SET revoked_at=clock_timestamp()
    WHERE digest=p_digest AND revoked_at IS NULL RETURNING id
  )
  INSERT INTO stallight_admin_private.admin_session_audit(session_id,event)
  SELECT id,'revoked' FROM revoked;
  DELETE FROM stallight_admin_private.pending_auth WHERE digest=p_pending;
  RETURN true;
END
$fn$;

ALTER FUNCTION stallight_admin_private.capture_admin_quota(text) OWNER TO stallight_admin_identity_executor;
ALTER FUNCTION stallight_admin_private.store_admin_pending(text,bigint,text,text,text) OWNER TO stallight_admin_identity_executor;
ALTER FUNCTION stallight_admin_private.consume_admin_pending(text) OWNER TO stallight_admin_identity_executor;
ALTER FUNCTION stallight_admin_private.issue_admin_session(uuid,text,uuid,uuid,timestamptz,timestamptz,text,text,text,text) OWNER TO stallight_admin_identity_executor;
ALTER FUNCTION stallight_admin_private.load_admin_session(text) OWNER TO stallight_admin_identity_executor;
ALTER FUNCTION stallight_admin_private.current_admin_grants(text,uuid,uuid) OWNER TO stallight_admin_identity_executor;
ALTER FUNCTION stallight_admin_private.end_admin_session(text,text) OWNER TO stallight_admin_identity_executor;
REVOKE ALL ON FUNCTION stallight_admin_private.capture_admin_quota(text),
  stallight_admin_private.store_admin_pending(text,bigint,text,text,text), stallight_admin_private.consume_admin_pending(text),
  stallight_admin_private.issue_admin_session(uuid,text,uuid,uuid,timestamptz,timestamptz,text,text,text,text),
  stallight_admin_private.load_admin_session(text), stallight_admin_private.current_admin_grants(text,uuid,uuid),
  stallight_admin_private.end_admin_session(text,text) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION stallight_admin_private.capture_admin_quota(text) TO stallight_admin_quota_api;
GRANT EXECUTE ON FUNCTION stallight_admin_private.store_admin_pending(text,bigint,text,text,text),
  stallight_admin_private.consume_admin_pending(text),
  stallight_admin_private.issue_admin_session(uuid,text,uuid,uuid,timestamptz,timestamptz,text,text,text,text),
  stallight_admin_private.load_admin_session(text), stallight_admin_private.current_admin_grants(text,uuid,uuid),
  stallight_admin_private.end_admin_session(text,text) TO stallight_admin_session_api;
-- Later installation steps delegate this one existing function, without
-- restoring general membership in the identity executor.
GRANT EXECUTE ON FUNCTION stallight_admin_private.current_admin_grants(text,uuid,uuid) TO postgres WITH GRANT OPTION;
REVOKE CREATE ON SCHEMA stallight_admin_private FROM stallight_admin_identity_executor;
REVOKE stallight_admin_identity_executor FROM postgres;
COMMIT;
