export default function SettingsLoading() {
  return (
    <div className="min-h-screen bg-mist-canvas" aria-busy="true" role="status" aria-label="正在載入更多">
      <div aria-hidden="true" className="border-b border-atelier-line bg-primary px-4 pb-5 pt-[calc(1rem+env(safe-area-inset-top))] sm:px-6">
        <div className="mx-auto max-w-5xl space-y-2">
          <div className="h-4 w-20 rounded bg-white/25" />
          <div className="h-7 w-28 rounded bg-white/25" />
        </div>
      </div>
      <div aria-hidden="true" className="mx-auto max-w-5xl space-y-3 px-4 py-4 motion-safe:animate-pulse sm:px-6">
        <div className="grid items-start gap-5 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-8">
          <div className="h-32 rounded-card border border-atelier-line bg-atelier-paper" />
          <div className="space-y-5">
            {[3, 1, 1, 1].map((total, section) => (
              <div key={section}>
                <div className="mb-2 h-5 w-20 rounded bg-muted" />
                <div className="divide-y divide-atelier-line rounded-card border border-atelier-line bg-atelier-paper">
                  {Array.from({ length: total }, (_, index) => (
                    <div key={index} className="flex min-h-16 items-center gap-3 px-4 py-3">
                      <div className="h-10 w-10 shrink-0 rounded-control bg-muted" />
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="h-4 w-1/3 rounded bg-muted" />
                        <div className="h-3 w-2/3 rounded bg-muted" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
