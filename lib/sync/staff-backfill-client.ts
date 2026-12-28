import { buildAppApiUrl } from '@/lib/api/client';
import { fetchAppApi } from '@/lib/api/transport';
import { normalizeEventForCloud } from '@/lib/data-mappers';
import { supabase } from '@/lib/supabase/client';
import type { Event } from '@/types/db';
import { backfillDigest, isManualBackfill, validReceiptRequest } from './staff-backfill-receipt';

export async function confirmStaffBackfill(event: Event, brandId: string): Promise<boolean> {
  if (event.type !== 'deal_closed' || !event.actor_id || event.actor_id === 'local' ||
      event.actor_id === brandId || !isManualBackfill(event.payload)) return false;
  try {
    const row = normalizeEventForCloud(event);
    const body = { eventId: row.id, marketId: row.market_id, brandId, digest: await backfillDigest(brandId, row) };
    if (!validReceiptRequest(body)) return false;
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error || !session?.access_token || session.user.id !== event.actor_id) return false;
    const response = await fetchAppApi(buildAppApiUrl('/api/sales/backfill-receipt'), {
      method: 'POST', redirect: 'error', cache: 'no-store', credentials: 'omit',
      headers: { Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }, { timeoutMs: 8000 });
    if (response.status !== 200) return false;
    const result = await response.json();
    return result?.confirmed === true && result.eventId === body.eventId;
  } catch {
    return false;
  }
}
