import { handleAuth } from '../../../../../server/auth-runtime';
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export async function POST(request: Request) { return handleAuth(request); }
