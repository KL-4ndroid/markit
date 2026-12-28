'use client';

import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { toast } from 'sonner';
import { useSubscriptionExperience } from '@/components/subscription/SubscriptionExperienceProvider';
import { useRoleContext } from '@/lib/role-context';
import { useAuth } from '@/lib/supabase/auth-context';
import { deriveRoleCapabilities } from '@/lib/permissions/role-capabilities';
import { pendingForCashier, watchPending, type PendingSale } from '@/lib/platform/pending-sale';
import { sharedSubmissionController as controller } from '@/lib/sales/submission-controller';
import { sharedDraftStore, saleWorkspace } from '@/lib/sales/transaction-drafts';
import { saveSaleMode } from '@/lib/platform/sale-mode-preference';

// Checking yesterday's receipt must remain possible after the market closes.
// No totals or order details are displayed outside the original workspace.
export function PendingSaleNotice() {
  const { user } = useAuth();
  const { userRole, roleRefreshState, isLoading } = useRoleContext();
  const { canRecord, isStaff } = useSubscriptionExperience();
  const brand = userRole.isStaff ? userRole.ownerId : user?.id;
  const allowed = !isLoading && isStaff === userRole.isStaff && (isStaff || canRecord) &&
    roleRefreshState.isAuthorizationFresh && deriveRoleCapabilities({
      isOwner: roleRefreshState.permissions.isOwner, staffRole: userRole.staffRole,
    }).canRecordDeal;
  const raw = useSyncExternalStore(watchPending, () =>
    allowed && user?.id && brand ? pendingForCashier(user.id, brand) : '[]', () => '[]');
  useSyncExternalStore(controller.subscribe, controller.version, () => 0);
  const pending: PendingSale[] = JSON.parse(raw);
  return pending.map(marker => controller.state === 'submitting' && controller.belongsTo(saleWorkspace(marker.scope))
    ? null : <CheckOriginal key={marker.eventId} marker={marker} />);
}

function CheckOriginal({ marker }: { marker: PendingSale }) {
  const { scope, eventId, mode } = marker;
  const label = useId();
  const marketName = useLiveQuery(async () => {
    try {
      const { db } = await import('@/lib/db');
      const market = await db.markets.get(scope.marketId);
      return market && (market.relationship_owner_id ?? market.owner_id) === scope.brandId ? market.name : null;
    } catch { return null; }
  }, [scope.marketId, scope.brandId]);
  const [busy, setBusy] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  async function check() {
    const generation = sharedDraftStore.generation;
    const active = () => mounted.current && generation === sharedDraftStore.generation;
    setBusy(true);
    try {
      const { verifyPending } = await import('@/lib/sales/live-sale-checks');
      const sale = await verifyPending(scope, eventId, active);
      // The marker removal itself unmounts this notice.
      controller.resolveOriginal(saleWorkspace(scope), eventId);
      if (generation !== sharedDraftStore.generation) return;
      if (sale) {
        sharedDraftStore.confirmOriginal(scope, mode, eventId);
        saveSaleMode(scope, mode);
        toast.success('已核對原成交紀錄，請至回顧確認照片。');
      } else toast('已取消未寫入的原單，請確認後再記帳。');
    } catch {
      if (active()) toast.warning('仍無法確認，請保留本機資料，勿重複記帳。');
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return <aside className="flex flex-wrap items-center justify-between gap-2 bg-status-warn-bg px-4 text-sm text-status-warn-text">
    <span id={label} className="min-w-0 break-words py-1">{marketName || '市集末碼 ' + scope.marketId.slice(-8)} · 營業日 {scope.sessionDate} · {mode === 'quick' ? '快速記帳' : '商品點單'} · 單號末碼 {eventId.slice(-8)} 待核對</span>
    <button type="button" aria-describedby={label} className="min-h-11 px-2 font-semibold underline" disabled={busy} onClick={() => void check()}>
      {busy ? '核對中…' : '核對這筆交易'}
    </button>
  </aside>;
}
