// Disposable, fixed-cardinality resource quota. No request-derived SQL keys.
// Only the fixed database operation is executable by the fixture caller.
// The SQL body in the fixture owns policy, time and locking.
const CONSUME = 'SELECT admin_fixture.consume_read_quota($1::text) AS allowed';


const uuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
export function createFixtureReadQuota(query){
 if(typeof query!=='function')throw Error('Read quota unavailable');
 async function consume(bucket){
  try{
   const r=await query(CONSUME,[bucket]);
   if(r?.rowCount!==1||!Array.isArray(r.rows)||r.rows.length!==1)return null;
   const a=r.rows[0]?.allowed;return typeof a==='boolean'?a:null;
  }catch{return null;}
 }
 return Object.freeze({
  takeReadIngress:()=>consume('read_ingress'),
  takeLogoutLookup:()=>consume('logout_lookup'),
  async takeOverview(input){
   if(!uuid(input?.principalId)||input.capability!=='overview.read')return null;
   // One enrolled-admin candidate: never allocate buckets per input identity.
   return consume('overview');
  }
 });
}
