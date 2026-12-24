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
    let original=(await c.query("select pg_get_viewdef('public.owner_accessible_events'::regclass,true) as def")).rows[0].def;
    const production=" SELECT id,\n    type,\n    payload,\n    actor_id,\n    market_id,\n    \"timestamp\",\n    metadata,\n    sync_status,\n    created_at\n   FROM ( SELECT e.id,\n            e.type,\n                CASE\n                    WHEN subscription_read_paid(auth.uid()) THEN e.payload\n                    ELSE subscription_free_payload(e.payload)\n                END AS payload,\n            e.actor_id,\n            e.market_id,\n            e.\"timestamp\",\n                CASE\n                    WHEN subscription_read_paid(auth.uid()) THEN e.metadata\n                    ELSE NULL::jsonb\n                END AS metadata,\n            e.sync_status,\n            e.created_at\n           FROM events e\n             LEFT JOIN markets m ON m.id = e.market_id\n             LEFT JOIN products p ON e.market_id IS NULL AND (e.type = ANY (ARRAY['product_created'::text, 'product_updated'::text, 'product_deleted'::text])) AND p.id::text = COALESCE(e.payload ->> 'productId'::text, e.payload ->> 'product_id'::text)\n          WHERE (m.owner_id = auth.uid() OR e.market_id IS NULL AND\n                CASE\n                    WHEN e.type = ANY (ARRAY['product_created'::text, 'product_updated'::text, 'product_deleted'::text]) THEN p.owner_id = auth.uid()\n                    ELSE e.actor_id = auth.uid()\n                END) AND (subscription_read_paid(auth.uid()) OR subscription_foundation_event(e.type))) visible\n  WHERE deletion_engine_private.visible_row(to_jsonb(visible.*));";
    const normalize=s=>s.replace(/\s+/g,' ').trim();
    console.log('VIEW_PARITY',normalize(original)===normalize(production));
    if(normalize(original)!==normalize(production)) console.log('ISOLATED_VIEW',original);
    await c.query('BEGIN');
    await c.query('SET LOCAL statement_timeout = 60000');
    await c.query(require('node:fs').readFileSync(require('node:path').join(__dirname,'rca06-production-read-layer.sql'),'utf8'));
    await c.query('CREATE OR REPLACE VIEW public.owner_accessible_events WITH (security_barrier=true) AS '+production);
    original=(await c.query("select pg_get_viewdef('public.owner_accessible_events'::regclass,true) as def")).rows[0].def;
    assert.equal(normalize(original),normalize(production),'S06 reconstructed view');
    console.log('S06 RECONSTRUCTED_VIEW_PARITY true');
    const matches=original.match(/subscription_read_paid\(auth\.uid\(\)\)/g)||[];
    assert.ok(matches.length>=3,'expected production subscription checks');
    assert.match(original,/visible_row/);
    const candidate=original.replace(/subscription_read_paid\(auth\.uid\(\)\)/g,'(SELECT public.subscription_read_paid(auth.uid()))');
    await c.query('SET LOCAL track_functions = \'all\'');
    await c.query('CREATE VIEW public.rca06_candidate WITH (security_barrier=true) AS '+candidate);
    // Production ACL captured read-only: postgres, authenticated, service_role; no anon/PUBLIC.
    for(const view of ['owner_accessible_events','rca06_candidate']){
      await c.query('REVOKE ALL ON public.'+view+' FROM PUBLIC, anon, authenticated, service_role');
      await c.query('GRANT SELECT, INSERT, UPDATE, DELETE, REFERENCES, TRIGGER, MAINTAIN ON public.'+view+' TO authenticated, service_role');
    }
    const acl=(await c.query("select relname,relacl::text,reloptions,pg_get_userbyid(relowner) as owner from pg_class where oid in ('public.owner_accessible_events'::regclass,'public.rca06_candidate'::regclass) order by relname")).rows;
    assert.equal(acl[0].relacl,acl[1].relacl);
    assert.deepEqual(acl[0].reloptions,acl[1].reloptions);
    assert.equal(acl[0].owner,acl[1].owner);
    console.log('S10 ACL',JSON.stringify(acl));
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
    assert.equal(allowed,false);
    for(const view of ['owner_accessible_events','rca06_candidate']){
      await c.query('SAVEPOINT anon_denial');
      await assert.rejects(c.query('SELECT * FROM public.'+view),{code:'42501'});
      await c.query('ROLLBACK TO SAVEPOINT anon_denial');
    }
    console.log('S10 ANON DENIED both');
    const paid=users.find(u=>u.email==='paid-owner@local.test');
    await as('authenticated',paid.id);
    await c.query('RESET ROLE');
    await c.query('SAVEPOINT special_cases');
    const product=(await c.query('select id from public.products where owner_id=$1 limit 1',[paid.id])).rows[0];
    assert.ok(product);
    const legacy={product_id:product.id,items:[{product_id:product.id,price_at_time_of_sale:123,cost_at_time_of_sale:45}],extra:{nullable:null,zero:0}};
    // Historical fixtures only: seed under the same service claim as seed-local.
    await c.query("select set_config('request.jwt.claims','{\"role\":\"service_role\"}',true),set_config('request.jwt.claim.sub','',true)");
    // Historical import fixture, not a write authorization test. Only in guarded
    // disposable CI transaction; restore triggers before any read assertions.
    await c.query('SET LOCAL session_replication_role = replica');
    const fixture=(await c.query("insert into public.events(type,payload,actor_id,market_id,metadata) values ('interaction_recorded',$1,$2,null,'{\"legacy\":true}'),('product_deleted',$3,$2,null,null),('product_deleted',$4,$2,null,null) returning id,type,payload",[JSON.stringify(legacy),paid.id,JSON.stringify({productId:product.id}),JSON.stringify({product_id:'00000000-0000-4000-8000-000000000099'})])).rows;
    await c.query('SET LOCAL session_replication_role = origin');
    assert.equal(fixture.length,3);
    await as('authenticated',paid.id);
    const special=await parity('S03-S05');
    assert.deepEqual(special.find(x=>x.id===fixture[0].id)?.payload,legacy);
    assert.ok(special.some(x=>x.id===fixture[1].id),'product deletion history with retained product');
    assert.ok(!special.some(x=>x.id===fixture[2].id),'missing product must remain hidden');
    await c.query('RESET ROLE');
    await c.query("insert into deletion_engine_private.frozen(actor_hash,request_id) values (encode(extensions.digest($1::text,'sha256'),'hex'),gen_random_uuid())",[paid.id]);
    await as('authenticated',paid.id);
    assert.equal((await parity('S02 frozen owner')).length,0);
    await c.query('RESET ROLE');
    await c.query('ROLLBACK TO SAVEPOINT special_cases');
    await c.query('SAVEPOINT extended_cases');
    const free=users.find(u=>u.email==='free-owner@local.test');
    const second=users.find(u=>u.email==='second-owner@local.test');
    const freeMarket=(await c.query('select id from public.markets where owner_id=$1 limit 1',[free.id])).rows[0].id;
    const otherProduct=(await c.query('select id from public.products where owner_id=$1 limit 1',[second.id])).rows[0].id;
    await c.query('SET LOCAL session_replication_role = replica');
    const added=(await c.query("insert into public.events(type,payload,actor_id,market_id,metadata) values ('market_updated',$1,$2,$3,'{\"private\":true}'),('interaction_recorded',$4,$5,null,null),('product_deleted',$6,$5,null,null) returning id",[JSON.stringify({name:'foundation',totalAmount:123,items:[{price:99}]}),free.id,freeMarket,JSON.stringify({product_id:otherProduct}),paid.id,JSON.stringify({productId:product.id})])).rows;
    await c.query('SET LOCAL session_replication_role = origin');
    await c.query('update public.subscription_read_guard_settings set enforce_all=true where singleton');
    await as('authenticated',free.id);
    await c.query('RESET ROLE');
    assert.equal((await c.query('select enforce_all from public.subscription_read_guard_settings where singleton')).rows[0].enforce_all,true);
    await as('authenticated',free.id);
    // Effective free scope is proven by exact row and payload assertions below.
    const restricted=await parity('S07 enforced free');
    assert.equal(restricted.length,1);
    assert.equal(restricted[0].id,added[0].id);
    assert.deepEqual(restricted[0].payload,{name:'foundation'});
    assert.equal(restricted[0].metadata,null);
    await as('authenticated',paid.id);
    const before=await parity('S08 before freeze');
    assert.ok(before.some(x=>x.id===added[1].id));
    assert.ok(before.some(x=>x.id===added[2].id));
    await c.query('RESET ROLE');
    await c.query("insert into deletion_engine_private.frozen(actor_hash,request_id) values (encode(extensions.digest($1::text,'sha256'),'hex'),gen_random_uuid())",[second.id]);
    await as('authenticated',paid.id);
    assert.ok(!(await parity('S08 cross-owner frozen reference')).some(x=>x.id===added[1].id));
    await c.query('RESET ROLE');
    // Application deleteProduct records a tombstone; the projection soft-deletes.
    await c.query('update public.products set is_active=false where id=$1',[product.id]);
    await as('authenticated',paid.id);
    assert.ok((await parity('S09 soft deletion retained history')).some(x=>x.id===added[2].id));
    await as('authenticated',second.id);
    assert.ok(!(await parity('S09 other owner')).some(x=>x.id===added[2].id));
    await c.query('RESET ROLE');
    await c.query('delete from public.products where id=$1',[product.id]);
    await as('authenticated',paid.id);
    assert.ok(!(await parity('S09 physical product deletion')).some(x=>x.id===added[2].id));
    await c.query('RESET ROLE');
    await c.query('ROLLBACK TO SAVEPOINT extended_cases');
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
      console.log('FUNCTION_CUMULATIVE',label,JSON.stringify((await c.query("select funcname,calls,total_time,self_time from pg_stat_xact_user_functions where funcname in ('visible_row','subscription_read_paid')")).rows));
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
    // Separate committed transactions on disposable CI DB only; execute exact review files.
    // The bare CI schema uses text, unlike production's public.sync_status enum.
    // Rebuild only the disposable roundtrip fixture after all normal Stage1 tests.
    // Drop dependent views explicitly via catalog discovery; never touch production.
    await c.query('BEGIN');
    const deps=(await c.query("select distinct n.nspname,c.relname from pg_depend d join pg_rewrite r on r.oid=d.objid and d.classid='pg_rewrite'::regclass join pg_class c on c.oid=r.ev_class join pg_namespace n on n.oid=c.relnamespace where d.refobjid='public.events'::regclass and d.refobjsubid=(select attnum from pg_attribute where attrelid='public.events'::regclass and attname='sync_status') and c.relkind='v'")).rows;
    const ident=x=>'"'+x.replace(/"/g,'""')+'"';
    for(const d of deps) await c.query('DROP VIEW IF EXISTS '+ident(d.nspname)+'.'+ident(d.relname)+' CASCADE');
    if (!(await c.query("select to_regtype('public.sync_status') as typ")).rows[0].typ) {
      await c.query("CREATE TYPE public.sync_status AS ENUM ('pending','synced','local_only','error')");
    }
    await c.query("ALTER TABLE public.events ALTER COLUMN sync_status DROP DEFAULT");
    await c.query("ALTER TABLE public.events ALTER COLUMN sync_status TYPE public.sync_status USING sync_status::text::public.sync_status");
    await c.query("ALTER TABLE public.events ALTER COLUMN sync_status SET DEFAULT 'synced'::public.sync_status");
    await c.query('COMMIT');
    await c.query('BEGIN');
    await c.query(require('node:fs').readFileSync(require('node:path').join(__dirname,'rca06-production-read-layer.sql'),'utf8'));
    await c.query('CREATE OR REPLACE VIEW public.owner_accessible_events WITH (security_barrier=true) AS '+production);
    await c.query('REVOKE ALL ON public.owner_accessible_events FROM PUBLIC, anon, authenticated, service_role');
    await c.query('GRANT SELECT, INSERT, UPDATE, DELETE, REFERENCES, TRIGGER, MAINTAIN ON public.owner_accessible_events TO authenticated, service_role');
    await c.query('CREATE VIEW public.rca06_candidate WITH (security_barrier=true) AS '+candidate);
    await c.query('GRANT SELECT ON public.rca06_candidate TO authenticated');
    await c.query('COMMIT');
    const snapshot=async()=> (await c.query("select pg_get_viewdef(oid,true) as definition,relacl::text,reloptions,pg_get_userbyid(relowner) as owner,oid from pg_class where oid='public.owner_accessible_events'::regclass")).rows[0];
    const baseline=await snapshot();
    const load=name=>require('node:fs').readFileSync(require('node:path').join(__dirname,'../../docs/rca06',name+'-review.sql'),'utf8');
    const appState=require('node:path').join(require('node:os').tmpdir(),'rca06-app-'+process.pid+'.json');
    const appPhase=phase=>require('node:child_process').execFileSync(process.execPath,[require('node:path').join(__dirname,'rca06-app-replay.mjs'),phase,appState],{stdio:'inherit'});
    await c.query("NOTIFY pgrst, 'reload schema'");
    appPhase('baseline');
    await c.query(load('install'));
    const installed=await snapshot();
    assert.equal(installed.definition,(await c.query("select pg_get_viewdef('public.rca06_candidate'::regclass,true) as def")).rows[0].def);
    assert.deepEqual({...installed,definition:baseline.definition},baseline);
    await c.query('BEGIN');
    for(const u of users){await as('authenticated',u.id);await parity('INSTALL '+u.email);}
    await c.query('RESET ROLE');await c.query('COMMIT');
    appPhase('installed');
    appPhase('installed-cold');
    await c.query(load('rollback'));
    appPhase('restored');
    require('node:fs').unlinkSync(appState);
    assert.deepEqual(await snapshot(),baseline);
    console.log('PASS RCA06 exact install/rollback roundtrip');
    console.log('PASS RCA06 isolated experiment; no production migration installed');
  }finally{await c.end();}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
