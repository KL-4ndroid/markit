'use client';
import { APP_BRAND } from '@/lib/app-brand';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Beaker, ChevronRight, FileText, Info, LifeBuoy, ShieldCheck, Smartphone } from 'lucide-react';

import { SettingsPageShell } from '@/components/settings/SettingsPageShell';
import { useRoleContext } from '@/lib/role-context';
import { APP_METADATA } from '@/lib/app-metadata';
import { TEST_TOOLS_ENABLED } from '@/lib/app/build-profile';
import { getAppPlatform } from '@/lib/platform';

const PWAInstallButton = dynamic(
  () => import('@/components/PWAInstallButton').then((module) => module.PWAInstallButton),
  { ssr: false },
);

export default function AppSettingsPage() {
  const { isOwner, isStaff } = useRoleContext();
  const isWeb = getAppPlatform().kind === 'web';

  const versionContent = (
    <>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg">
        {/* eslint-disable-next-line @next/next/no-img-element -- PWA icon is a local optimized app asset. */}
        <img src="/icons/icon-192x192.png" alt="" className="h-full w-full object-contain" />
      </span>
      <span className="min-w-0 flex-1">
        <span id="version-title" className="block text-sm font-semibold text-foreground">{APP_METADATA.displayName}</span>
        <span className="mt-1 block text-xs text-muted-foreground">版本 {APP_METADATA.versionLabel}</span>
      </span>
    </>
  );

  return (
    <SettingsPageShell
      title="App 與版本"
      description={isWeb ? '管理主畫面安裝，並查看目前使用的版本與產品資訊。' : '查看目前使用的版本與產品資訊。'}
      icon={Smartphone}
      isStaff={isStaff}
      backHref="/settings"
    >
      <div className="space-y-6">
        {isWeb && <PWAInstallButton />}

        {TEST_TOOLS_ENABLED && isOwner ? (
          <section className="overflow-hidden rounded-card border border-primary/10 bg-white" aria-labelledby="market-text-import-lab-link-title">
            <Link
              href="/tools/market-text-import-lab"
              className="flex min-h-14 items-center gap-3 px-4 transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
            >
              <Beaker className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span id="market-text-import-lab-link-title" className="block text-sm font-medium text-foreground">市集文字解析實驗室</span>
                <span className="mt-1 block text-xs text-muted-foreground">測試文字解析與人工判讀，不會建立市集</span>
              </span>
              <ChevronRight className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
            </Link>
          </section>
        ) : null}

        <section className="rounded-card border border-primary/10 bg-white" aria-labelledby="version-title">
          <div className="flex w-full items-center gap-3 px-4 py-4 text-left">
            {versionContent}
          </div>

          <Link
            href="/about"
            className="flex min-h-14 items-center gap-3 border-t border-primary/10 px-4 transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
          >
            <Info className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
            <span className="flex-1 text-sm font-medium text-foreground">關於{APP_BRAND.name}</span>
            <ChevronRight className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          </Link>
        </section>

        <section className="divide-y divide-primary/10 overflow-hidden rounded-card border border-primary/10 bg-white">
          {[
            { href: '/support', label: '支援中心', icon: LifeBuoy },
            { href: '/privacy', label: '隱私政策', icon: ShieldCheck },
            { href: '/terms', label: '服務條款', icon: FileText },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="flex min-h-14 items-center gap-3 px-4 transition-colors hover:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
              >
                <Icon className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                <span className="flex-1 text-sm font-medium text-foreground">{item.label}</span>
                <ChevronRight className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
              </Link>
            );
          })}
        </section>
      </div>
    </SettingsPageShell>
  );
}
