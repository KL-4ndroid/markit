export function GlobalLoadingSkeleton({ message }: { message?: string }) {
  return (
    <div className="min-h-dvh bg-background" aria-busy="true">
      <p role="status" className="sr-only">{message ?? '正在開啟工作區…'}</p>
      <div aria-hidden="true" className="animate-pulse">
        <div className="bg-primary px-4 pb-6 pt-5 sm:px-6">
          <div className="h-4 w-28 max-w-full rounded bg-white/20" />
          <div className="mt-3 h-6 w-52 max-w-full rounded bg-white/25" />
          <div className="mt-2 h-4 w-32 max-w-full rounded bg-white/20" />
        </div>
        <div className="space-y-5 px-4 py-5 sm:px-6">
          <div className="h-4 w-10 rounded bg-muted" />
          <div className="h-7 w-40 max-w-full rounded bg-muted" />
          <div className="min-h-20 rounded-card border border-atelier-line bg-atelier-paper px-4 py-4">
            <div className="h-4 w-48 max-w-full rounded bg-muted" />
            <div className="mt-3 h-4 w-32 max-w-full rounded bg-muted/60" />
          </div>
          <div className="min-h-20 rounded-card bg-atelier-paper/90 px-3 py-3">
            <div className="flex items-center gap-3">
              <div className="h-12 w-14 shrink-0 rounded-control bg-muted/45" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-4 w-36 max-w-full rounded bg-muted" />
                <div className="h-3 w-24 max-w-full rounded bg-muted/60" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
