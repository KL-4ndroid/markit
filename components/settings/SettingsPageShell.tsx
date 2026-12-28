import Link from 'next/link';
import { ArrowLeft, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { getGradientClass } from '@/lib/theme-config';

interface SettingsPageShellProps {
  title: string;
  description: string;
  icon: LucideIcon;
  isStaff: boolean;
  children: ReactNode;
  backHref?: string;
  onBack?: () => void;
  backLabel?: string;
  maxWidthClass?: string;
}

export function SettingsPageShell({
  title,
  description,
  icon: Icon,
  isStaff,
  children,
  backHref,
  onBack,
  backLabel = '返回更多',
  maxWidthClass = 'max-w-3xl',
}: SettingsPageShellProps) {
  return (
    <div className="min-h-screen bg-mist-canvas text-mist-ink">
      <header className={`${getGradientClass(isStaff)} border-b border-white/15 px-4 pb-4 pt-[calc(1rem+env(safe-area-inset-top))] text-white sm:px-6 sm:pb-6`}>
        <div className={`mx-auto flex ${maxWidthClass} items-start gap-3`}>
          {onBack ? (
            <button
              type="button"
              onClick={onBack}
              aria-label={backLabel}
              title={backLabel}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-white/15 transition-colors hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </button>
          ) : backHref ? (
            <Link
              href={backHref}
              aria-label={backLabel}
              title={backLabel}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-white/15 transition-colors hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
            >
              <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            </Link>
          ) : null}
          <div className="min-w-0 pt-0.5">
            <div className="flex items-center gap-2">
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <h1 className="min-w-0 text-2xl font-semibold [overflow-wrap:anywhere]">{title}</h1>
            </div>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-white">{description}</p>
          </div>
        </div>
      </header>

      <div className={`mx-auto ${maxWidthClass} px-4 pb-10 pt-4 sm:px-6 sm:pt-6`}>
        {children}
      </div>
    </div>
  );
}
