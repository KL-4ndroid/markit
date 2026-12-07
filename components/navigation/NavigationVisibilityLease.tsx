'use client';

import { useEffect } from 'react';
import { navigationStore } from '@/lib/navigation-store';

/** UI-only lease. Every mounted surface has an independent lifetime. */
export function useNavigationVisibilityLease(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    return navigationStore.acquireHideLease();
  }, [active]);
}

/** Render inside the actual page branch, so loading/role exits also release it. */
export function NavigationVisibilityLease({ active }: { active: boolean }) {
  useNavigationVisibilityLease(active);
  return null;
}
