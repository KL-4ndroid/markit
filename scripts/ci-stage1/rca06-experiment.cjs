// Isolated experiment only; never a production migration.
const { Client } = require('pg');
const assert = require('node:assert/strict');
const e=process.env;
async function main(){
  assert.equal(e.MARKIT_ISO_CONFIRM,'MARKIT-ISOLATED-LOCAL-V1');
  assert.equal(e.MARKIT_ISO_DB_HOST,'127.0.0.1');
  assert.equal(e.MARKIT_ISO_SUPABASE_URL,'http://127.0.0.1:54321');
  const c=new Client({host:e.MARKIT_ISO_DB_HOST,port:Number(e.MARKIT_ISO_DB_PORT),database:e.MARKIT_ISO_DB_NAME,user:e.MARKIT_ISO_DB_USER,password:e.MARKIT_ISO_DB_PASSWORD});
  await c.connect();
  try {
    assert.ok((await c.query("select to_regclass('markit_isolation.marker') as marker")).rows[0].marker);
    const users=(await c.query("select id,email from auth.users where email in ('paid-owner@local.test','free-owner@local.test','second-owner@local.test','staff@local.test') order by email")).rows;
    assert.equal(users.length,4);
    const original=(await c.query("select pg_get_viewdef('public.owner_accessible_events'::regclass,true) as def")).rows[0].def;
    const matches=original.match(/subscription_read_paid\(auth\.uid\(\)\)/g)||[];
    assert.ok(matches.length>=3,'expected production subscription checks');
    assert.match(original,/visible_row/);
    const candidate=original.replace(/subscription_read_paid\(auth\.uid\(\)\)/g,'(SELECT public.subscription_read_paid(auth.uid()))');
    await c.query('BEGIN');
    await c.query('SET LOCAL statement_timeout = 60000');
    await c.query('SET LOCAL track_functions = \'all\'');
    await c.query('CREATE VIEW public.rca06_candidate WITH (security_barrier=true) AS '+candidate);
    await c.query('GRANT SELECT ON public.rca06_candidate TO authenticated, anon');
    const read=(view,offset)=>'SELECT * FROM public.'+view+' ORDER BY created_at,id LIMIT 500 OFFSET '+offset;
    async function as(role,id){
      await c.query('RESET ROLE');
      await c.query("select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true)",[JSON.stringify({role,sub:id||undefined}),id||'']);
      await c.query('SET LOCAL ROLE '+role);
    }
    async function parity(label){
      const a=(await c.query('SELECT * FROM public.owner_accessible_events ORDER BY created_at,id')).rows;
      const b=(await c.query('SELECT * FROM public.rca06_candidate ORDER BY created_at,id')).rows;
      assert.deepEqual(b,a,label);
      for(const offset of [0,500,850]) assert.deepEqual((await c.query(read('rca06_candidate',offset))).rows,(await c.query(read('owner_accessible_events',offset))).rows,label+' page '+offset);
      console.log('PARITY',label,a.length);
      return a;
    }
    for(const u of users){await as('authenticated',u.id);const rows=await parity(u.email);if(u.email==='paid-owner@local.test')assert.ok(rows.length>=850);}
    await as('anon',null);
    // Compare anonymous only if original is granted; never expand original access.
    const allowed=(await c.query("select has_table_privilege(current_user,'public.owner_accessible_events','SELECT') as ok")).rows[0].ok;
    if(allowed)assert.equal((await parity('anon')).length,0);
    const paid=users.find(u=>u.email==='paid-owner@local.test');
    await as('authenticated',paid.id);
    async function bench(label,view){
      const times=[];
      for(let i=0;i<3;i++){
        let total=0;
        for(const offset of [0,500,850]){
          const plan=(await c.query('EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) '+read(view,offset))).rows[0]['QUERY PLAN'][0];
          total+=plan['Execution Time'];
          if(i===0)console.log('PLAN',label,offset,JSON.stringify(plan));
        }
        times.push(total);
      }
      console.log('BENCH',label,JSON.stringify(times));
    }
    await bench('A0','owner_accessible_events');
    await bench('A1','rca06_candidate');
    await c.query('RESET ROLE');
    console.log('FUNCTION_STATS',JSON.stringify((await c.query("select schemaname,funcname,calls,total_time,self_time from pg_stat_xact_user_functions where funcname in ('visible_row','subscription_read_paid','identity_allowed','rpc_allowed','reference_allowed')")).rows));
    await c.query('CREATE INDEX rca06_events_created_at_id ON public.events(created_at,id)');
    await as('authenticated',paid.id);
    await parity('paid-index');
    await bench('A3','owner_accessible_events');
    await bench('A4','rca06_candidate');
    await c.query('RESET ROLE');
    await c.query('ROLLBACK');
    console.log('PASS RCA06 isolated experiment; no migration installed');
  }finally{await c.end();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
