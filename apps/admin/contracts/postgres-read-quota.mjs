// Disposable, fixed-cardinality resource quota. No request-derived SQL keys.
// Uses the accepted row-lock-before-clock algorithm on a separate table.
const CONSUME = `WITH locked AS MATERIALIZED (
  SELECT bucket, window_started_at, window_seconds, used, max_hits
  FROM admin_fixture.read_quota_buckets
  WHERE bucket = $1
  FOR UPDATE
), timed AS MATERIALIZED (
  SELECT locked.*, clock_timestamp() AS observed_at FROM locked
), consumed AS (
  UPDATE admin_fixture.read_quota_buckets AS target
  SET window_started_at = CASE
        WHEN timed.window_started_at IS NULL OR
          timed.observed_at >= timed.window_started_at + timed.window_seconds * interval '1 second'
        THEN timed.observed_at ELSE timed.window_started_at END,
      used = CASE
        WHEN timed.window_started_at IS NULL OR
          timed.observed_at >= timed.window_started_at + timed.window_seconds * interval '1 second'
        THEN 1 ELSE timed.used + 1 END
  FROM timed
  WHERE target.bucket = timed.bucket AND (
    timed.window_started_at IS NULL OR (
      timed.observed_at >= timed.window_started_at AND (
        timed.observed_at >= timed.window_started_at + timed.window_seconds * interval '1 second'
        OR timed.used < timed.max_hits
      )
    )
  )
  RETURNING 1
)
SELECT CASE WHEN EXISTS (SELECT 1 FROM consumed) THEN true
  WHEN EXISTS (SELECT 1 FROM locked) THEN false
  ELSE NULL END AS allowed`;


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
