import { StaffBadge } from '@/components/staff/StaffBadge';
import { HomeAppearanceAccent } from './HomeAppearanceAccent';
import { HomePageFrame } from './HomePageFrame';

interface HomeLoadingStateProps {
  message?: string;
  isStaff?: boolean;
  onRetry?: () => void;
}

/** Skeleton only: the InitialSyncDialog owns loading copy/progress; the page behind it must not repeat a loading screen. Message stays for screen readers, and as visible copy only with a retry action. */
export function HomeLoadingState({
  message = '正在載入市集資料…',
  isStaff = false,
  onRetry,
}: HomeLoadingStateProps) {
  return (
    <HomePageFrame header={(
      <div aria-hidden="true" className="animate-pulse">
        <div className="home-appearance-brand min-w-0">
          <p className="min-w-0 text-xs font-semibold leading-4">
            <span className="block h-4 w-28 max-w-full rounded bg-white/20" />
          </p>
          <HomeAppearanceAccent />
        </div>
        <div className="mt-2 min-w-0">
          <div className="h-[24.75px] w-52 max-w-full rounded bg-white/25" />
          <div className="mt-1 h-4 w-32 max-w-full rounded bg-white/20" />
          {isStaff && <div className="mt-2"><StaffBadge tone="default" placeholder /></div>}
        </div>
      </div>
    )}>
      <section className="min-w-0" aria-label="市集資料載入">
        <div aria-hidden="true" className="mb-3 animate-pulse">
          <div className="h-4 w-10 rounded bg-muted" />
          <div className="mt-1 h-7 w-40 max-w-full rounded bg-muted" />
        </div>
        {onRetry ? (
          <div className="min-h-20 rounded-card border border-atelier-line bg-atelier-paper px-4 py-4">
            <p role="status" className="break-words text-sm leading-6 text-muted-foreground">{message}</p>
            <button type="button" onClick={onRetry} className="mt-3 min-h-11 rounded-control bg-primary px-5 py-2 text-sm text-white focus-visible:ring-2 focus-visible:ring-primary">
              重新載入
            </button>
          </div>
        ) : (
          <>
            <p role="status" className="sr-only">{message}</p>
            <div aria-hidden="true" className="min-h-20 animate-pulse rounded-card border border-atelier-line bg-atelier-paper px-4 py-4">
              <div className="h-4 w-48 max-w-full rounded bg-muted" />
              <div className="mt-3 h-4 w-32 max-w-full rounded bg-muted/60" />
            </div>
          </>
        )}
      </section>
      <div aria-hidden="true" className="-mx-4 animate-pulse mt-7 border-t border-atelier-line px-4 py-5 sm:-mx-6 sm:px-6">
        <div className="h-4 w-12 rounded bg-muted" />
        <div className="mt-1 h-7 w-24 rounded bg-muted" />
        <div className="mt-3 min-h-20 rounded-card bg-atelier-paper/90 px-3 py-3">
          <div className="flex items-center gap-3">
            <div className="h-12 w-14 shrink-0 rounded-control bg-muted/45" />
            <div className="min-w-0 flex-1 space-y-2">
              <div className="h-4 w-36 max-w-full rounded bg-muted" />
              <div className="h-3 w-24 max-w-full rounded bg-muted/60" />
            </div>
          </div>
        </div>
      </div>
    </HomePageFrame>
  );
}
