export default function ProductsLoading() {
  return (
    <div className="min-h-screen bg-mist-canvas" aria-busy="true" role="status" aria-label="正在載入商品">
      <div aria-hidden="true" className="border-b border-atelier-line bg-primary px-4 pb-5 pt-[calc(1rem+env(safe-area-inset-top))] sm:px-6">
        <div className="mx-auto max-w-5xl space-y-2">
          <div className="h-4 w-20 rounded bg-white/25" />
          <div className="h-7 w-28 rounded bg-white/25" />
        </div>
      </div>
      <div aria-hidden="true" className="mx-auto max-w-5xl space-y-3 px-4 py-4 motion-safe:animate-pulse sm:px-6">
        <div className="h-11 rounded-control bg-muted" />
        <div className="h-11 rounded-control bg-atelier-paper" />
        <div className="flex min-h-11 items-center justify-between">
          <div className="h-5 w-20 rounded bg-muted" />
          <div className="h-5 w-24 rounded bg-muted" />
        </div>
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1">
          {[1, 2, 3, 4, 5, 6].map(index => (
            <div key={index} className="flex items-center gap-3 rounded-card border border-atelier-line bg-atelier-paper p-3">
              <div className="h-16 w-16 shrink-0 rounded-control bg-muted" />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="h-4 w-2/3 rounded bg-muted" />
                <div className="h-5 w-1/3 rounded bg-muted" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
