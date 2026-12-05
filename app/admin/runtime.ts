import 'server-only';
import pg, { type PoolClient } from 'pg';
import { makeSupabaseAdminIdentity } from '../../apps/admin/server/supabase-identity';
import { createPostgresRefreshedFactorObservation } from '../../apps/admin/contracts/postgres-provider-observation.mjs';
import { createPermissionMvpStorage } from '../../apps/admin/contracts/permission-mvp-storage.mjs';

const ports = ['OBSERVER', 'SESSION', 'QUOTA', 'LOOKUP', 'PRO'] as const;
const roles = ['stallight_admin_observer', 'stallight_admin_session_api', 'stallight_admin_quota_api',
  'stallight_admin_lookup_api', 'stallight_admin_pro_api'];
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

function bad(): never {
  throw new Error('Admin runtime configuration unavailable');
}

function httpsOrigin(input?: string) {
  const url = new URL(input ?? '');
  if (url.protocol !== 'https:' || url.origin !== input) bad();
  return url.origin;
}

function key(input?: string) {
  if (!input || !/^[A-Za-z0-9_-]{43}$/.test(input)) return bad();
  const bytes = Buffer.from(input,'base64url');
  if (bytes.length !== 32 || bytes.toString('base64url') !== input) return bad();
  return bytes;
}

function dbConfig(connectionString: string | undefined, ca: string | undefined) {
  const url = new URL(connectionString ?? '');
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || url.search || url.hash ||
      !url.username || !url.password || !/^\/[^/]+$/.test(url.pathname)) return bad();
  const user = decodeURIComponent(url.username);
  if (['postgres','supabase_admin','service_role','anon','authenticated'].includes(user.split('.')[0])) return bad();
  return { connectionString, user, max:2, connectionTimeoutMillis:2500, idleTimeoutMillis:10000,
    statement_timeout:4000, query_timeout:5000,
    ssl:{ rejectUnauthorized:true, ...(ca ? {ca} : {}) }};
}

function compose(env: NodeJS.ProcessEnv) {
  const origin = httpsOrigin(env.ADMIN_ORIGIN);
  const authOrigin = httpsOrigin(env.ADMIN_SUPABASE_ORIGIN);
  const enrolledEmail = env.ADMIN_ENROLLED_EMAIL ?? '';
  const enrolledUserId = env.ADMIN_ENROLLED_USER_ID ?? '';
  const publishableKey = env.ADMIN_SUPABASE_PUBLISHABLE_KEY ?? '';
  const activeKeyId = env.ADMIN_ACCESS_KEY_ID ?? '';
  const pendingKey = key(env.ADMIN_PENDING_KEY), accessKey = key(env.ADMIN_ACCESS_KEY), csrfKey = key(env.ADMIN_CSRF_KEY);
  if (!uuid.test(enrolledUserId) || enrolledEmail.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(enrolledEmail) ||
      !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey) || !/^[A-Za-z0-9_-]{1,40}$/.test(activeKeyId) ||
      pendingKey.equals(accessKey) || pendingKey.equals(csrfKey) || accessKey.equals(csrfKey)) bad();

  const db = ports.map(port => dbConfig(env['ADMIN_'+port+'_DATABASE_URL'],env.ADMIN_DATABASE_CA_PEM));
  if (new Set(db.map(config => config.user)).size !== db.length) bad();
  const query = db.map(({user,...options}, index) => {
    const pool = new pg.Pool(options);
    // An idle disconnect is connection state, not an exception to expose.
    pool.on('error', () => {});
    const verified = new WeakSet<PoolClient>();
    return async (sql: string, args: unknown[] = []) => {
      const client = await pool.connect();
      let failed = true;
      try {
        if (!verified.has(client)) {
          const {rows} = await client.query(
            "SELECT current_user AS name, pg_has_role(current_user,$1,'USAGE') AS owns_port, " +
            "NOT rolbypassrls AND NOT rolsuper AND NOT rolcreaterole AND NOT rolcreatedb AS restricted FROM pg_roles WHERE rolname=current_user",
            [roles[index]]);
          const role = rows[0];
          // PgBouncer may require a project-qualified user at the boundary.
          if (!role?.owns_port || !role.restricted || role.name !== user.split('.')[0]) bad();
          verified.add(client);
        }
        const result = await client.query(sql,args);
        failed = false;
        return result;
      } finally {
        client.release(failed);
      }
    };
  });
  const [observer,sessionQuery,quotaQuery,lookupQuery,proQuery] = query;
  const checkLiveSession = createPostgresRefreshedFactorObservation({query:observer,now:Date.now});
  const {identity,mfa} = makeSupabaseAdminIdentity({
    origin:authOrigin,publishableKey,enrolledEmail,enrolledUserId,checkLiveSession,refreshMode:true,
  });
  const storage = createPermissionMvpStorage({
    origin,identity,mfa,pendingKey,accessKeys:new Map([[activeKeyId,accessKey]]),activeKeyId,
    sessionQuery,quotaQuery,lookupQuery,proQuery,
  });
  return {origin,csrfKey,storage,async available() {
    const {rows} = await sessionQuery('SELECT stallight_admin_private.admin_runtime_available() AS enabled');
    return rows.length===1 && rows[0]?.enabled===true;
  }};
}

export type AdminRuntime = ReturnType<typeof compose>;
let runtime: AdminRuntime | undefined;

export function activeAdminRuntime() {
  if (process.env.ADMIN_RUNTIME_ENABLED !== '1') return null;
  // Runtime-only variables are read on first enabled request, not during build.
  return runtime ??= compose(process.env);
}
