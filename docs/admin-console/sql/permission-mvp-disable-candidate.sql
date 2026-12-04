-- Emergency stop after installing the identity candidate. Keep product plans and evidence.
BEGIN;
SELECT pg_advisory_xact_lock(78261204, 1);
UPDATE stallight_admin_private.runtime_gate SET enabled=false WHERE singleton;
UPDATE stallight_admin_private.admin_principals SET active=false WHERE active;
UPDATE stallight_admin_private.provider_observation_subject SET enabled=false WHERE singleton;
REVOKE EXECUTE ON FUNCTION stallight_admin_private.observe_provider_session(uuid,uuid) FROM stallight_admin_observer;
DELETE FROM stallight_admin_private.pending_auth;
WITH revoked AS (
  UPDATE stallight_admin_private.admin_sessions SET revoked_at=clock_timestamp(),ciphertext='revoked',refresh_lease=NULL,refresh_lease_until=NULL
  WHERE revoked_at IS NULL RETURNING id
)
INSERT INTO stallight_admin_private.admin_session_audit(session_id,event)
SELECT id,'revoked' FROM revoked;
COMMIT;
