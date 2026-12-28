export default function AnalyticsLoading() {
  return (
    <div className="min-h-screen bg-mist-canvas" aria-busy="true" role="status" aria-label="正在載入分析">
      <div aria-hidden="true" className="border-b border-atelier-line bg-primary px-4 pb-5 pt-[calc(1rem+env(safe-area-inset-top))] sm:px-6">
        <div className="mx-auto max-w-7xl space-y-2">
          <div className="h-4 w-20 rounded bg-white/25" />
          <div className="h-7 w-28 rounded bg-white/25" />
        </div>
      </div>
      <div aria-hidden="true" className="mx-auto max-w-7xl space-y-3 px-4 py-4 motion-safe:animate-pulse sm:px-6">
        <div className="h-11 rounded-control bg-atelier-paper" />
        <div className="flex justify-between gap-2">
          <div className="h-11 w-1/3 rounded-control bg-muted" />
          <div className="h-11 w-1/3 rounded-control bg-muted" />
        </div>
        <div className="grid grid-cols-2 gap-4 rounded-card border border-atelier-line bg-atelier-paper p-4 lg:grid-cols-4">
          {[1, 2, 3, 4].map(index => (
            <div key={index} className="space-y-2">
              <div className="h-4 w-1/2 rounded bg-muted" />
              <div className="h-6 w-3/4 rounded bg-muted" />
            </div>
          ))}
        </div>
        <div className="h-48 rounded-card border border-atelier-line bg-atelier-paper" />
      </div>
    </div>
  );
}
