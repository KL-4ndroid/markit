// DBR synthetic-only real GoTrue and PostgREST; no hosted endpoint, dotenv,
// production credentials or changes to immutable 096/097 source files.
import assert from 'node:assert/strict';
import { randomBytes, createHmac } from 'node:crypto';
type Docker = (args:string[],input?:string)=>string;
type Actor = { id:string; email:string; token:string };
export type DbrHttpActors = Record<'owner'|'other'|'staff',Actor>;
// Classify only fixed categories: never emit raw docker stderr, URLs, env or logs.
export function classifyDbrStartupFailure(detail:unknown):string {
  const s=String(detail??'');
  if (/manifest unknown|manifest not found|no matching manifest/i.test(s)) return 'image-manifest';
  if (/pull access denied|unauthorized|authentication required|too many requests|toomanyrequests/i.test(s)) return 'registry-access';
  if (/port is already allocated|failed to bind|port publishing|port mapping|published port/i.test(s)) return 'port-binding';
  if (/network.*not found|network.*unreachable|no route to host|internal network/i.test(s)) return 'network';
  if (/connection refused|database connection|failed to connect|password authentication failed/i.test(s)) return 'database-or-connection';
  if (/migration|schema.*does not exist/i.test(s)) return 'migration-or-schema';
  if (/configuration|invalid.*config|missing.*required/i.test(s)) return 'configuration';
  if (/timeout|deadline exceeded|timed out/i.test(s)) return 'timeout';
  return 'unclassified';
}
export async function startDbrHttpServices(input:{docker:Docker;db:string;network:string;purpose:string}) {
  const {docker,db,network,purpose}=input;
  const auth=db+'-auth',rest=db+'-rest',client=db+'-http-client',secret=randomBytes(48).toString('hex');
  const password=randomBytes(24).toString('hex')+'Aa1!';
  const label='feria-purpose='+purpose;
  assert.match(db,/^deletion-migration-[a-f0-9-]{36}$/);
  assert.equal(network,db+'-net');
  assert.equal(purpose,'dbr-real-http-isolated');
  const authOrigin='http://'+auth+':9999',restOrigin='http://'+rest+':3000';
  const serviceLabel=(name:string)=>name===auth?'GoTrue':name===rest?'PostgREST':'HTTP client';
  const inspect=(name:string)=>JSON.parse(docker(['inspect',name]))[0];
  const networkInfo=JSON.parse(docker(['network','inspect',network]))[0];
  assert.equal(networkInfo.Internal,true);
  assert.equal(networkInfo.Labels['feria-purpose'],purpose);
  const check=(name:string,requireAttached=true)=>{
    const c=inspect(name);
    assert.equal(c.Config.Labels['feria-purpose'],purpose);
    assert.equal(c.HostConfig.NetworkMode,network);
    assert.equal(c.Mounts.filter((m:{Type:string})=>m.Type==='bind').length,0);
    assert.equal(c.HostConfig.Privileged,false);
    assert.equal(c.HostConfig.PublishAllPorts,false);
    assert.equal(Object.keys(c.HostConfig.PortBindings??{}).length,0,'DBR host ports forbidden');
    assert.ok(!Object.values(c.NetworkSettings.Ports??{}).some(Boolean),'DBR effective published ports forbidden');
    if(requireAttached) assert.deepEqual(Object.keys(c.NetworkSettings.Networks),[network]);
    return c;
  };
  check(db);
  const endpoint=(name:string)=>{
    const c=check(name);
    assert.equal(c.State.Running,true,'DBR service must be running');
    assert.ok(name===auth||name===rest);
    return name===auth?authOrigin:restOrigin;
  };
  const started=new Set<string>();
  const errorDetail=(e:unknown)=> {
    const x=e as {stderr?:unknown;message?:unknown};
    return String(x?.stderr??x?.message??'');
  };
  const run=(name:string,args:string[],command:string[]=[])=>{
    const serviceName=serviceLabel(name);
    const image=args[args.length-1];
    // Retain failed/stopped fixture containers until verified cleanup; --rm
    // previously destroyed the only evidence of early startup failure.
    let stage='image-pull';
    try {
      docker(['pull',image]);
      stage='container-create';
      docker(['create','--name',name,'--network',network,'--label',label,...args,...command]);
      started.add(name);
      check(name,false);
      stage='container-start';
      docker(['start',name]);
    } catch(e) {
      console.error('DBR HTTP '+serviceName+' '+stage+' '+classifyDbrStartupFailure(errorDetail(e)));
      throw Error('DBR fixture '+serviceName+' '+stage+' failed');
    }
  };
  const report=(name:string,stage:string,e:unknown)=>{
    const serviceName=serviceLabel(name);
    console.error('DBR HTTP '+serviceName+' stage='+stage+' category='+classifyDbrStartupFailure(errorDetail(e)));
    if(!started.has(name))return;
    try {
      const c=check(name,false);
      const exit=Number.isInteger(c.State.ExitCode)?String(c.State.ExitCode):'unknown';
      console.error('DBR HTTP '+serviceName+' running='+String(c.State.Running===true)+' exit='+exit+
        ' oom='+String(c.State.OOMKilled===true)+' stateCategory='+classifyDbrStartupFailure(c.State.Error));
      // Docker service logs remain in memory; emit only a fixed classification.
      console.error('DBR HTTP '+serviceName+' logCategory='+classifyDbrStartupFailure(docker(['logs','--tail','80',name])));
    } catch {console.error('DBR HTTP '+serviceName+' diagnostic unavailable');}
  };
  const close=()=>{
    let failed=false;
    for(const name of [...started].reverse()){
      try {check(name,false);docker(['rm','-fv',name]);started.delete(name);
        console.log('PASS DBR isolated '+serviceLabel(name)+' removed');}
      catch {failed=true;console.error('DBR fixture service cleanup failed');}
    }
    if(failed)throw Error('DBR fixture verified cleanup failed');
  };
  // No host port mapping: Docker internal bridge publication may be absent.
  // Real fetch runs in a dedicated unprivileged, network-only fixture client.
  // Request data is passed over stdin, never command arguments or logs.
  const fetchScript=String.raw`
    (async()=>{
      const fs=require('node:fs');
      const q=JSON.parse(fs.readFileSync(0,'utf8'));
      const u=new URL(q.url);
      if(!process.argv.slice(1).includes(u.origin)||u.username||u.password||u.hash)throw Error('denied');
      const r=await fetch(u,{method:q.method,headers:q.headers,body:q.body,
        signal:AbortSignal.timeout(q.timeout),redirect:'error'});
      let data=null;try{data=await r.json();}catch{}
      process.stdout.write(JSON.stringify({status:r.status,data}));
    })().catch(()=>{process.exitCode=1;});
  `;
  function transport(url:string,method:string,headers:Record<string,string>,body:unknown,timeout:number):{status:number;data:unknown} {
    const u=new URL(url);
    assert.ok((u.origin===authOrigin||u.origin===restOrigin)&&!u.username&&!u.password&&!u.hash,'DBR internal endpoint only');
    check(client);check(u.origin===authOrigin?auth:rest);
    try {
      const result=JSON.parse(docker(['exec','-i',client,'node','-e',fetchScript,authOrigin,restOrigin],
        JSON.stringify({url,method,headers,body:body===undefined?undefined:JSON.stringify(body),timeout})));
      assert.ok(Number.isInteger(result.status)&&result.status>=100&&result.status<=599);
      return result;
    }catch{throw Error('DBR private HTTP transport failed');}
  }
  async function ready(url:string) {
    for(let i=0;i<60;i++){try{const r=transport(url,'GET',{},undefined,1000);if(r.status>=200&&r.status<300)return;}catch{}await new Promise(r=>setTimeout(r,150));}
    throw Error('DBR private HTTP service health timeout');
  }
  const jwt=(role:string)=>{
    const h=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url');
    const p=Buffer.from(JSON.stringify({role,iss:'supabase',aud:'authenticated',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');
    return h+'.'+p+'.'+createHmac('sha256',secret).update(h+'.'+p).digest('base64url');
  };
  const service=jwt('service_role'),anon=jwt('anon');
  let authUrl='',restUrl='';
  async function request(url:string,token:string,method='GET',body?:unknown,headers:Record<string,string>={}) {
    return transport(url,method,{Authorization:'Bearer '+token,'Content-Type':'application/json',...headers},body,8000);
  }
  let authStage='client';
  try {
    run(client,['--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--user','1000:1000','--entrypoint','node','node:24.11.1-alpine'],['-e','setInterval(()=>{},1000)']);
    check(client);
    authStage='container';
    console.log('DBR HTTP: start isolated GoTrue');
    run(auth,['-e','GOTRUE_API_HOST=0.0.0.0','-e','GOTRUE_API_PORT=9999',
      '-e','API_EXTERNAL_URL=http://127.0.0.1','-e','GOTRUE_SITE_URL=http://127.0.0.1','-e','GOTRUE_DB_DRIVER=postgres',
      '-e','GOTRUE_DB_DATABASE_URL=postgres://postgres@'+db+':5432/deletion_engine_test?sslmode=disable&search_path=auth',
      '-e','GOTRUE_DB_NAMESPACE=auth','-e','GOTRUE_JWT_SECRET='+secret,'-e','GOTRUE_JWT_ADMIN_ROLES=service_role',
      '-e','GOTRUE_JWT_AUD=authenticated','-e','GOTRUE_JWT_DEFAULT_GROUP=authenticated','-e','GOTRUE_MAILER_AUTOCONFIRM=true',
      '-e','GOTRUE_DISABLE_SIGNUP=false','public.ecr.aws/supabase/gotrue:v2.196.0']);
    authStage='endpoint';authUrl=endpoint(auth);
    authStage='health';await ready(authUrl+'/health');
    console.log('DBR HTTP: GoTrue ready on private network without published ports');
  } catch(e) {report(authStage==='client'?client:auth,authStage,e);close();throw Error('DBR isolated GoTrue startup failed at '+authStage);}
  return {
    async users():Promise<DbrHttpActors>{
      const out={} as DbrHttpActors;
      for(const kind of ['owner','other','staff'] as const){
        const email='dbr-'+kind+'-'+randomBytes(8).toString('hex')+'@example.test';
        const created=await request(authUrl+'/admin/users',service,'POST',{email,password,email_confirm:true,role:'authenticated'});
        assert.equal(created.status,200,'GoTrue create synthetic user');
        const id=(created.data as {id:string}).id;assert.match(id,/^[a-f0-9-]{36}$/);
        const login=await request(authUrl+'/token?grant_type=password',anon,'POST',{email,password});
        assert.equal(login.status,200,'GoTrue password sign-in');
        const token=(login.data as {access_token:string}).access_token;
        assert.ok(typeof token==='string'&&token.split('.').length===3,'GoTrue issued token');
        const verified=await request(authUrl+'/user',token);
        assert.equal(verified.status,200,'GoTrue verified bearer');
        assert.equal((verified.data as {id:string}).id,id);
        out[kind]={id,email,token};
      }
      console.log('DBR HTTP: three synthetic GoTrue password sessions verified');
      return out;
    },
    async startRest(){
      let stage='container';
      try {
      run(rest,['-e','PGRST_DB_URI=postgres://dbr_rest_authenticator@'+db+':5432/deletion_engine_test',
        '-e','PGRST_DB_SCHEMAS=public','-e','PGRST_DB_ANON_ROLE=anon','-e','PGRST_JWT_SECRET='+secret,
        'public.ecr.aws/supabase/postgrest:v16.1']);
      stage='endpoint';restUrl=endpoint(rest);
      stage='health';await ready(restUrl+'/');
      console.log('DBR HTTP: PostgREST ready on private network without published ports');
      } catch(e) {report(rest,stage,e);throw Error('DBR isolated PostgREST startup failed at '+stage);}
    },
    async read(table:'owner_accessible_events'|'owner_accessible_markets'|'staff_accessible_markets'|'market_journals',query:string,actor?:Actor,range?:string){
      assert.ok(restUrl);
      const r=await request(restUrl+'/'+table+'?'+query,actor?.token??anon,'GET',undefined,range?{'Range-Unit':'items',Range:range}:{});
      return r;
    },
    async invalidToken(table:'owner_accessible_events'){
      return request(restUrl+'/'+table+'?select=id','invalid-token');
    },
    close,
  };
}
export type DbrHttpServices=Awaited<ReturnType<typeof startDbrHttpServices>>;
