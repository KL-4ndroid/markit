'use client';

import { memo, type ReactNode } from 'react';

// Mounted inside the actor/owner/role key and RoleGuard's inert container.
// Keep the committed list layout during a routine same-owner check only.
// Dialogs are siblings, so they always receive the current submit permissions.
export const ResumeList = memo(function ResumeList({ children }: {
  paused: boolean; children: ReactNode;
}) {
  return <>{children}</>;
}, (_previous, next) => next.paused);
