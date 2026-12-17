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
  const auth=db+'-auth',rest=db+'-rest',secret=randomBytes(48).toString('hex');
  const password=randomBytes(24).toString('hex')+'Aa1!';
  const label='feria-purpose='+purpose;
  const inspect=(name:string)=>JSON.parse(docker(['inspect',name]))[0];
  const networkInfo=JSON.parse(docker(['network','inspect',network]))[0];
  assert.equal(networkInfo.Internal,true);
  assert.equal(networkInfo.Labels['feria-purpose'],purpose);
  const check=(name:string,requireAttached=true)=>{
    const c=inspect(name);
    assert.equal(c.Config.Labels['feria-purpose'],purpose);
    assert.equal(c.HostConfig.NetworkMode,network);
    assert.equal(c.Mounts.filter((m:{Type:string})=>m.Type==='bind').length,0);
    if(requireAttached) assert.deepEqual(Object.keys(c.NetworkSettings.Networks),[network]);
    return c;
  };
  check(db);
  const endpoint=(name:string,port:string)=>{
    const c=check(name), bindings=c.NetworkSettings.Ports?.[port];
    const configured=c.HostConfig.PortBindings?.[port];
    assert.ok(Array.isArray(configured)&&configured.length===1&&configured[0].HostIp==='127.0.0.1','DBR configured loopback binding missing');
    assert.ok(Array.isArray(bindings)&&bindings.length===1,'DBR effective loopback binding missing');
    assert.equal(bindings[0].HostIp,'127.0.0.1');
    assert.match(bindings[0].HostPort,/^\d+$/);
    return 'http://127.0.0.1:'+bindings[0].HostPort;
  };
  const started=new Set<string>();
  const errorDetail=(e:unknown)=> {
    const x=e as {stderr?:unknown;message?:unknown};
    return String(x?.stderr??x?.message??'');
  };
  const run=(name:string,args:string[])=>{
    const serviceName=name===auth?'GoTrue':'PostgREST';
    const image=args[args.length-1];
    // Retain failed/stopped fixture containers until verified cleanup; --rm
    // previously destroyed the only evidence of early startup failure.
    let stage='image-pull';
    try {
      docker(['pull',image]);
      stage='container-create';
      docker(['create','--name',name,'--network',network,'--label',label,...args]);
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
    const serviceName=name===auth?'GoTrue':'PostgREST';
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
        console.log('PASS DBR isolated '+(name===auth?'GoTrue':'PostgREST')+' removed');}
      catch {failed=true;console.error('DBR fixture service cleanup failed');}
    }
    if(failed)throw Error('DBR fixture verified cleanup failed');
  };
  async function ready(url:string) {
    for(let i=0;i<100;i++){try{const r=await fetch(url,{signal:AbortSignal.timeout(1000),redirect:'error'});if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,150));}
    throw Error('DBR local HTTP service health failed');
  }
  const jwt=(role:string)=>{
    const h=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url');
    const p=Buffer.from(JSON.stringify({role,iss:'supabase',aud:'authenticated',exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');
    return h+'.'+p+'.'+createHmac('sha256',secret).update(h+'.'+p).digest('base64url');
  };
  const service=jwt('service_role'),anon=jwt('anon');
  let authUrl='',restUrl='';
  async function request(url:string,token:string,method='GET',body?:unknown,headers:Record<string,string>={}) {
    assert.match(url,/^http:\/\/127\.0\.0\.1:\d+\//);
    const r=await fetch(url,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',...headers},
      body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(8000),redirect:'error'});
    let data:unknown=null;try{data=await r.json();}catch{}
    return {status:r.status,data};
  }
  let authStage='container';
  try {
    console.log('DBR HTTP: start isolated GoTrue');
    run(auth,['-p','127.0.0.1::9999','-e','GOTRUE_API_HOST=0.0.0.0','-e','GOTRUE_API_PORT=9999',
      '-e','API_EXTERNAL_URL=http://127.0.0.1','-e','GOTRUE_SITE_URL=http://127.0.0.1','-e','GOTRUE_DB_DRIVER=postgres',
      '-e','GOTRUE_DB_DATABASE_URL=postgres://postgres@'+db+':5432/deletion_engine_test?sslmode=disable&search_path=auth',
      '-e','GOTRUE_DB_NAMESPACE=auth','-e','GOTRUE_JWT_SECRET='+secret,'-e','GOTRUE_JWT_ADMIN_ROLES=service_role',
      '-e','GOTRUE_JWT_AUD=authenticated','-e','GOTRUE_JWT_DEFAULT_GROUP=authenticated','-e','GOTRUE_MAILER_AUTOCONFIRM=true',
      '-e','GOTRUE_DISABLE_SIGNUP=false','public.ecr.aws/supabase/gotrue:v2.196.0']);
    authStage='endpoint';authUrl=endpoint(auth,'9999/tcp');
    authStage='health';await ready(authUrl+'/health');
    console.log('DBR HTTP: GoTrue ready on verified loopback');
  } catch(e) {report(auth,authStage,e);close();throw Error('DBR isolated GoTrue startup failed at '+authStage);}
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
      run(rest,['-p','127.0.0.1::3000','-e','PGRST_DB_URI=postgres://dbr_rest_authenticator@'+db+':5432/deletion_engine_test',
        '-e','PGRST_DB_SCHEMAS=public','-e','PGRST_DB_ANON_ROLE=anon','-e','PGRST_JWT_SECRET='+secret,
        'public.ecr.aws/supabase/postgrest:v16.1']);
      stage='endpoint';restUrl=endpoint(rest,'3000/tcp');
      stage='health';await ready(restUrl+'/');
      console.log('DBR HTTP: PostgREST ready on verified loopback');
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
