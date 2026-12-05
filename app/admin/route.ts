import { respond, unavailable } from './http';


export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

async function handle(request: Request) {
  if (process.env.ADMIN_RUNTIME_ENABLED !== '1') return unavailable(request.method === 'HEAD');
  try {
    const { activeAdminRuntime } = await import('./runtime');
    const admin = activeAdminRuntime();
    if (admin) return await respond(request, admin);
  } catch {
    // Invalid or unavailable server configuration keeps the entry closed.
  }
  return unavailable(request.method === 'HEAD');
}

export { handle as GET, handle as HEAD, handle as POST };
