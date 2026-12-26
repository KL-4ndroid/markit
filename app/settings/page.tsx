'use client';

import { useState } from 'react';

import { salesSettingsPresentation } from '@/lib/subscription/ui-presentation';
import { useSubscriptionExperience } from '@/components/subscription/SubscriptionExperienceProvider';
import { SubscriptionSimulationPanel } from '@/components/subscription/SubscriptionSimulationPanel';

import {
  Camera,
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
  const groups = getSettingsDestinationGroups(isStaff);
  const [activeSection, setActiveSection] = useState('settings-personalization');
  const settingsIndexItems = [
    { id: 'settings-personalization', label: '個人化' },
    ...groups.map(group => ({ id: `settings-${group.id}`, label: group.label })),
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
      description="帳號、團隊、營業偏好與系統工具都集中在這裡。"
      icon={MoreHorizontal}
      isStaff={isStaff}
      maxWidthClass="max-w-5xl"
    >
      <div className="lg:grid lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start lg:gap-8">
        <aside className="mb-6 border-b border-primary/10 pb-5 lg:sticky lg:top-6 lg:mb-0 lg:border-b-0 lg:border-r lg:pb-0 lg:pr-6">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 lg:block">
            <div className="min-w-0">
              <p className="break-words text-sm font-semibold text-foreground [overflow-wrap:anywhere]">{user?.email ?? '尚未登入'}</p>
              <p className="mt-1 text-xs text-muted-foreground">目前身分：{roleLabel}</p>
            </div>
            <span className="shrink-0 rounded-full bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary lg:mt-3 lg:inline-flex">
              {isStaff ? '團隊模式' : '營運者'}
            </span>
          </div>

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

          <div className="space-y-6">
            {!isStaff && <SubscriptionSimulationPanel />}
            <SettingsSection id="settings-personalization" title="個人化">
              <SettingsActionRow
                label="外觀與主題"
                description="選擇喜歡的配色，打造自己的出攤介面"
                icon={Palette}
                onClick={() => window.dispatchEvent(new Event(THEME_LAB_OPEN_EVENT))}
              />
            </SettingsSection>
            <SettingsSection id="settings-subscription" title="訂閱方案">
              <SettingsMenuRow href="/subscription" label="目前方案與功能" description="免費、輕量與高階版的功能範圍" icon={Users} />
            </SettingsSection>

            {groups.map((group) => (
              <SettingsSection key={group.id} id={`settings-${group.id}`} title={group.label}>
                {group.items.filter(item => isStaff || item.id !== 'team' || canAnalyze).map((item) => (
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
          </div>
        </div>
      </div>
    </SettingsPageShell>
  );
}
