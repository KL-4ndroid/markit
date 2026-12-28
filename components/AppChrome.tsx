'use client';

import dynamic from 'next/dynamic';
import { SaleEntitlementBoundary } from '@/components/navigation/SaleSessionBoundary';
import { PendingSaleNotice } from '@/components/sales/PendingSaleNotice';
import { SubscriptionExperienceProvider } from '@/components/subscription/SubscriptionExperienceProvider';
import { SubscriptionSurfaceGate } from '@/components/subscription/SubscriptionSurfaceGate';
import { usePathname } from 'next/navigation';
import { Toaster } from 'sonner';
import { AuthGuard } from '@/components/auth/AuthGuard';
import { AuthManager } from '@/components/auth/AuthManager';
import { RoleGuard } from '@/components/auth/RoleGuard';
import { SessionExpiredHandler } from '@/components/auth/SessionExpiredHandler';
import { AuthCacheBlockedDialog } from '@/components/auth/AuthCacheBlockedDialog';
import { InitialOwnerSyncGate } from '@/components/sync/InitialOwnerSyncGate';
import { BottomNavigation } from '@/components/BottomNavigation';
import { GlobalOverlayHost } from '@/components/global-overlays/GlobalOverlayHost';
import { PWASplashScreen } from '@/components/PWASplashScreen';
import { RegisterServiceWorker } from '@/app/register-sw';
import { RecurringOperationsMaterializationGate } from '@/components/recurring-operations/RecurringOperationsMaterializationGate';
import {
  AUTH_FLOW_PUBLIC_ROUTES,
  isPathWithinAnyRoute,
  STANDALONE_PUBLIC_ROUTES,
} from '@/lib/navigation/public-route';

const ThemeLabGate = dynamic(
  () => import('@/components/dev/ThemeLabGate').then((module) => module.ThemeLabGate),
  { ssr: false },
);

const RUNTIME_STANDALONE_PUBLIC_ROUTES = [
  ...STANDALONE_PUBLIC_ROUTES,
  ...(process.env.NEXT_PUBLIC_APP_RUNTIME_SMOKE === '1' ? ['/mobile-runtime-smoke'] : []),
];

function AppToaster() {
  return (
    <Toaster
      position="top-center"
      toastOptions={{
        style: {
          background: 'rgb(var(--brand-card))',
          color: 'rgb(var(--brand-foreground))',
          border: '1px solid rgb(var(--brand-primary) / 0.2)',
          borderRadius: '1rem',
          padding: '1rem',
        },
      }}
    />
  );
}

export function AppChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isStandalonePublicRoute = isPathWithinAnyRoute(pathname, RUNTIME_STANDALONE_PUBLIC_ROUTES);
  const isAuthFlowPublicRoute = isPathWithinAnyRoute(pathname, AUTH_FLOW_PUBLIC_ROUTES);

  if (isStandalonePublicRoute) {
    return (
      <>
        <main className="japanese-app">{children}</main>
        <RegisterServiceWorker />
        <AppToaster />
        <ThemeLabGate />
      </>
    );
  }

  if (isAuthFlowPublicRoute) {
    return (
      <>
        <main className="japanese-app">{children}</main>
        <AppToaster />
        <AuthManager />
        <SessionExpiredHandler />
        <AuthCacheBlockedDialog />
        <RegisterServiceWorker />
        <ThemeLabGate />
      </>
    );
  }

  return (
    <>
      <PWASplashScreen />
      <AuthGuard>
        <RoleGuard>
          <SubscriptionExperienceProvider>
          <SaleEntitlementBoundary />
          <InitialOwnerSyncGate><RecurringOperationsMaterializationGate /></InitialOwnerSyncGate>
          <div className="japanese-app min-h-screen bg-background">
            <a href="#app-workspace" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-navigation focus:rounded-control focus:bg-atelier-paper focus:p-3 focus:text-primary">
              跳到主要內容
            </a>
            <div className="app-chrome-layout lg:grid lg:min-h-dvh lg:grid-cols-[15rem_minmax(0,1fr)] xl:grid-cols-[16rem_minmax(0,1fr)]">
              <BottomNavigation />
              <main id="app-workspace" tabIndex={-1} className="app-chrome-content min-w-0 lg:pb-0">
                <InitialOwnerSyncGate showStatus><SubscriptionSurfaceGate><PendingSaleNotice />{children}</SubscriptionSurfaceGate></InitialOwnerSyncGate>
              </main>
            </div>
            <GlobalOverlayHost />
            <AppToaster />
          </div>
          </SubscriptionExperienceProvider>
        </RoleGuard>
      </AuthGuard>
      <AuthManager />
      <SessionExpiredHandler />
      <AuthCacheBlockedDialog />
      <RegisterServiceWorker />
      <ThemeLabGate />
    </>
  );
}
