-- Emergency observer stop. Retains principals, product entitlements and audit.
BEGIN;
UPDATE stallight_admin_private.provider_observation_subject SET enabled = false WHERE singleton;
REVOKE EXECUTE ON FUNCTION stallight_admin_private.observe_provider_session(uuid, uuid) FROM stallight_admin_observer;
COMMIT;
