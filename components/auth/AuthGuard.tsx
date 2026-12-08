'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/lib/supabase/auth-context';
import { isPathWithinAnyRoute } from '@/lib/navigation/public-route';
import { getNetworkPort } from '@/lib/platform/network-capability';
import { GlobalLoadingSkeleton } from './GlobalLoadingSkeleton';
import { WelcomeScreen } from './WelcomeScreen';
import { OfflineBanner } from './OfflineBanner';
import { StaffStatusMonitor } from './StaffStatusMonitor';
import { RoleStatusBanner } from './RoleStatusBanner';
import { StatusBannerStack } from './StatusBannerStack';

const PUBLIC_ROUTES = ['/privacy', '/terms', '/about', '/demo', '/join'];

interface AuthGuardProps {
  children: React.ReactNode;
}

function handleGetStarted() {
  window.dispatchEvent(new CustomEvent('auth:open-login'));
}

function subscribeToNetwork(onChange: () => void) {
  return getNetworkPort().subscribe(onChange);
}

function isOnline() {
  return getNetworkPort().getCurrentStatus().connected;
}

function OfflineAccess({ children }: AuthGuardProps) {
  const [hasOfflineData, setHasOfflineData] = useState<boolean | null>(null);

  useEffect(() => {
    let current = true;
    void import('@/lib/db')
      .then(({ db }) => db.markets.count())
      .then(count => { if (current) setHasOfflineData(count > 0); })
      .catch(() => { if (current) setHasOfflineData(false); });
    return () => { current = false; };
  }, []);

  if (hasOfflineData === null) {
    return <GlobalLoadingSkeleton message="正在確認這台裝置的資料…" />;
  }
  if (hasOfflineData) {
    return (
      <>
        <StatusBannerStack><OfflineBanner /></StatusBannerStack>
        {children}
      </>
    );
  }
  return <WelcomeScreen onGetStarted={handleGetStarted} />;
}

function SignedOutView({ children }: AuthGuardProps) {
  const online = useSyncExternalStore(subscribeToNetwork, isOnline, () => true);
  return online ? <WelcomeScreen onGetStarted={handleGetStarted} /> : <OfflineAccess>{children}</OfflineAccess>;
}

export function AuthGuard({ children }: AuthGuardProps) {
  const { user, loading } = useAuth();
  const pathname = usePathname();

  if (isPathWithinAnyRoute(pathname, PUBLIC_ROUTES)) {
    return <>{children}</>;
  }

  if (loading) {
    return <GlobalLoadingSkeleton message="正在確認登入狀態…" />;
  }

  if (user) {
    return (
      <>
        <StatusBannerStack>
          <RoleStatusBanner />
          <OfflineBanner readOnly={false} />
        </StatusBannerStack>
        {children}
        <StaffStatusMonitor />
      </>
    );
  }

  return <SignedOutView>{children}</SignedOutView>;
}
