'use client';

import { usePathname } from 'next/navigation';
import { useCallback } from 'react';
import { useRoleContext } from '@/lib/role-context';
import { RoleLoadingFallback } from './RoleLoadingFallback';

interface RoleGuardProps {
  children: React.ReactNode;
}

const PUBLIC_ROUTES = ['/privacy', '/terms', '/about', '/demo', '/join'];

function ProtectedRoleGuard({ children }: RoleGuardProps) {
  const { roleRefreshState } = useRoleContext();
  const isAuthorizationFresh = roleRefreshState.isAuthorizationFresh;
  const setProtectedContainer = useCallback((element: HTMLDivElement | null) => {
    // Ref assignment keeps the native lock compatible with React's differing inert prop handling.
    element?.toggleAttribute('inert', !isAuthorizationFresh);
  }, [isAuthorizationFresh]);

  if (roleRefreshState.shouldShowBlockingFallback) {
    return <RoleLoadingFallback />;
  }

  return (
    <div
      ref={setProtectedContainer}
      className="contents"
      aria-busy={!isAuthorizationFresh || undefined}
    >
      {children}
    </div>
  );
}

export function RoleGuard({ children }: RoleGuardProps) {
  const pathname = usePathname();
  const isPublicRoute = PUBLIC_ROUTES.some(route => pathname?.startsWith(route));

  if (isPublicRoute) {
    return <>{children}</>;
  }

  return <ProtectedRoleGuard>{children}</ProtectedRoleGuard>;
}
