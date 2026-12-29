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
  const { isStaff, tier, isLoading } = useSubscriptionExperience();
  const { user } = useAuth();
  const { roleRefreshState } = useRoleContext();
  const surface = resolveSubscriptionSurface(pathname, tier, isStaff);
  // Preserve an already open, scoped product editor only. Never use a
  // remembered tier to authorize a new route, a query or a write.
  const productOwner = useRef<string | null>(null);
  const productScope = (pathname === '/products' || pathname === '/products/detail') && !isStaff && user?.id
    ? user.id + ':' + pathname : null;
  const checking = !roleRefreshState.isAuthorizationFresh || (isLoading && tier !== 'free');
  useEffect(() => {
    if (!productScope || !roleRefreshState.shouldMountProtectedChildren || productOwner.current !== productScope) productOwner.current = null;
    if (roleRefreshState.shouldMountProtectedChildren && !checking) productOwner.current = surface === 'content' ? productScope : null;
  }, [productScope, roleRefreshState.shouldMountProtectedChildren, checking, surface]);
  if (productScope && productScope === productOwner.current && roleRefreshState.shouldMountProtectedChildren
    && checking) return <>{children}</>;
  if (surface === 'light_notice') return <SubscriptionFeatureNotice />;
  if (surface === 'basic_summary') return <BasicBusinessSummary />;
  if (surface === 'advanced_notice') return <SubscriptionFeatureNotice advanced />;
  return <>{children}</>;
}
