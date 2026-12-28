'use client';

import { Cloud } from 'lucide-react';
import Link from 'next/link';

import { AccountSyncPanel } from '@/components/settings/AccountSyncPanel';
import { SettingsPageShell } from '@/components/settings/SettingsPageShell';
import { useRoleContext } from '@/lib/role-context';
import { accountDeletionWorkflowUiEnabled } from '@/lib/subscription/account-deletion-workflow-gate';

export default function AccountSettingsPage() {
  const { isStaff } = useRoleContext();

  return (
    <SettingsPageShell
      title="帳號與同步"
      description="查看這台裝置的紀錄與同步進度"
      icon={Cloud}
      isStaff={isStaff}
      backHref="/settings"
    >
      <AccountSyncPanel />
      {accountDeletionWorkflowUiEnabled() && (
        <section className="mt-8 border-t border-atelier-line pt-4" aria-label="帳號管理">
          <Link href="/settings/account/deletion" className="inline-flex min-h-11 items-center rounded-control px-2 text-sm font-medium text-danger underline underline-offset-4 focus-visible:ring-2 focus-visible:ring-danger">刪除帳號</Link>
        </section>
      )}
    </SettingsPageShell>
  );
}
