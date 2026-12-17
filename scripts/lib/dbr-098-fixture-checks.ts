// Only invoked by the existing disposable network-none PostgreSQL fixture runner.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { randomUUID, randomBytes } from 'node:crypto';
import { buildDbr098Fixture, DBR098_SOURCE } from './dbr-098-fixture-compat';
import { operationalRowsFingerprint } from './account-deletion-registration-compat-checks';
import { migrationCatalogSql } from './account-deletion-migration';

type Fixture = {
  sql(source: string): string; reject(source: string, code: string): void; pass(message: string): void;
  owner: string; other: string; market: string;
  holdTransaction(source: string): Promise<() => Promise<void>>;
  fullBaseline?: boolean;
  activeAdmin?: boolean;
  sqlAs?:(source:string,role:string)=>string;
  realStaff?:{id:string;email:string};
  httpProbe?:(phase:'before'|'after',journal:string)=>Promise<void>;
  insert(table: string, row: Record<string, unknown>): void;
};
export async function verifyDbr098Fixture(f: Fixture) {
  const { sql, reject, pass, owner, other, market } = f;
  const c = buildDbr098Fixture(f.fullBaseline === true,f.activeAdmin === true);
  const readState = () => sql("SET search_path=public,pg_catalog; SELECT jsonb_build_object('catalog',deletion_engine_private.access_catalog(),'approved',(SELECT contract FROM deletion_engine_private.approved_access),'schema',("+migrationCatalogSql()+"),'installation',(SELECT to_jsonb(i) FROM deletion_release_private.installation i),'controls',(SELECT jsonb_agg(to_jsonb(c)) FROM deletion_release_private.controls c))::text;");
  const hashData = () => operationalRowsFingerprint(sql);
  const journal = randomUUID(), mutation = randomUUID();
  const fixtureRows = "INSERT INTO public.market_journals(id,owner_id,market_id,author_id,body,revision,mutation_id,created_at,updated_at) VALUES ('"+journal+"','"+owner+"','"+market+"','"+owner+"','Synthetic DBR journal',1,'"+mutation+"',clock_timestamp(),clock_timestamp());";
  // Persist a synthetic journal in the disposable database so conservation
  // checks cover an actual pre-existing journal across install and inverse.
  sql(fixtureRows);
  const staff = f.realStaff?.id??randomUUID();
  if (f.fullBaseline) {
    if(!f.realStaff) sql("INSERT INTO auth.users(id,email) VALUES('"+staff+"','"+staff+"@example.test');");
    f.insert('profiles',{id:staff,email:f.realStaff?.email??staff+'@example.test',display_name:'Synthetic DBR staff'});
    f.insert('staff_relationships',{owner_id:owner,staff_id:staff,staff_email:f.realStaff?.email??staff+'@example.test',status:'active',role:'operator',permissions:{can_view:true,can_edit:true,infoLevel:2}});
  }
  // The HTTP variant explicitly models the observed hosted Admin ON state.
  // Issue a synthetic session through its restricted LOGIN role and use actual
  // plan RPCs, not a fabricated Admin result. Target the existing Free owner;
  // any attempted confirmation during a held transaction is rolled back.
  let admin: {confirm:string; role:string}|undefined;
  const gateState=()=>sql("SELECT (SELECT enabled FROM stallight_admin_private.runtime_gate WHERE singleton)||':'||(SELECT runtime_enabled FROM deletion_release_private.controls WHERE slot);");
  if(f.activeAdmin){
    assert.ok(f.fullBaseline&&f.sqlAs);
    assert.equal(gateState(),'false:false');
    const ns='stallight_admin_private', role='dbr_admin_plan_login',sessionRole='dbr_admin_session_login';
    const principal=randomUUID(), sid=randomUUID(), provider=randomUUID(), digest=randomBytes(32).toString('hex');
    const args="'"+digest+"','"+staff+"','"+provider+"'";
    // Staff is an existing synthetic GoTrue user; platform authorization comes
    // from separate Admin grants, not the product staff relationship.
    sql(`CREATE ROLE ${role} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
      GRANT stallight_admin_pro_api TO ${role} WITH INHERIT TRUE, SET FALSE, ADMIN FALSE;
      CREATE ROLE ${sessionRole} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
      GRANT stallight_admin_session_api TO ${sessionRole} WITH INHERIT TRUE, SET FALSE, ADMIN FALSE;
      INSERT INTO ${ns}.admin_principals VALUES('${principal}','${staff}',true);
      INSERT INTO ${ns}.platform_member_grants VALUES('${principal}','member.manage_platform');
      UPDATE ${ns}.runtime_gate SET enabled=true WHERE singleton;`);
    assert.equal(gateState(),'true:false');
    assert.equal(f.sqlAs(`WITH moment AS (SELECT clock_timestamp() AS n)
      SELECT ${ns}.issue_admin_session('${sid}','${digest}','${staff}','${provider}',n,n+interval '15 minutes','isolated',repeat('A',16),'A',repeat('A',22)) FROM moment;`,sessionRole),'t');
    const mfa="floor(extract(epoch FROM clock_timestamp())*1000)::bigint";
    assert.equal(sql(`SELECT public.subscription_effective_plan('${other}');`),'free');
    const preview=f.sqlAs(`SELECT preview_id FROM ${ns}.preview_admin_plan(${args},'${other}','pro',${mfa},NULL,'approved_exception');`,role);
    assert.match(preview,/^[a-f0-9-]{36}$/);
    admin={role,confirm:`SELECT ${ns}.confirm_admin_plan(${args},'${preview}',${mfa})`};
    pass('DBR098 active Admin: real restricted LOGIN session and plan preview seeded; Admin ON, deletion OFF');
  }
  // Capture private rows too, excluding only the two intentional receipt/contract
  // changes. All content is synthetic and only digests leave the SQL session.
  const privateState = () => sql(`BEGIN;
    CREATE FUNCTION pg_temp.dbr_private_hash() RETURNS jsonb LANGUAGE plpgsql AS $hash$
    DECLARE r record; d text; result jsonb := '{}'::jsonb;
    BEGIN
      FOR r IN SELECT n.nspname,c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
       WHERE (n.nspname LIKE 'deletion_%' OR n.nspname='stallight_admin_private') AND c.relkind='r'
       AND (n.nspname,c.relname) NOT IN (('deletion_release_private','installation'),('deletion_engine_private','approved_access'))
      LOOP
        EXECUTE format('SELECT md5(coalesce(string_agg(to_jsonb(t)::text, E''\\n'' ORDER BY to_jsonb(t)::text),'''')) FROM %I.%I t',
          r.nspname,r.relname) INTO d;
        result := result||jsonb_build_object(r.nspname||'.'||r.relname,d);
      END LOOP;
      RETURN result;
    END $hash$;
    SELECT pg_temp.dbr_private_hash();ROLLBACK;`);
  const baseline = readState(), data = hashData(), privateData = privateState();
  sql('SELECT deletion_engine_private.assert_catalog();');
  sql(readFileSync(DBR098_SOURCE, 'utf8'));
  const drifted = readState();
  assert.notEqual(drifted, baseline);
  reject('SELECT deletion_engine_private.assert_catalog();','engine_unreviewed_access_catalog');
  reject(c.installSql,'dbr098_fixture_only');
  const unlock = await f.holdTransaction('SELECT pg_advisory_xact_lock(hashtextextended(\'feria:account-deletion:migration:096\',0));');
  try { reject(c.ack+c.installSql,'lock timeout'); } finally { await unlock(); }
  assert.equal(readState(),drifted);
  assert.equal(hashData(),data);
  assert.equal(privateState(),privateData);
  pass('DBR098 held governance lock times out without modifying schema, approval or data');
  if(admin){
    // In a separate connection, an actual restricted Admin confirm obtains
    // the Admin advisory lock and mutates a synthetic plan, then rolls back.
    // DBR must time out acquiring Admin while holding 096; never wait on
    // public tables first. The helper returns only after the real RPC succeeds.
    const held=await f.holdTransaction(`SET LOCAL ROLE ${admin.role}; DO $held$
      BEGIN IF (${admin.confirm}) IS NULL THEN RAISE EXCEPTION 'dbr_admin_confirm_not_held'; END IF; END $held$;`);
    try {reject(c.ack+c.installSql,'lock timeout');} finally {await held();}
    assert.equal(readState(),drifted);assert.equal(hashData(),data);assert.equal(privateState(),privateData);
    assert.equal(gateState(),'true:false');
    // Conversely the actual Admin RPC must return no receipt while DBR owns
    // the ordered lock pair. No plan or receipt may be committed.
    const heldDbr=await f.holdTransaction("SELECT pg_advisory_xact_lock(hashtextextended('feria:account-deletion:migration:096',0));SELECT pg_advisory_xact_lock(78261204,1);");
    try {assert.equal(f.sqlAs!(admin.confirm+';',admin.role),'');}
    finally {await heldDbr();}
    assert.equal(readState(),drifted);assert.equal(hashData(),data);assert.equal(privateState(),privateData);
    assert.equal(gateState(),'true:false');
    pass('DBR098 active Admin: actual concurrent confirm rolls back; Admin lock timeout and reverse try-lock denial preserve all rows and gates');
  }
  const body = (s: string) => s.replace(/^BEGIN;\n/,'').replace(/COMMIT;\s*$/,'');
  const rejectChange = (change: string, error: string) => {
    reject(c.ack+'BEGIN;'+change+body(c.installSql)+'ROLLBACK;',error);
    assert.equal(readState(),drifted);
    assert.equal(hashData(),data);
  assert.equal(privateState(),privateData);
  };
  if (f.fullBaseline) {
    rejectChange("UPDATE stallight_admin_private.runtime_gate SET enabled="+(f.activeAdmin?'false':'true')+" WHERE singleton;",'dbr098_admin_gate_mismatch');
    rejectChange("UPDATE deletion_release_private.installation SET target_ack=target_ack-'permissionMvp12';",'dbr098_full_receipt_required');
    rejectChange("GRANT SELECT(display_name) ON public.profiles TO stallight_admin_pro_api;",'dbr098_column_acl_drift');
    reject(buildDbr098Fixture(false).ack+buildDbr098Fixture(false).installSql,'dbr098_full_receipt_required');
  }
  rejectChange('CREATE TABLE public.dbr098_unreviewed(id uuid);','dbr098_unreviewed_drift');
  rejectChange('ALTER POLICY market_journals_owner_read ON public.market_journals TO anon;','dbr098_schema_policy_mismatch');
  rejectChange('ALTER TABLE public.products DISABLE ROW LEVEL SECURITY;','dbr098_unreviewed_drift');
  rejectChange("UPDATE deletion_release_private.installation SET project_ref='wrong';",'dbr098_installation_mismatch');
  rejectChange("UPDATE deletion_release_private.installation SET schema_hash=repeat('0',32);",'dbr098_unreviewed_drift');
  rejectChange("INSERT INTO deletion_engine_private.frozen(actor_hash,request_id) VALUES (repeat('a',64),'00000000-0000-4000-8000-000000000001');",'dbr098_inactive_required');
  reject(c.ack+c.installSql.replace('-- DBR098_LATE_FAILURE_TEST_ANCHOR',"RAISE EXCEPTION 'dbr098_late_failure';"),'dbr098_late_failure');
  assert.equal(readState(),drifted);
  assert.equal(hashData(),data);
  assert.equal(privateState(),privateData);
  pass('DBR098 rejects unacknowledged fixture, wrong target, policy role/RLS/additional schema drift and freeze; late failure rolls back receipt and contract');

  const free = "INSERT INTO public.subscription_read_guard_settings(singleton,enforce_all)VALUES(true,true) ON CONFLICT(singleton)DO UPDATE SET enforce_all=true; UPDATE public.subscription_accounts SET plan_code='free',plan_source='free' WHERE owner_id='"+owner+"';";
  const countAs = (actor: string, changes = '') => sql("BEGIN;"+changes+"SET LOCAL request.jwt.claim.sub='"+actor+"';SET LOCAL request.jwt.claim.role='authenticated';SET LOCAL ROLE authenticated;SELECT count(*) FROM public.market_journals WHERE id='"+journal+"';ROLLBACK;");
  const frozen = "INSERT INTO deletion_engine_private.frozen(actor_hash,request_id) VALUES(encode(extensions.digest('"+owner+"','sha256'),'hex'),'"+randomUUID()+"');";
  const probe = () => [countAs(owner),countAs(owner,free),countAs(other),countAs(owner,frozen)];
  const staffProbe = () => {
    if (!f.fullBaseline) return;
    for (const role of ['viewer','operator','manager']) {
      const update = "UPDATE public.staff_relationships SET role='"+role+"',permissions='"+(role==='viewer'?'{"can_view":true,"can_edit":false,"infoLevel":0}':'{"can_view":true,"can_edit":true,"infoLevel":2}')+"' WHERE owner_id='"+owner+"' AND staff_id='"+staff+"';";
      const asStaff = "SET LOCAL request.jwt.claim.sub='"+staff+"';SET LOCAL request.jwt.claim.role='authenticated';SET LOCAL ROLE authenticated;";
      const marketCount = "SELECT count(*) FROM public.staff_accessible_markets WHERE id='"+market+"';";
      assert.equal(sql("BEGIN;"+update+asStaff+marketCount+"ROLLBACK;"),'1');
      assert.equal(countAs(staff,update),'0');
      assert.equal(sql("BEGIN;"+update+frozen+asStaff+marketCount+"ROLLBACK;"),'0');
      assert.equal(sql("BEGIN;"+update+"INSERT INTO deletion_engine_private.frozen(actor_hash,request_id) VALUES(encode(extensions.digest('"+staff+"','sha256'),'hex'),'"+randomUUID()+"');"+asStaff+marketCount+"ROLLBACK;"),'0');
      assert.equal(sql("BEGIN;"+update+free+asStaff+marketCount+"ROLLBACK;"),'0');
    }
    const revoked = "UPDATE public.staff_relationships SET status='pending' WHERE owner_id='"+owner+"' AND staff_id='"+staff+"';";
    assert.equal(countAs(staff,revoked),'0');
    assert.equal(sql("BEGIN;"+revoked+"SET LOCAL request.jwt.claim.sub='"+staff+"';SET LOCAL request.jwt.claim.role='authenticated';SET LOCAL ROLE authenticated;SELECT count(*) FROM public.staff_accessible_markets WHERE id='"+market+"';ROLLBACK;"),'0');
  };
  assert.deepEqual(probe(),['1','1','0','0']);
  staffProbe();
  await f.httpProbe?.('before',journal);
  sql(c.ack+c.installSql);
  const repaired = readState();
  assert.notEqual(repaired,drifted);
  assert.equal(hashData(),data);
  assert.equal(privateState(),privateData);
  assert.equal(sql(c.ack+c.readbackSql),'DBR098_FIXTURE_READBACK_PASS');
  assert.deepEqual(probe(),['1','1','0','0']);
  staffProbe();
  await f.httpProbe?.('after',journal);
  if(f.httpProbe) pass('DBR098 REAL HTTP: GoTrue-issued JWT, non-bypass PostgREST authenticator, exact event/market/journal JSON parity, paid/free/staff/anonymous/cross-account boundaries');
  if(admin){
    // Retry the real previously blocked confirmation after repair, with
    // idempotent repeat and actual entitlement/receipt assertions inside a
    // transaction that is intentionally rolled back for conservation.
    const call=admin.confirm;
    const retry=f.sqlAs!('BEGIN;'+call+';'+call+';ROLLBACK;',admin.role).split('\n');
    assert.equal(retry.length,2);
    assert.match(retry[0],/^[a-f0-9-]{36}$/);
    assert.equal(retry[1],retry[0],'restricted LOGIN retry returns same receipt');
    // Separate rollback-only transaction: same real RPC with effective role,
    // then inspect entitlement and exact receipt count as fixture DBA.
    const exact=sql(`BEGIN;SET LOCAL ROLE ${admin.role};
      ${call};${call};RESET ROLE;
      SELECT public.subscription_effective_plan('${other}')='pro';
      SELECT count(*) FROM stallight_admin_private.plan_receipts;
      ROLLBACK;`).split('\n');
    assert.equal(exact.length,4);
    assert.match(exact[0],/^[a-f0-9-]{36}$/);
    assert.equal(exact[1],exact[0]);
    assert.deepEqual(exact.slice(2),['t','1']);
    assert.equal(readState(),repaired);assert.equal(hashData(),data);assert.equal(privateState(),privateData);
    assert.equal(gateState(),'true:false');
    pass('DBR098 active Admin: real confirm retry after repair and idempotent receipt/effective plan proven inside rolled-back transaction; all rows conserved');
  }
  reject("BEGIN;SET LOCAL ROLE anon;SELECT count(*) FROM public.market_journals;ROLLBACK;",'permission denied');
  reject(c.ack+c.installSql,'dbr098_already_installed');
  reject(c.ack+'BEGIN;CREATE TABLE public.dbr098_unreviewed(id uuid);'+body(c.rollbackSql)+'ROLLBACK;','dbr098_receipt_or_drift');
  assert.equal(readState(),repaired);
  assert.equal(hashData(),data);
  assert.equal(privateState(),privateData);
  pass('DBR098 precise approval commits, readback passes, paid/free owner visibility and unrelated/frozen/anon denial preserved; duplicate/unknown inverse drift rejected');
  sql(c.ack+c.rollbackSql);
  assert.equal(readState(),baseline);
  assert.equal(hashData(),data);
  assert.equal(privateState(),privateData);
  sql('SELECT deletion_engine_private.assert_catalog();');
  reject(c.ack+c.readbackSql,'dbr098_schema_policy_mismatch');
  pass('DBR098 isolated inverse restores exact pre-098 governed policy, receipt, schema and operational rows; no runtime enablement');
  if(admin){
    assert.equal(gateState(),'true:false');
    pass('DBR098 active Admin: exact inverse preserves Admin ON and deletion OFF');
    // Final disposable-fixture phase only. Earlier parity and inverse checks
    // ran with zero operational deltas. Reapply 098 and the exact fixture
    // governance repair, then deliberately commit one authorized synthetic
    // plan transition. Each sqlAs call launches a fresh psql connection.
    sql(readFileSync(DBR098_SOURCE,'utf8'));
    sql(c.ack+c.installSql);
    assert.equal(readState(),repaired);
    assert.equal(hashData(),data);
    assert.equal(privateState(),privateData);
    const asAdmin=f.sqlAs!;
    const confirm=admin.confirm+';';
    const accountOthers=()=>sql(`SELECT md5(coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.owner_id),'[]'::jsonb)::text)
      FROM public.subscription_accounts a WHERE a.owner_id<>'${other}';`);
    const untouchedAccounts=accountOthers();
    const changedKeys=(before:string,after:string)=>{
      const a=JSON.parse(before) as Record<string,string>,b=JSON.parse(after) as Record<string,string>;
      assert.deepEqual(Object.keys(a).sort(),Object.keys(b).sort());
      return Object.keys(a).filter(key=>a[key]!==b[key]).sort();
    };
    assert.equal(sql(`SELECT public.subscription_effective_plan('${other}');`),'free');
    assert.equal(sql('SELECT count(*) FROM stallight_admin_private.plan_receipts;'),'0');
    const receipt=asAdmin(confirm,admin.role);
    assert.match(receipt,/^[a-f0-9-]{36}$/);
    assert.equal(sql(`SELECT public.subscription_effective_plan('${other}');`),'pro');
    assert.equal(sql(`SELECT count(*) FROM stallight_admin_private.plan_receipts r
      JOIN stallight_admin_private.plan_previews p ON p.id=r.preview_id
      WHERE r.id='${receipt}' AND p.owner_id='${other}' AND r.before_plan='free' AND r.after_plan='pro';`),'1');
    const committedData=hashData(), committedPrivate=privateState();
    assert.deepEqual(changedKeys(data,committedData),['public.subscription_accounts']);
    assert.deepEqual(changedKeys(privateData,committedPrivate),['stallight_admin_private.plan_receipts']);
    assert.equal(accountOthers(),untouchedAccounts);
    assert.equal(readState(),repaired);
    // Simulate a lost response: a distinct restricted LOGIN/transaction
    // retries the same preview, not a new plan operation.
    assert.equal(asAdmin(confirm,admin.role),receipt);
    assert.equal(sql('SELECT count(*) FROM stallight_admin_private.plan_receipts;'),'1');
    assert.equal(hashData(),committedData);
    assert.equal(privateState(),committedPrivate);
    assert.equal(readState(),repaired);
    assert.equal(sql(c.ack+c.readbackSql),'DBR098_FIXTURE_READBACK_PASS');
    assert.equal(gateState(),'true:false');
    pass('DBR098 active Admin: committed restricted LOGIN retry across separate transactions returns exactly one durable receipt; only target entitlement and receipt changed; retry changes nothing');
  }
  if (f.fullBaseline) pass('DBR098 FULL 096/097/MVP10/11/12: column ACL/partial receipt drift denied, Viewer/Operator/Manager journal privacy, staff revoke/downgrade/freeze and private-row conservation verified');
}
