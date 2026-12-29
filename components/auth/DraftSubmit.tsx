'use client';

import { Button } from '@/components/ui/Button';
import { useRoleContext } from '@/lib/role-context';

// Headless UI dialogs render in a portal outside RoleGuard's inert container.
// Local editing may continue. The form handler must check the same permission
// for keyboard/programmatic submissions and secondary confirmations.
export function DraftSubmit({ form, busy, enabled, label }: {
  form: string; busy: boolean; enabled: boolean; label: string;
}) {
  const { roleRefreshState, refreshRole } = useRoleContext();
  if (roleRefreshState.needsRetry && !busy) {
    return <Button type="button" data-role-retry="" onClick={refreshRole}>重新確認權限</Button>;
  }
  return (
    <Button type="submit" form={form} isLoading={busy} disabled={!enabled}>
      {label}
    </Button>
  );
}
