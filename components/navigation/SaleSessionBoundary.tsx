'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useRoleContext } from '@/lib/role-context';
import { useAuth } from '@/lib/supabase/auth-context';
import { deriveRoleCapabilities } from '@/lib/permissions/role-capabilities';
import { sharedDraftStore } from '@/lib/sales/transaction-drafts';
import { sharedSubmissionController } from '@/lib/sales/submission-controller';
import { warnOnPageExit } from '@/lib/platform/unfinished-sale-exit';
import { useSubscriptionExperience } from '@/components/subscription/SubscriptionExperienceProvider';

function watchUnfinished(onChange: () => void) {
  const unsubDraft = sharedDraftStore.subscribe(onChange);
  const unsubSale = sharedSubmissionController.subscribe(onChange);
  return () => { unsubDraft(); unsubSale(); };
}
const hasUnfinished = () => sharedDraftStore.hasDirtyDrafts() || sharedSubmissionController.isLocked;
const serverEmpty = () => false;

// Above AuthGuard: signing out unmounts the protected pages, but the in-memory
// store must still be cleared. A transient role refresh is not a revocation.
export function SaleSessionBoundary() {
  const { user, loading } = useAuth();
  const { userRole, roleRefreshState } = useRoleContext();
  const userId = user?.id;
  const ownerId = userRole.isStaff ? userRole.ownerId : userId;
  const last = useRef<{ userId: string; ownerId?: string } | null>(null);
  const unfinished = useSyncExternalStore(watchUnfinished, hasUnfinished, serverEmpty);

  useEffect(() => {
    if (!userId) {
      if (!loading && last.current) {
        last.current = null;
        sharedDraftStore.clearAll();
      }
      return;
    }
    const previous = last.current;
    const changedUser = previous && previous.userId !== userId;
    if (changedUser) sharedDraftStore.clearAll();
    if (!roleRefreshState.isAuthorizationFresh) {
      if (!previous || changedUser) last.current = { userId };
      return;
    }
    const permissions = deriveRoleCapabilities({
      isOwner: roleRefreshState.permissions.isOwner, staffRole: userRole.staffRole,
    });
    const changedOwner = previous?.ownerId && previous.ownerId !== ownerId;
    if (!changedUser && (changedOwner || !ownerId || !permissions.canRecordDeal)) {
      sharedDraftStore.clearAll();
    }
    last.current = { userId, ownerId };
  }, [userId, loading, ownerId, userRole.staffRole, roleRefreshState.isAuthorizationFresh,
    roleRefreshState.permissions.isOwner]);

  useEffect(() => unfinished ? warnOnPageExit() : undefined, [unfinished]);
  return null;
}

// Only a confirmed loss of entitlement clears a draft. The existing gate
// blocks unavailable accounts without destroying work during revalidation.
export function SaleEntitlementBoundary() {
  const { tier, isStaff } = useSubscriptionExperience();
  useEffect(() => {
    if (!isStaff && tier === 'free') sharedDraftStore.clearAll();
  }, [tier, isStaff]);
  return null;
}
