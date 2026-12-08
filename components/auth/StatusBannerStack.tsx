import type { ReactNode } from 'react';

/** One bounded, keyboard-scrollable presentation surface for simultaneous notices. */
export function StatusBannerStack({ children }: { children: ReactNode }) {
  return (
    <div
      data-status-banner-stack
      role="region"
      aria-label="連線與權限狀態"
      tabIndex={0}
      className="sticky top-0 z-40 max-h-[50dvh] overflow-y-auto overscroll-contain bg-background pt-[env(safe-area-inset-top)] empty:hidden"
    >
      {children}
    </div>
  );
}
