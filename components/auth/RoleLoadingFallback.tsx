'use client';

import { usePathname } from 'next/navigation';

import { MarketDetailLoadingShell } from '@/components/markets/MarketDetailLoadingShell';
import { useRoleContext } from '@/lib/role-context';
import { GlobalLoadingSkeleton } from './GlobalLoadingSkeleton';
import { RoleAccessNotice } from './RoleAccessNotice';

/**
 * RoleLoadingFallback
 *
 * Renders a neutral skeleton while role state is unresolved. Permission and
 * fail-closed behavior remains in RoleGuard/useUserRole; this component only
 * controls the visual loading surface.
 */
export function RoleLoadingFallback() {
  const pathname = usePathname();
  const { roleRefreshState, refreshRole } = useRoleContext();
  if (roleRefreshState.needsRetry) {
    return <RoleAccessNotice onRetry={refreshRole} />;
  }
  if (pathname?.startsWith('/markets/detail')) {
    return <MarketDetailLoadingShell />;
  }

  return <GlobalLoadingSkeleton message="已登入，正在確認使用權限…" />;
}
