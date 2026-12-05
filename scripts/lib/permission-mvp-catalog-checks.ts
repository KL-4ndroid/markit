import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { buildPermissionMvpCatalogInstall } from './permission-mvp-catalog-install';
import { operationalRowsFingerprint } from './account-deletion-registration-compat-checks';
import { buildRegistrationCompatibility } from './account-deletion-registration-compat';

const root = 'docs/admin-console/sql/';
const ns = 'stallight_admin_private';
const read = (name: string) => readFileSync(root + name + '.sql','utf8');
type Fixture = {
  sql(source: string, role?: string): string;
  reject(source: string, error: string, role?: string): void;
  pass(message: string): void;
  insert(table: string, row: Record<string, unknown>): void;
  holdTransaction(source: string): Promise<() => Promise<void>>;
  owner: string;
  other: string;
  market: string;
};

export async function verifyPermissionMvpCatalog(f: Fixture) {
  const { sql, reject, pass, insert, owner, other, market } = f;
  const install = buildPermissionMvpCatalogInstall();
  const ack = `SET stallight.admin_install_project='fgejncfsvvsayiequubm';
    SET stallight.admin_install_target='isolated'; SET stallight.admin_install_payload='${install.sourceHash}';`;
  sql(`ALTER TABLE auth.sessions ADD COLUMN aal text,ADD COLUMN factor_id uuid,ADD COLUMN created_at timestamptz,
    ADD COLUMN refreshed_at timestamptz,ADD COLUMN not_after timestamptz;
    CREATE TABLE auth.mfa_factors(id uuid PRIMARY KEY,user_id uuid,status text,factor_type text);`);
  const snapshot = () => operationalRowsFingerprint(sql);
  const before = snapshot();
  assert.equal(sql(install.readback),'t|t|t|t|t|t|f|f|f|t');
  reject(install.sql,'admin_catalog_install_target_unverified');
  const deltaEnd = 'DO $reviewed_delta$';
  for (const ddl of [
    'CREATE FUNCTION public.admin_extra() RETURNS integer LANGUAGE sql AS \'SELECT 1\';',
    'GRANT UPDATE(email) ON public.profiles TO stallight_admin_pro_executor;',
    'ALTER TABLE public.markets DISABLE ROW LEVEL SECURITY;',
    'GRANT SELECT ON public.profiles TO stallight_admin_pro_api;',
  ]) {
    reject(ack+install.sql.replace(deltaEnd,ddl+'\n'+deltaEnd),'admin_catalog_unreviewed_delta');
    assert.equal(sql(`SELECT to_regnamespace('${ns}') IS NULL;`),'t');
  }
  const modified = install.sql.replace('DO $preflight$', 'ALTER TABLE public.profiles DISABLE ROW LEVEL SECURITY;\nDO $preflight$');
  reject(ack+modified,'admin_catalog_baseline_drift');
  assert.equal(snapshot(),before);
  pass('wrong target, baseline drift and unreviewed table, columns, grants or routine delta fail atomically');

  const bootstrap = 'permission_mvp_catalog_fixture_bootstrap';
  sql('ALTER ROLE postgres NOSUPERUSER CREATEROLE BYPASSRLS;',bootstrap);
  try {
    assert.equal(sql("SELECT rolsuper,rolcreaterole,rolbypassrls FROM pg_roles WHERE rolname=current_user;"),'f|t|t');
    sql(ack+install.sql);
  } finally {
    sql('ALTER ROLE postgres SUPERUSER;',bootstrap);
  }
  assert.equal(snapshot(),before);
  assert.equal(sql(install.readback),'t|t|t|t|t|t|t|t|t|t');
  assert.equal(sql('SELECT deletion_engine_private.assert_catalog();'),'');
  assert.equal(sql("SELECT runtime_enabled FROM deletion_release_private.controls;"),'f');
  assert.equal(sql(`SELECT enabled FROM ${ns}.runtime_gate;`),'f');
  assert.equal(sql("SELECT target_ack->'permissionMvp10'->>'sourceSha256' FROM deletion_release_private.installation;"),install.sourceHash);
  const registrationReadback = readFileSync('docs/subscription/candidate/097_deletion_compat_production_readback.sql','utf8');
  assert.equal(sql(registrationReadback),'fgejncfsvvsayiequubm|096-account-deletion-candidate-v2|t|097-account-deletion-registration-v1');
  reject(ack+install.sql,'admin_catalog_install_prerequisites_failed');
  const registration = buildRegistrationCompatibility();
  reject("SET deletion.registration_environment='isolated';"+registration.ack+registration.rollbackSql,
    'registration_compat_rollback_drift');
  assert.ok(sql(read('permission-mvp-readback-candidate')).includes('admin_runtime_available'));
  assert.equal(sql(read('provider-observer-readback')),'postgres|t|{"search_path=\\"\\""}|f|f|t|f|f|f');
  pass('actual 096/097 plus the complete Admin package preserves every seeded public/Auth row and leaves both gates closed');

  const roles = {observer:'stallight_admin_observer',session:'stallight_admin_session_api',quota:'stallight_admin_quota_api',
    lookup:'stallight_admin_lookup_api',pro:'stallight_admin_pro_api'};
  const user = (port: string) => 'admin_catalog_test_' + port;
  for (const [port, group] of Object.entries(roles)) {
    sql(`CREATE ROLE ${user(port)} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
      GRANT ${group} TO ${user(port)} WITH INHERIT TRUE, SET FALSE, ADMIN FALSE;`);
    reject(`SET ROLE ${group};`,'permission denied',user(port));
    reject(`SELECT * FROM ${ns}.admin_sessions;`,'permission denied',user(port));
    reject('SELECT * FROM auth.sessions;','permission denied',user(port));
  }
  for (const role of ['anon','authenticated','service_role']) {
    reject(`SET ROLE ${role};SELECT ${ns}.admin_runtime_available();`,'permission denied');
  }
  assert.equal(sql(`SELECT ${ns}.admin_runtime_available();`,user('session')),'f');
  reject(`SELECT ${ns}.admin_runtime_available();`,'permission denied',user('lookup'));
  reject('SELECT plan_code FROM public.subscription_accounts;','permission denied',user('pro'));
  // Effective product policy also constrains the internal, non-login executor.
  reject(`SET ROLE stallight_admin_pro_executor;
    UPDATE public.profiles SET id=id WHERE id='${owner}';`,'row-level security');
  reject(`SET ROLE stallight_admin_pro_executor;
    INSERT INTO public.subscription_accounts(owner_id,plan_code,plan_source) VALUES('${owner}','team','admin');`,'row-level security');
  pass('five independent LOGIN roles get only fixed operations; RLS denies profile updates, Team writes and client access');

  const operator=randomUUID(), member=randomUUID(), principal=randomUUID(), managedSession=randomUUID(), sid=randomUUID();
  const handle=randomBytes(32).toString('hex');
  const tokenArgs=`'${handle}','${operator}','${managedSession}'`;
  for(const id of [operator,member]) {
    sql(`INSERT INTO auth.users(id,email) VALUES('${id}','${id}@example.test');`);
    insert('profiles',{id,email:id+'@example.test',display_name:'Synthetic Admin catalog owner'});
  }
  sql(`INSERT INTO ${ns}.admin_principals VALUES('${principal}','${operator}',true);
    INSERT INTO ${ns}.platform_member_grants VALUES('${principal}','member.manage_platform');
    INSERT INTO ${ns}.provider_observation_subject VALUES(true,'${operator}',true);
    UPDATE ${ns}.runtime_gate SET enabled=true WHERE singleton;`);
  const issue=(id: string, digest: string, providerSession: string)=>sql(`WITH moment AS (SELECT clock_timestamp() AS n)
    SELECT ${ns}.issue_admin_session('${id}','${digest}','${operator}','${providerSession}',n,n+interval '15 minutes',
      'isolated',repeat('A',16),'A',repeat('A',22)) FROM moment;`,user('session'));
  assert.equal(issue(sid,handle,managedSession),'t');
  const memberRead=()=>sql(`SELECT found FROM ${ns}.read_exact_admin_member(${tokenArgs},'${member}');`,user('lookup'));
  assert.equal(memberRead(),'t');
  assert.equal(sql(`SELECT count(*) FROM ${ns}.read_exact_admin_member('${handle}','${other}','${managedSession}','${member}');`,user('lookup')),'0');
  sql(`INSERT INTO auth.sessions VALUES('${managedSession}','${operator}','aal2',NULL,now(),now(),NULL);`);
  assert.equal(sql(`SELECT assurance FROM ${ns}.observe_provider_session('${operator}','${managedSession}');`,user('observer')),'aal2');
  assert.equal(sql(`SELECT ${ns}.capture_admin_quota('password');`,user('quota')),'t');
  const nowMs="floor(extract(epoch FROM clock_timestamp())*1000)::bigint";
  const preview=(action: 'grant'|'revoke', target: string=member)=>sql(`SELECT preview_id FROM ${ns}.preview_admin_pro(${tokenArgs},'${target}','${action}',${nowMs},
    ${action==='grant' ? "clock_timestamp()+interval '7 days'" : 'NULL'},'support_resolution');`,user('pro'));
  const confirm=(id:string)=>sql(`SELECT ${ns}.confirm_admin_pro(${tokenArgs},'${id}',${nowMs});`,user('pro'));
  const first=preview('grant');
  assert.match(first,/^[a-f0-9-]{36}$/);
  const deletion = `SELECT * FROM public.bff_create_account_deletion_request('${member}',repeat('a',64),repeat('b',64),'2026-08-17','clean');`;
  const release = await f.holdTransaction(deletion);
  try {
    assert.equal(confirm(first),'');
    assert.equal(sql(`SELECT public.subscription_effective_plan('${member}');`),'free');
  } finally {
    await release();
  }
  sql(deletion);
  assert.equal(confirm(first),'');
  assert.equal(preview('grant'),'');
  assert.equal(preview('grant',owner),'');
  sql(`SELECT public.bff_cancel_account_deletion_request('${member}',id,'requested')
    FROM public.account_deletion_requests WHERE active_actor_id='${member}';`);
  const grant = confirm(preview('grant'));
  assert.match(grant,/^[a-f0-9-]{36}$/);
  assert.equal(sql(`SELECT public.subscription_effective_plan('${member}');`),'pro');
  assert.match(confirm(preview('revoke')),/^[a-f0-9-]{36}$/);
  assert.equal(sql(`SELECT public.subscription_effective_plan('${member}');`),'free');
  assert.equal(sql(`SELECT count(*) FROM ${ns}.read_admin_pro_audit(${tokenArgs},'${member}');`,user('pro')),'2');
  assert.equal(sql(`SET request.jwt.claim.sub='${owner}';SET request.jwt.claim.role='authenticated';
    SET ROLE authenticated;SELECT registration_conditions->>'tableFree' FROM public.owner_accessible_markets WHERE id='${market}';`),'rental');
  assert.equal(sql('SELECT runtime_enabled FROM deletion_release_private.controls;'),'f');
  const event = `INSERT INTO public.events(id,actor_id,market_id,type,payload,"timestamp",created_at)
    VALUES('${randomUUID()}','${owner}','${market}','market_updated',
      '{"market_id":"${market}","updates":{"registrationConditions":{"tableFree":"self"}}}',clock_timestamp(),clock_timestamp());`;
  assert.equal(sql(`BEGIN;SET LOCAL request.jwt.claim.sub='${owner}';SET LOCAL request.jwt.claim.role='authenticated';
    SET LOCAL ROLE authenticated;${event}
    SELECT registration_conditions->>'tableFree' FROM public.owner_accessible_markets WHERE id='${market}';COMMIT;`),'self');
  assert.equal(sql(`SELECT count(*) FROM public.markets WHERE owner_id='${other}' AND registration_conditions->>'tableFree'='unknown';`),'1');
  pass('exact membership, uncommitted and committed deletion protection, equipment projection and product Free/Pro effects survive');

  sql(read('permission-mvp-disable-candidate'));
  sql(read('provider-observer-disable-candidate'));
  const entitlement=sql(`SELECT to_jsonb(a) FROM public.subscription_accounts a WHERE owner_id='${member}';`);
  assert.equal(memberRead(),'');
  assert.equal(sql(`SELECT ${ns}.admin_runtime_available();`,user('session')),'f');
  reject(`SELECT * FROM ${ns}.observe_provider_session('${operator}','${managedSession}');`,'permission denied',user('observer'));
  assert.equal(sql(`SELECT revoked_at IS NOT NULL AND ciphertext='revoked' FROM ${ns}.admin_sessions WHERE id='${sid}';`),'t');
  sql(`BEGIN; SELECT deletion_engine_private.assert_catalog();
    GRANT EXECUTE ON FUNCTION ${ns}.observe_provider_session(uuid,uuid) TO stallight_admin_observer;
    UPDATE ${ns}.provider_observation_subject SET enabled=true WHERE singleton;
    UPDATE ${ns}.admin_principals SET active=true WHERE id='${principal}';
    UPDATE ${ns}.runtime_gate SET enabled=true WHERE singleton; COMMIT;`);
  assert.equal(memberRead(),'');
  assert.equal(issue(randomUUID(),randomBytes(32).toString('hex'),randomUUID()),'t');
  assert.equal(sql(`SELECT to_jsonb(a) FROM public.subscription_accounts a WHERE owner_id='${member}';`),entitlement);
  assert.equal(sql(`SELECT count(*) FROM ${ns}.pro_receipts;`),'2');
  assert.equal(sql(registrationReadback),'fgejncfsvvsayiequubm|096-account-deletion-candidate-v2|t|097-account-deletion-registration-v1');
  assert.equal(sql(install.readback),'t|t|t|t|t|t|t|t|t|t');
  pass('emergency stop and audited recovery leave existing product entitlements, revoked credentials and the deletion gate intact');

  const v11 = read('permission-mvp-team-install-candidate');
  const v11Ack = "SET stallight.plan_v11_project='fgejncfsvvsayiequubm';SET stallight.plan_v11_target='isolated';";
  reject(v11,'plan_v11_target_unverified');
  const beforeV11=snapshot();
  const newSid=randomUUID(), newDigest=randomBytes(32).toString('hex'), newProvider=randomUUID();
  assert.equal(issue(newSid,newDigest,newProvider),'t');
  const v11Args=`'${newDigest}','${operator}','${newProvider}'`;
  reject(v11Ack+v11.replace('DO $reviewed_delta$', () => "CREATE FUNCTION public.unreviewed_plan_delta() RETURNS integer LANGUAGE sql AS 'SELECT 1';\nDO $reviewed_delta$"),'plan_v11_unreviewed_delta');
  assert.equal(sql("SELECT to_regclass('stallight_admin_private.plan_previews') IS NULL;"),'t');
  sql('ALTER ROLE postgres NOSUPERUSER CREATEROLE BYPASSRLS;',bootstrap);
  try {sql(v11Ack+v11);} finally {sql('ALTER ROLE postgres SUPERUSER;',bootstrap);}
  assert.equal(snapshot(),beforeV11);
  assert.equal(sql('SELECT deletion_engine_private.assert_catalog();'),'');
  assert.equal(sql(install.readback),'t|t|t|t|t|t|t|t|t|t');
  assert.equal(sql("SELECT target_ack->'permissionMvp11'->>'version' FROM deletion_release_private.installation;"),'permission-mvp-1.1-096-097-v1');
  const nextPlan=(plan:string,until='NULL')=>sql(`SELECT preview_id FROM ${ns}.preview_admin_plan(${v11Args},'${member}','${plan}',${nowMs},${until},'approved_exception');`,user('pro'));
  const finish=(id:string)=>sql(`SELECT ${ns}.confirm_admin_plan(${v11Args},'${id}',${nowMs});`,user('pro'));
  for(const plan of ['team','pro','team','free']) {
    assert.match(finish(nextPlan(plan)),/^[a-f0-9-]{36}$/);
    assert.equal(sql(`SELECT public.subscription_effective_plan('${member}');`),plan);
  }
  assert.equal(sql(`SELECT count(*) FROM ${ns}.read_admin_plan_audit(${v11Args},'${member}');`,user('pro')),'6');
  reject(`SELECT * FROM ${ns}.plan_previews;`,'permission denied',user('pro'));
  reject(v11Ack+v11,'plan_v11_prerequisite_failed');
  assert.equal(sql('SELECT runtime_enabled FROM deletion_release_private.controls;'),'f');
  pass('1.1 exact catalog delta, unchanged pre-existing rows/ACLs, Team and permanent changes, unified audit and restricted LOGIN');
  // Exercise the actual invitation RPCs with a held owner-plan lock, not a stub.
  const staff=randomUUID(), tokenStaff=randomUUID(), relationship=randomUUID(), invitation=randomUUID();
  const invitationToken=randomBytes(24).toString('hex');
  for(const id of [staff,tokenStaff]) {
    sql(`INSERT INTO auth.users(id,email) VALUES('${id}','${id}@example.test');`);
    insert('profiles',{id,email:id+'@example.test',display_name:'Synthetic Team invitation'});
  }
  insert('staff_relationships',{id:relationship,owner_id:member,staff_id:staff,staff_email:staff+'@example.test',role:'viewer',status:'pending',permissions:{can_view:true,can_edit:false,infoLevel:0}});
  insert('staff_invitations',{id:invitation,owner_id:member,token:invitationToken,expires_at:new Date(Date.now()+86400000).toISOString()});
  const asUser=(id:string,statement:string)=>`BEGIN; SET LOCAL request.jwt.claim.sub='${id}'; SET LOCAL request.jwt.claim.role='authenticated'; SET LOCAL ROLE authenticated; ${statement}; COMMIT;`;
  assert.match(finish(nextPlan('team')),/^[a-f0-9-]{36}$/);
  const downgrade=nextPlan('pro');
  const held=await f.holdTransaction(`SELECT pg_advisory_xact_lock(hashtextextended('staff-plan:${member}',0));`);
  try {
    for(const [actor,statement] of [
      [member,'SELECT public.create_staff_invitation()'],
      [member,`SELECT public.invite_staff_member('${tokenStaff}@example.test')`],
      [staff,`SELECT public.accept_staff_email_invitation('${relationship}')`],
      [tokenStaff,`SELECT public.accept_invitation_and_bind('${invitationToken}','${tokenStaff}')`],
    ]) reject(asUser(actor,statement),'staff_plan_changed_retry');
    assert.equal(finish(downgrade),'');
  } finally {await held();}
  assert.match(finish(downgrade),/^[a-f0-9-]{36}$/);
  reject(asUser(staff,`SELECT public.accept_staff_email_invitation('${relationship}')`),'active Team subscription');
  assert.ok(sql(asUser(tokenStaff,`SELECT success FROM public.accept_invitation_and_bind('${invitationToken}','${tokenStaff}')`)).endsWith('f'));
  assert.equal(sql(`SELECT status FROM public.staff_relationships WHERE id='${relationship}'`),'pending');
  assert.equal(sql(`SELECT count(*) FROM public.staff_invitations WHERE id='${invitation}'`),'1');
  assert.equal(sql('SELECT deletion_engine_private.assert_catalog();'),'');
  pass('real invitation creation and acceptance serialize against Team change; pending invitations retain data and cannot activate on Pro');
  const directory=read('permission-mvp-member-directory-install-candidate');
  const directoryAck="SET stallight.directory_project='fgejncfsvvsayiequubm';SET stallight.directory_target='isolated';";
  reject(directory,'directory_target_unverified');
  const directoryBefore=snapshot();
  reject(directoryAck+directory.replace('DO $reviewed_delta$',()=>"GRANT SELECT(email) ON public.profiles TO stallight_admin_pro_api;\nDO $reviewed_delta$"),'directory_unreviewed_delta');
  assert.equal(sql("SELECT to_regclass('stallight_admin_private.member_directory_audit') IS NULL;"),'t');
  sql('ALTER ROLE postgres NOSUPERUSER CREATEROLE BYPASSRLS;',bootstrap);
  try {sql(directoryAck+directory);} finally {sql('ALTER ROLE postgres SUPERUSER;',bootstrap);}
  assert.equal(snapshot(),directoryBefore);
  assert.equal(sql(install.readback),'t|t|t|t|t|t|t|t|t|t');
  const list=(query:string,index:number,tokenArgs=v11Args,role=user('lookup'))=>sql(`SELECT jsonb_build_object('members',members,'total',total) FROM ${ns}.list_admin_members(${tokenArgs},'${query.replaceAll("'","''")}',${index});`,role);
  for(let n=0;n<26;n++){
    const id=randomUUID();
    sql(`INSERT INTO auth.users(id,email) VALUES('${id}','directory-${n}@example.test');`);
    insert('profiles',{id,email:'directory-'+n+'@example.test',display_name:'目錄驗收 '+n});
  }
  const firstPage=JSON.parse(list('目錄驗收',0)),secondPage=JSON.parse(list('目錄驗收',1));
  assert.equal(firstPage.total,26);assert.equal(firstPage.members.length,25);assert.equal(secondPage.members.length,1);
  assert.equal(new Set([...firstPage.members,...secondPage.members].map(m=>m.id)).size,26);
  assert.equal(JSON.parse(list('DIRECTORY-17@',0)).total,1);
  assert.equal(JSON.parse(list(firstPage.members[0].id,0)).total,1);
  assert.equal(JSON.parse(list('%',0)).total,0);
  assert.equal(JSON.parse(list("'",0)).total,0);
  assert.equal(list('x',-1),'');
  assert.equal(list('x'.repeat(255),0),'');
  assert.equal(list('',0,tokenArgs),''); // revoked original session
  reject(`SELECT * FROM ${ns}.list_admin_members(${v11Args},'',0);`,'permission denied',user('pro'));
  reject('SELECT email FROM public.profiles;','permission denied',user('lookup'));
  for(const role of ['anon','authenticated','service_role']) reject(`SET ROLE ${role};SELECT * FROM ${ns}.list_admin_members(${v11Args},'',0);`,'permission denied');
  sql(`DELETE FROM ${ns}.platform_member_grants WHERE principal_id='${principal}';INSERT INTO ${ns}.permission_grants(principal_id,owner_id,capability) VALUES('${principal}','${member}','member.read_minimal');`);
  assert.equal(list('',0),'');
  sql(`DELETE FROM ${ns}.permission_grants WHERE principal_id='${principal}';INSERT INTO ${ns}.platform_member_grants VALUES('${principal}','member.manage_platform');`);
  assert.equal(sql(`SELECT count(*) FROM ${ns}.member_directory_audit;`),'6');
  assert.equal(sql('SELECT deletion_engine_private.assert_catalog();'),'');
  pass('member directory: exact catalog delta, paginated literal name/email/UUID search, audit, scoped/ordinary/revoked denial and no direct profile access');


}
