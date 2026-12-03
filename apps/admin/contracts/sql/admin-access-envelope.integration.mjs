// Disposable CI only, after all preceding fixture rehearsals.
import assert from 'node:assert/strict';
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
 const bare=register(506);assert.equal(await lifecycle.issueSession(bare),null);assert.equal(await sessions(506),0);assert.deepEqual(await audit(506),[]);
 await owner('REVOKE INSERT ON admin_fixture.admin_access_envelopes FROM fixture_lifecycle_writer');
 try{assert.equal(await api.issueSession(register(507)),null);assert.equal(await sessions(507),0);assert.deepEqual(await audit(507),[]);}
 finally{await owner('GRANT INSERT ON admin_fixture.admin_access_envelopes TO fixture_lifecycle_writer');}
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
 await owner('UPDATE admin_fixture.admin_identity_links SET revoked_at=clock_timestamp() WHERE principal_id=$1',[P]);assert.equal(await count(510),0);assert.equal(await api.verifyCurrent(link.handle),null);
 for(const q of [writer,cleanup])await assert.rejects(q('SELECT ciphertext FROM admin_fixture.admin_access_envelopes'),{code:'42501'});
 await assert.rejects(reader('DELETE FROM admin_fixture.admin_access_envelopes'),{code:'42501'});
 await assert.rejects(query('fixture_product_user')('SELECT * FROM admin_fixture.admin_access_envelopes'),{code:'42501'});
 console.log('PASS atomic revoke deletion, duplicate issue, disable/link revocation, expiry cleanup and separated credential roles');
}finally{await pool.end();}
