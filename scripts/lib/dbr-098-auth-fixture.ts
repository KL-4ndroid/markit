// Pure SQL source, shared by disposable runner and static regression tests.
// The tagged dollar quotes are literal, not String.replace replacement tokens.
export function dbrFixtureAuthSql(http:boolean):string {
  const uid=http
    ? "SELECT coalesce(nullif(current_setting('request.jwt.claim.sub',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid"
    : "SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid";
  const role=http
    ? "SELECT coalesce(nullif(current_setting('request.jwt.claim.role',true),''),nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'role')"
    : "SELECT current_setting('request.jwt.claim.role',true)";
  const create=http?'CREATE OR REPLACE FUNCTION':'CREATE FUNCTION';
  return create+' auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $dbr_uid$'+uid+'$dbr_uid$;\n'
    +create+' auth.role() RETURNS text LANGUAGE sql STABLE AS $dbr_role$'+role+'$dbr_role$;\n'
    +'GRANT USAGE ON SCHEMA auth TO anon,authenticated,service_role;';
}
