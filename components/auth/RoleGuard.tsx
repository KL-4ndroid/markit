'use client';

import { usePathname } from 'next/navigation';
import { useRoleContext } from '@/lib/role-context';
import { RoleLoadingFallback } from './RoleLoadingFallback';

interface RoleGuardProps {
  children: React.ReactNode;
}

const PUBLIC_ROUTES = ['/privacy', '/terms', '/about', '/demo', '/join'];

function ProtectedRoleGuard({ children }: RoleGuardProps) {
  const { roleRefreshState } = useRoleContext();

  if (roleRefreshState.shouldShowBlockingFallback) {
    return <RoleLoadingFallback />;
  }

  // React 18 forwards unknown inert attributes only as strings.
  // Match AppBottomNavigationBar's tested compatibility pattern.
  const inertAttribute = roleRefreshState.isAuthorizationFresh ? undefined : ('' as unknown as boolean);
  return (
    <div
      className="contents"
      aria-busy={!roleRefreshState.isAuthorizationFresh || undefined}
      inert={inertAttribute}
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
