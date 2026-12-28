import { authenticateAppApiRequest, createAppApiUserSupabaseClient } from '@/lib/api/server/auth';
import { applyAppApiCors, createAppApiCorsPreflightResponse, createAppApiCorsRejectionResponse } from '@/lib/api/server/cors';
import { createAppApiJsonResponse } from '@/lib/api/server/response';
import { validReceiptRequest } from '@/lib/sync/staff-backfill-receipt';
import { verifyStaffBackfill } from '@/lib/sync/staff-backfill.server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const cors = { allowedMethods: ['POST', 'OPTIONS'] as const };
const maxBytes = 512;

async function readProof(request: Request) {
  if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json' ||
      !request.body || Number(request.headers.get('content-length')) > maxBytes) return null;
  const reader = request.body.getReader();
  const buffer = new Uint8Array(maxBytes);
  let used = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (used + value.length > maxBytes) {
        await reader.cancel();
        return null;
      }
      buffer.set(value, used);
      used += value.length;
    }
    const body: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, used)));
    return validReceiptRequest(body) ? body : null;
  } finally {
    reader.releaseLock();
  }
}

export async function POST(request: Request) {
  const rejection = createAppApiCorsRejectionResponse(request, cors);
  if (rejection) return rejection;
  const reply = (eventId?: string) => applyAppApiCors(request,
    createAppApiJsonResponse(eventId ? { confirmed: true, eventId } : { confirmed: false }), cors);
  try {
    const proof = await readProof(request);
    if (!proof) return reply();
    const auth = await authenticateAppApiRequest(request);
    if (!auth.ok) return reply();
    const user = createAppApiUserSupabaseClient(request);
    return reply(user && await verifyStaffBackfill(user, auth.actor.actorId, proof) ? proof.eventId : undefined);
  } catch {
    // A failed check must not leak which record, permission or field differed.
    return reply();
  }
}

export const OPTIONS = (request: Request) => createAppApiCorsPreflightResponse(request, cors);
