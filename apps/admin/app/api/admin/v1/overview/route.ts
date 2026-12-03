import { handleOverview } from '../../../../../server/overview-runtime';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  return handleOverview(request);
}
