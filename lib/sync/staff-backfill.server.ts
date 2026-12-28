import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getAppApiSupabasePublicConfig } from '@/lib/api/server/auth';
import { checkSubscriptionRead } from '@/lib/subscription/read-access';
import { parseSubscriptionWriteDecision } from '@/lib/subscription/write-access';
import { canonicalDealJson } from './deal-identity';
import { backfillDigest, isManualBackfill, type ReceiptRequest } from './staff-backfill-receipt';

// Never use an elevated key for the actor's visibility check. The staff view
// scopes the event to this user's active relationship and current read tier.
async function visibleReceipt(client: SupabaseClient, actor: string, proof: ReceiptRequest) {
  const { data, error } = await client.from('staff_accessible_events')
    .select('id, actor_id, market_id, type, timestamp, payload, permissions, relationship_owner_id')
    .eq('access_type', 'staff').eq('relationship_owner_id', proof.brandId)
    .eq('actor_id', actor).eq('market_id', proof.marketId).eq('type', 'deal_closed')
    .eq('id', proof.eventId).maybeSingle();
  if (error || !data || data.permissions?.can_view !== true ||
      ![2, 3].includes(data.permissions.infoLevel)) return null;
  return data;
}

// Limit repeated failed comparisons in a warm server instance. This is in
// addition to the actor and payload restrictions, never an authorization gate.
const misses = new Map<string, { count: number; until: number }>();

export async function verifyStaffBackfill(
  user: SupabaseClient, actor: string, proof: ReceiptRequest
): Promise<boolean> {
  const config = getAppApiSupabasePublicConfig();
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!config || !key || key === config.publicKey || actor === proof.brandId) return false;
  const bucket = actor + '/' + proof.eventId;
  const previous = misses.get(bucket);
  if (previous && previous.until > Date.now() && previous.count >= 3) return false;
  const visible = await visibleReceipt(user, actor, proof);
  if (!visible || visible.payload?.isManualEntry !== true || visible.payload.isBackfill !== true) return false;

  const server = createClient(config.url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  // Both checks enforce the existing account/team rules, including revoked
  // relationships and roles that may view receipts but cannot record them.
  const [read, write] = await Promise.all([
    checkSubscriptionRead(server, actor, proof.brandId, 'sales'),
    server.rpc('check_subscription_write_for_actor', {
      p_actor: actor, p_owner: proof.brandId, p_feature: 'sales',
    }),
  ]);
  if (!read.allowed || write.error || !parseSubscriptionWriteDecision(write.data)?.allowed) return false;

  const { data: original, error } = await server.from('events')
    .select('id, actor_id, market_id, type, timestamp, payload')
    .eq('actor_id', actor).eq('market_id', proof.marketId)
    .eq('type', 'deal_closed').eq('id', proof.eventId).maybeSingle();
  if (error || !original || !isManualBackfill(original.payload) ||
      original.payload.market_id !== proof.marketId) return false;

  // Only the cost the actor supplied on a manual backfill may be hidden.
  // A product snapshot, another author's sale or any extra redaction is ineligible.
  const projected = { ...original.payload };
  delete projected.manualCost;
  if (canonicalDealJson(projected) !== canonicalDealJson(visible.payload)) return false;
  const expected = await backfillDigest(proof.brandId, original);
  if (!timingSafeEqual(Buffer.from(expected, 'hex'), Buffer.from(proof.digest, 'hex'))) {
    if (misses.size >= 1024) misses.delete(misses.keys().next().value!);
    misses.set(bucket, previous && previous.until > Date.now()
      ? { ...previous, count: previous.count + 1 } : { count: 1, until: Date.now() + 60_000 });
    return false;
  }
  misses.delete(bucket);
  return true;
}
