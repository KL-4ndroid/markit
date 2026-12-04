import assert from 'node:assert/strict';
import {createHash, randomBytes, randomUUID} from 'node:crypto';
import pg from 'pg';
import {createPermissionMvpStorage} from '../contracts/permission-mvp-storage.mjs';
import {installPermissionMvpCandidateSql} from './permission-mvp-candidate-sql-acceptance.mjs';
import {startMemberRehearsal} from './member-mvp.mts';

const roles = ['session','quota','lookup','pro'];
const accounts = ['00000000-0000-4000-8000-000000000101','00000000-0000-4000-8000-000000000102'];

/** Local harness only. Validated by the independently generated fixture marker. */
export async function startPermissionMvpCandidate({owner,address,subject,identity,mfa,tls,fixtureMarker}) {
  assert.equal(address.host,'127.0.0.1:57322');
  assert.match(fixtureMarker,/^[a-f0-9]{64}$/);
  const marker = await owner.query('SELECT nonce FROM public.admin_rehearsal_marker WHERE nonce=$1',[fixtureMarker]);
  assert.equal(marker.rowCount,1);
  await installPermissionMvpCandidateSql(owner,address);
  const principal = randomUUID();
  await owner.query('INSERT INTO stallight_admin_private.admin_principals VALUES($1,$2,true)',[principal,subject]);
  for (const account of accounts) {
    await owner.query('INSERT INTO public.profiles VALUES($1)',[account]);
    await owner.query("INSERT INTO stallight_admin_private.permission_grants VALUES($1,$2,'member.read_minimal')",[principal,account]);
  }
  await owner.query(`INSERT INTO stallight_admin_private.permission_grants VALUES
    ($1,$2,'member.entitlement.grant'),($1,$2,'member.entitlement.revoke')`,[principal,accounts[0]]);
  await owner.query("INSERT INTO public.subscription_accounts(owner_id,plan_code,plan_source) VALUES($1,'team','admin')",[accounts[1]]);
  await owner.query('UPDATE stallight_admin_private.runtime_gate SET enabled=true WHERE singleton');
  const pools = new Map();
  const shutdown = () => Promise.all([...pools.values()].map(client=>client.end()));
  try {
    for (const role of roles) {
      const user = `candidate_browser_${role}`;
      const password = randomBytes(32).toString('hex');
      await owner.query(`CREATE ROLE ${user} LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB PASSWORD '${password}';
        GRANT stallight_admin_${role}_api TO ${user} WITH INHERIT TRUE, SET FALSE, ADMIN FALSE;`);
      pools.set(role,new pg.Pool({host:address.hostname,port:Number(address.port),database:'postgres',
        user,password,max:2,connectionTimeoutMillis:2500,statement_timeout:2500}));
    }
    const query = role => (sql,params) => pools.get(role).query(sql,params);
    const port = 3104;
    const candidate = createPermissionMvpStorage({origin:`https://127.0.0.1:${port}`,identity,mfa,now:Date.now,
      pendingKey:randomBytes(32),accessKeys:new Map([['candidate',randomBytes(32)]]),activeKeyId:'candidate',
      sessionQuery:query('session'),quotaQuery:query('quota'),lookupQuery:query('lookup'),proQuery:query('pro')});
    const app = await startMemberRehearsal(port,{tls,candidate,auth:candidate.auth,authenticate:async handle => {
      const current = await candidate.authorize(handle);
      if (!current) return null;
      const first = current.rows[0];
      const now = Date.now();
      const lastSeen = first.last_seen_at.getTime();
      if (lastSeen > now + 250) return null;
      const grants = current.rows.filter(row => row.capability==='member.read_minimal').map(row =>
        ({capability:row.capability,scope:{kind:'account',id:row.owner_id}}));
      return {identity:current.identity,snapshot:{
        identityKind:'platform_admin',audience:'stallight-admin',principalState:'active',sessionState:'active',
        assurance:'aal2', principalId:first.principal_id,sessionPrincipalId:first.principal_id,roles:['ops'],grants,
        sessionBinding:createHash('sha256').update('stallight-admin-read-binding:v1:').update(handle).digest('hex'),
        issuedAtMs:first.issued_at.getTime(),lastSeenAtMs:Math.min(lastSeen,now),
        expiresAtMs:first.expires_at.getTime(),checkedAtMs:now,
      }};
    }});
    return {...app,close:async ()=>{try{await app.close();}finally{await shutdown();}}};
  }catch(error){await shutdown();throw error;}
}
