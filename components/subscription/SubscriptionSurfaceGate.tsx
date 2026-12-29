'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';
import { useAuth } from '@/lib/supabase/auth-context';
import { useRoleContext } from '@/lib/role-context';
import { useSubscriptionExperience } from './SubscriptionExperienceProvider';
import { SubscriptionFeatureNotice } from './SubscriptionFeatureNotice';
import { BasicBusinessSummary } from './BasicBusinessSummary';
import { resolveSubscriptionSurface } from '@/lib/subscription/surface-access';

export function SubscriptionSurfaceGate({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? '';
  const { isStaff, tier } = useSubscriptionExperience();
  const { user } = useAuth();
  const { roleRefreshState } = useRoleContext();
  const surface = resolveSubscriptionSurface(pathname, tier, isStaff);
  // Preserve an already open, scoped product editor only. Never use a
  // remembered tier to authorize a new route, a query or a write.
  const productOwner = useRef<string | null>(null);
  const ownerId = pathname === '/products' && !isStaff ? user?.id : undefined;
  useEffect(() => {
    if (!ownerId || !roleRefreshState.shouldMountProtectedChildren) productOwner.current = null;
    else if (roleRefreshState.isAuthorizationFresh) productOwner.current = surface === 'content' ? ownerId : null;
  }, [ownerId, roleRefreshState.shouldMountProtectedChildren, roleRefreshState.isAuthorizationFresh, surface]);
  if (ownerId && ownerId === productOwner.current && roleRefreshState.shouldMountProtectedChildren
    && !roleRefreshState.isAuthorizationFresh) return <>{children}</>;
  if (surface === 'light_notice') return <SubscriptionFeatureNotice />;
  if (surface === 'basic_summary') return <BasicBusinessSummary />;
  if (surface === 'advanced_notice') return <SubscriptionFeatureNotice advanced />;
  return <>{children}</>;
}
