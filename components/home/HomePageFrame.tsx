import type { ReactNode } from 'react';

/** Shared geometry for the real home, route fallback and data fallback. */
export function HomePageFrame({ header, children }: { header: ReactNode; children: ReactNode }) {
  return (
    <div className="min-h-screen bg-atelier-canvas/80 text-atelier-ink">
      <header className="japanese-warm-header overflow-hidden rounded-b-[1.5rem] px-4 pb-4 pt-[calc(1rem+env(safe-area-inset-top))] text-white shadow-atelier sm:px-6">
        <div className="mx-auto max-w-3xl">{header}</div>
      </header>
      <div className="mx-auto max-w-3xl px-4 pb-8 pt-5 sm:px-6">{children}</div>
    </div>
  );
}
