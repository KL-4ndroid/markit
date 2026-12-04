// Disposable CI only, after all preceding fixture rehearsals.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import pg from 'pg';
import {createAccessEnvelope} from '../access-envelope.mjs';
import {createFixtureAccessLifecycle} from '../postgres-access-lifecycle.mjs';
import {createFixtureSessionLifecycle} from '../postgres-session-lifecycle.mjs';
const socket=process.argv[2];assert.ok(socket&&/^\/tmp\/stallight-admin-socket-[A-Za-z0-9]+$/.test(socket));
const pool=new pg.Pool({host:socket,port:5432,user:'postgres',database:'admin_fixture_db',max:6,connectionTimeoutMillis:5000,statement_timeout:10000});
const roles=new Set(['fixture_lifecycle_writer','fixture_access_reader','fixture_access_cleanup','fixture_product_user']);
const tx=role=>async work=>{
 assert.ok(role===null||roles.has(role));const c=await pool.connect();
 try{await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');if(role)await c.query('SET LOCAL ROLE '+role);
  const result=await work((sql,values=[])=>c.query(sql,values));await c.query('COMMIT');return result;
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
};
const query=role=>(sql,values=[])=>tx(role)(q=>q(sql,values));
const owner=query(null),writer=query('fixture_lifecycle_writer'),reader=query('fixture_access_reader'),cleanup=query('fixture_access_cleanup');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const P=id(501),U=id(502),A=id(503),G=id(504);
const proof=(n,ttl=600000)=>({status:'verified_internal',identity:{userId:U,providerSessionId:id(n),assurance:'aal2',verifiedTotp:true,expiresAtMs:Date.now()+ttl},
 providerSession:{accessToken:'fixture-access-'+n,refreshToken:'fixture-discarded'}});
const proofs=new Map();
const verifyAccess=async(token,s)=>{const p=proofs.get(s);return p?.providerSession.accessToken===token?p.identity:null;};
const envelope=createAccessEnvelope({keys:new Map([['fixture',Buffer.alloc(32,7)]]),activeKeyId:'fixture',now:Date.now});
const api=createFixtureAccessLifecycle({transaction:tx('fixture_lifecycle_writer'),readQuery:reader,cleanupQuery:cleanup,envelope,verifyAccess,now:Date.now});
const lifecycle=createFixtureSessionLifecycle({query:writer,verifyIdentity:async p=>p.identity,now:Date.now});
const register=(n,ttl)=>{const p=proof(n,ttl);proofs.set(p.identity.providerSessionId,p);return p;};
const count=async n=>(await owner('SELECT count(*)::int AS n FROM admin_fixture.admin_access_envelopes e JOIN admin_fixture.admin_session_handles s ON s.lifecycle_id=e.lifecycle_id WHERE s.provider_session_id=$1',[id(n)])).rows[0].n;
const sessions=async n=>(await owner('SELECT count(*)::int AS n FROM admin_fixture.admin_session_handles WHERE provider_session_id=$1',[id(n)])).rows[0].n;
const audit=async n=>(await owner("SELECT a.event_kind FROM admin_fixture.admin_lifecycle_audit a JOIN admin_fixture.admin_session_handles s ON s.lifecycle_id=a.lifecycle_id WHERE s.provider_session_id=$1 ORDER BY a.event_kind",[id(n)])).rows.map(r=>r.event_kind);
try{
 await owner("INSERT INTO admin_fixture.principals(id,state) VALUES($1,'active')",[P]);
 await owner('INSERT INTO admin_fixture.admin_identity_links(principal_id,provider_user_id) VALUES($1,$2)',[P,U]);
 await owner("INSERT INTO admin_fixture.admin_role_assignments(id,principal_id,role_name) VALUES($1,$2,'ops')",[A,P]);
 await owner("INSERT INTO admin_fixture.admin_scope_grants(id,assignment_id,role_name,capability,scope_kind,scope_id) VALUES($1,$2,'ops','overview.read','platform','')",[G,A]);
 const p=register(505),issued=await api.issueSession(p);assert.ok(issued);assert.equal(await count(505),1);assert.deepEqual(await audit(505),['issued']);
 assert.deepEqual(await api.verifyCurrent(issued.handle),{...p.identity,expiresAtMs:issued.expiresAtMs});
 const stored=(await owner('SELECT e.* FROM admin_fixture.admin_access_envelopes e JOIN admin_fixture.admin_session_handles s ON s.lifecycle_id=e.lifecycle_id WHERE s.provider_session_id=$1',[id(505)])).rows[0];
 assert.ok(!JSON.stringify(stored).includes(p.providerSession.accessToken)&&!JSON.stringify(stored).includes(p.providerSession.refreshToken));
 assert.equal(await api.issueSession(p),null);
 const loadSql='SELECT * FROM admin_fixture.load_fixture_envelope($1)';
 const cleanSql='SELECT admin_fixture.cleanup_fixture_envelopes() AS removed';
 const digest=createHash('sha256').update(issued.handle).digest('hex');
 const exact=await reader(loadSql,[digest]);assert.equal(exact.rowCount,1);
 assert.equal(exact.rows[0].lifecycle_id,stored.lifecycle_id);
 assert.deepEqual(Object.keys(exact.rows[0]).sort(),['lifecycle_id','issued_at','expires_at','provider_session_id','provider_user_id','version','key_id','nonce','ciphertext','tag'].sort());
 for(const bad of [null,'','invalid','0'.repeat(64),issued.handle])
  assert.equal((await reader(loadSql,[bad])).rowCount,0);
 for(const q of [reader,cleanup]){
  for(const sql of ['SELECT * FROM admin_fixture.admin_access_envelopes','SELECT lifecycle_id FROM admin_fixture.admin_access_envelopes',
   'SELECT * FROM admin_fixture.admin_session_handles','DELETE FROM admin_fixture.admin_access_envelopes','UPDATE admin_fixture.admin_access_envelopes SET version=1'])
   await assert.rejects(q(sql),{code:'42501'});
 }
 for(const q of [writer,cleanup,query('fixture_product_user')])await assert.rejects(q(loadSql,[digest]),{code:'42501'});
 for(const q of [writer,reader,query('fixture_product_user')])await assert.rejects(q(cleanSql),{code:'42501'});
 for(const [caller,executor,signature] of [['fixture_access_reader','fixture_access_read_executor','admin_fixture.load_fixture_envelope(text)'],['fixture_access_cleanup','fixture_access_cleanup_executor','admin_fixture.cleanup_fixture_envelopes()']]){
  const meta=(await owner(`SELECT pg_get_userbyid(p.proowner) AS owner,p.prosecdef AS definer,p.proconfig AS config,
   has_function_privilege($2,p.oid,'EXECUTE') AS allowed,
   EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute
   FROM pg_proc p WHERE p.oid=$1::regprocedure`,[signature,caller])).rows[0];
  assert.deepEqual(meta,{owner:executor,definer:true,config:['search_path=pg_catalog, pg_temp'],allowed:true,public_execute:false});
  const grants=(await owner(`SELECT pg_has_role($1,$2,'MEMBER') AS member,
   has_any_column_privilege($1,'admin_fixture.admin_access_envelopes','SELECT,INSERT,UPDATE,REFERENCES') AS columns,
   has_table_privilege($1,'admin_fixture.admin_access_envelopes','DELETE,TRUNCATE') AS writes,
   has_schema_privilege($1,'admin_fixture','CREATE') AS schema_create`,[caller,executor])).rows[0];
  assert.ok(Object.values(grants).every(v=>v===false));
 }
 console.log('PASS exact envelope lookup, no direct scan or delete, cross-role denial and fixed operation metadata');
 // A prior committed lifecycle (even one without an envelope from the
 // historical rehearsal) cannot acquire a credential in a later transaction.
 const old=(await owner('SELECT lifecycle_id FROM admin_fixture.admin_session_handles WHERE lifecycle_id IS NOT NULL AND issue_transaction<>pg_current_xact_id() AND revoked_at IS NULL LIMIT 1')).rows[0];
 assert.ok(old);
 const attachSql='SELECT * FROM admin_fixture.attach_fixture_envelope($1,$2,$3,$4,$5,$6)';
 const fields=[old.lifecycle_id,1,'fixture','n'.repeat(16),'fixture','t'.repeat(22)];
 assert.equal((await writer(attachSql,fields)).rowCount,0);
 assert.equal((await writer(attachSql,[stored.lifecycle_id,1,'fixture','n'.repeat(16),'fixture','t'.repeat(22)])).rowCount,0);
 await assert.rejects(writer('INSERT INTO admin_fixture.admin_access_envelopes(lifecycle_id) VALUES($1)',[stored.lifecycle_id]),{code:'42501'});
 await assert.rejects(writer('SELECT lifecycle_id FROM admin_fixture.admin_access_envelopes'),{code:'42501'});
 for(const role of ['fixture_access_reader','fixture_access_cleanup','fixture_product_user'])
  await assert.rejects(query(role)(attachSql,fields),{code:'42501'});
 const boundary=(await owner(`SELECT
  has_table_privilege('fixture_lifecycle_writer','admin_fixture.admin_session_handles','INSERT,SELECT,UPDATE,DELETE') AS session_access,
  has_any_column_privilege('fixture_lifecycle_writer','admin_fixture.admin_access_envelopes','SELECT,INSERT,UPDATE') AS envelope_access,
  pg_has_role('fixture_lifecycle_writer','fixture_lifecycle_issue_executor','MEMBER') AS issue_member,
  pg_has_role('fixture_lifecycle_writer','fixture_envelope_issue_executor','MEMBER') AS envelope_member,
  pg_has_role('fixture_lifecycle_writer','fixture_envelope_owner','MEMBER') AS owner_member`)).rows[0];
 assert.ok(Object.values(boundary).every(v=>v===false));
 assert.deepEqual((await owner("SELECT pg_get_userbyid(relowner) AS owner,relrowsecurity AS rls,relforcerowsecurity AS forced FROM pg_class WHERE oid='admin_fixture.admin_access_envelopes'::regclass")).rows[0],{owner:'fixture_envelope_owner',rls:true,forced:true});
 for(const [signature,executor] of [['admin_fixture.issue_fixture_lifecycle(text,uuid,uuid,bigint,uuid)','fixture_lifecycle_issue_executor'],['admin_fixture.attach_fixture_envelope(uuid,integer,text,text,text,text)','fixture_envelope_issue_executor'],['admin_fixture.require_access_envelope()','fixture_envelope_issue_executor']]){
  const meta=(await owner(`SELECT pg_get_userbyid(p.proowner) AS owner,p.prosecdef AS definer,p.proconfig AS config,
   EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee=0 AND a.privilege_type='EXECUTE') AS public_execute
   FROM pg_proc p WHERE p.oid=$1::regprocedure`,[signature])).rows[0];
  assert.deepEqual(meta,{owner:executor,definer:true,config:['search_path=pg_catalog, pg_temp'],public_execute:false});
 }
 console.log('PASS execute-only issue and envelope attach, same transaction binding, no direct caller ACL, nonowner executors and forced RLS');
 const bare=register(506);assert.equal(await lifecycle.issueSession(bare),null);assert.equal(await sessions(506),0);assert.deepEqual(await audit(506),[]);
 await owner('REVOKE INSERT ON admin_fixture.admin_access_envelopes FROM fixture_envelope_issue_executor');
 try{assert.equal(await api.issueSession(register(507)),null);assert.equal(await sessions(507),0);assert.deepEqual(await audit(507),[]);}
 finally{await owner('GRANT INSERT ON admin_fixture.admin_access_envelopes TO fixture_envelope_issue_executor');}
 console.log('PASS atomic session/envelope/audit issue, missing envelope constraint and insert failure rollback');
 await assert.rejects(writer('DELETE FROM admin_fixture.admin_access_envelopes WHERE lifecycle_id IS NOT NULL'),{code:'42501'});
 assert.equal(await count(505),1);assert.ok(await api.verifyCurrent(issued.handle));
 await owner('REVOKE DELETE ON admin_fixture.admin_access_envelopes FROM fixture_lifecycle_revoke_executor');
 try{assert.equal(await lifecycle.endSession({sessionHandle:issued.handle,pendingHandle:null}),false);assert.equal(await count(505),1);assert.deepEqual(await audit(505),['issued']);assert.ok(await api.verifyCurrent(issued.handle));}
 finally{await owner('GRANT DELETE ON admin_fixture.admin_access_envelopes TO fixture_lifecycle_revoke_executor');}
 assert.equal(await lifecycle.endSession({sessionHandle:issued.handle,pendingHandle:null}),true);assert.equal(await count(505),0);assert.deepEqual(await audit(505),['issued','revoked']);assert.equal(await api.verifyCurrent(issued.handle),null);
 const concurrent=register(508);
 const outcomes=await Promise.all(Array.from({length:6},()=>api.issueSession(concurrent)));assert.equal(outcomes.filter(Boolean).length,1);assert.equal(await count(508),1);
 await owner("UPDATE admin_fixture.principals SET state='inactive' WHERE id=$1",[P]);assert.equal(await count(508),0);
 await owner("UPDATE admin_fixture.principals SET state='active' WHERE id=$1",[P]);assert.equal(await api.verifyCurrent(outcomes.find(Boolean).handle),null);
 const short=await api.issueSession(register(509,2500));assert.ok(short);assert.equal(await api.cleanupExpired(),0);
 await new Promise(r=>setTimeout(r,Math.max(0,short.expiresAtMs-Date.now()+50)));
 assert.equal(await api.verifyCurrent(short.handle),null);assert.equal(await api.cleanupExpired(),1);assert.equal(await count(509),0);
 const link=await api.issueSession(register(510));assert.ok(link);
 // Owner-only synthetic expired rows for the actual database batch boundary.
 await owner(`WITH seeded AS (
  INSERT INTO admin_fixture.admin_session_handles(handle_digest,principal_id,provider_session_id,issued_at,last_seen_at,expires_at,lifecycle_id,issue_transaction)
  SELECT repeat(md5('fixture-r3a-batch-'||n::text),2),$1,gen_random_uuid(),statement_timestamp()-interval '2 minutes',statement_timestamp()-interval '2 minutes',statement_timestamp()-interval '1 minute',gen_random_uuid(),pg_current_xact_id()
  FROM generate_series(1,101) n RETURNING lifecycle_id,expires_at
 ) INSERT INTO admin_fixture.admin_access_envelopes(lifecycle_id,expires_at,version,key_id,nonce,ciphertext,tag)
 SELECT lifecycle_id,expires_at,1,'fixture',repeat('n',16),'fixture',repeat('t',22) FROM seeded`,[P]);
 const expired=async()=>(await owner('SELECT count(*)::int AS n FROM admin_fixture.admin_access_envelopes WHERE expires_at<=statement_timestamp()')).rows[0].n;
 assert.equal(await expired(),101);
 const c=await pool.connect();
 try{await c.query('BEGIN ISOLATION LEVEL SERIALIZABLE');await c.query('SET LOCAL ROLE fixture_access_cleanup');
  assert.equal((await c.query(cleanSql)).rows[0].removed,100);await c.query('ROLLBACK');
 }finally{c.release();}
 assert.equal(await expired(),101);assert.equal(await api.cleanupExpired(),100);assert.equal(await expired(),1);
 assert.equal(await api.cleanupExpired(),1);assert.equal(await api.cleanupExpired(),0);
 assert.equal(await expired(),0);assert.equal(await count(510),1);assert.ok(await api.verifyCurrent(link.handle));
 console.log('PASS actual 101 expired rows, database cap 100, cleanup rollback and active envelope preserved');
 await owner('UPDATE admin_fixture.admin_identity_links SET revoked_at=clock_timestamp() WHERE principal_id=$1',[P]);assert.equal(await count(510),0);assert.equal(await api.verifyCurrent(link.handle),null);
 for(const q of [writer,cleanup])await assert.rejects(q('SELECT ciphertext FROM admin_fixture.admin_access_envelopes'),{code:'42501'});
 await assert.rejects(reader('DELETE FROM admin_fixture.admin_access_envelopes'),{code:'42501'});
 await assert.rejects(query('fixture_product_user')('SELECT * FROM admin_fixture.admin_access_envelopes'),{code:'42501'});
 console.log('PASS atomic revoke deletion, duplicate issue, disable/link revocation, expiry cleanup and separated credential roles');
}finally{await pool.end();}
