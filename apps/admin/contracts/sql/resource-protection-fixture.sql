-- Disposable resource timeout rehearsal; no product schema or production grant.
BEGIN;
CREATE ROLE fixture_resource_worker NOLOGIN;
GRANT USAGE ON SCHEMA admin_fixture TO fixture_resource_worker;
CREATE TABLE admin_fixture.resource_probe(id integer PRIMARY KEY,value integer NOT NULL);
INSERT INTO admin_fixture.resource_probe VALUES(1,0),(2,0);
ALTER TABLE admin_fixture.resource_probe ENABLE ROW LEVEL SECURITY;
CREATE POLICY resource_worker_read ON admin_fixture.resource_probe FOR SELECT TO fixture_resource_worker USING(true);
CREATE POLICY resource_worker_update ON admin_fixture.resource_probe FOR UPDATE TO fixture_resource_worker USING(true) WITH CHECK(true);
GRANT SELECT,UPDATE(value) ON admin_fixture.resource_probe TO fixture_resource_worker;
COMMIT;
