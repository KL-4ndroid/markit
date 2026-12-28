'use client';

import { useState } from 'react';
import Link from 'next/link';

import { salesSettingsPresentation } from '@/lib/subscription/ui-presentation';
import { useSubscriptionExperience } from '@/components/subscription/SubscriptionExperienceProvider';
import { SubscriptionSimulationPanel } from '@/components/subscription/SubscriptionSimulationPanel';

import {
  Camera,
  ChevronRight,
  Cloud,
  Database,
  MoreHorizontal,
  MapPin,
  Palette,
  Smartphone,
  Users,
  type LucideIcon,
} from 'lucide-react';

import {
  SettingsActionRow,
  SettingsMenuRow,
  SettingsSection,
} from '@/components/settings/SettingsMenu';
import { SettingsPageShell } from '@/components/settings/SettingsPageShell';
import { StaffModeNotice } from '@/components/staff/StaffModeNotice';
import { useRoleContext } from '@/lib/role-context';
import { useAuth } from '@/lib/supabase/auth-context';
import { useSyncContext } from '@/lib/sync-context';
import { getSyncPresentation } from '@/lib/sync/sync-presentation';
import { THEME_LAB_OPEN_EVENT } from '@/lib/theme-lab';
import {
  getSettingsDestinationGroups,
  type SettingsDestinationId,
} from '@/lib/settings/settings-navigation';

const DESTINATION_ICONS: Record<SettingsDestinationId, LucideIcon> = {
  account: Cloud,
  team: Users,
  sales: Camera,
  data: Database,
  regions: MapPin,
  app: Smartphone,
};

export default function SettingsPage() {
  const { user } = useAuth();
  const { tier, canAnalyze } = useSubscriptionExperience();
  const { userRole, isStaff } = useRoleContext();
  const sync = getSyncPresentation(useSyncContext());
  const groups = getSettingsDestinationGroups(isStaff);
  const account = groups.flatMap(group => group.items).find(item => item.id === 'account');
  const [activeSection, setActiveSection] = useState('settings-workspace');
  const settingsIndexItems = [
    ...groups.map(group => ({ id: `settings-${group.id}`, label: group.label })),
    { id: 'settings-personalization', label: '個人化' },
    { id: 'settings-subscription', label: '訂閱方案' },
  ];
  const roleLabel = isStaff
    ? userRole.staffRole === 'manager'
      ? 'Manager 管理員'
      : userRole.staffRole === 'operator'
        ? 'Operator 現場紀錄'
        : 'Viewer 檢視'
    : '老闆';

  return (
    <SettingsPageShell
      title="更多"
      description={isStaff ? '查看團隊權限與裝置設定' : '管理營業偏好與裝置設定'}
      icon={MoreHorizontal}
      isStaff={isStaff}
      maxWidthClass="max-w-5xl"
    >
      <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        <aside className="mb-5 min-w-0 lg:sticky lg:top-6 lg:mb-0">
          {account && (
            <Link href={account.href} className="block rounded-card border border-atelier-line bg-atelier-paper p-4 hover:border-primary/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
              <span className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Cloud className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                {account.label}
                <ChevronRight className="ml-auto h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </span>
              <span className="mt-2 block text-sm text-foreground [overflow-wrap:anywhere]">{user?.email ?? '尚未登入'}</span>
              <span className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
                <span>{roleLabel}</span>
                {user && <span className={`rounded-full px-2 py-1 ${sync.tone}`}>{sync.label}</span>}
              </span>
            </Link>
          )}

          <nav className="mt-7 hidden space-y-1 lg:block" aria-label="設定分類">
            {settingsIndexItems.map(item => (
              <a
                key={item.id}
                href={`#${item.id}`}
                aria-current={activeSection === item.id ? 'true' : undefined}
                onClick={() => setActiveSection(item.id)}
                className={`block min-h-11 rounded-control px-3 py-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${activeSection === item.id ? 'bg-primary/10 text-primary' : 'text-muted-foreground hover:bg-primary/5 hover:text-foreground'}`}
              >
                {item.label}
              </a>
            ))}
          </nav>
        </aside>

        <div className="min-w-0">
          {isStaff && <StaffModeNotice compact className="mb-6" />}

          <div className="space-y-5">
            {!isStaff && <SubscriptionSimulationPanel />}
            {groups.map((group) => (
              <SettingsSection key={group.id} id={`settings-${group.id}`} title={group.label}>
                {group.items.filter(item => item.id !== 'account' && (isStaff || item.id !== 'team' || canAnalyze)).map((item) => (
                  <SettingsMenuRow
                    key={item.id}
                    href={item.href}
                    label={item.id === 'sales' ? salesSettingsPresentation(tier).title : item.label}
                    description={item.id === 'sales' ? salesSettingsPresentation(tier).description : item.description}
                    icon={DESTINATION_ICONS[item.id]}
                  />
                ))}
              </SettingsSection>
            ))}
            <SettingsSection id="settings-personalization" title="個人化">
              <SettingsActionRow
                label="外觀與主題"
                description="更換介面配色"
                icon={Palette}
                onClick={() => window.dispatchEvent(new Event(THEME_LAB_OPEN_EVENT))}
              />
            </SettingsSection>
            <SettingsSection id="settings-subscription" title="訂閱方案">
              <SettingsMenuRow href="/subscription" label="目前方案與功能" description="免費、輕量與高階版的功能範圍" icon={Users} />
            </SettingsSection>
          </div>
        </div>
      </div>
    </SettingsPageShell>
  );
}
