import { MapPin } from 'lucide-react';

interface MarketReferenceNotePanelProps {
  note?: string | null;
}

export function MarketReferenceNotePanel({ note }: MarketReferenceNotePanelProps) {
  const normalizedNote = note?.trim() ?? '';

  return (
    <section className="rounded-xl border border-primary/10 bg-white p-4 shadow-sm shadow-primary/10">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted/45 text-muted-foreground">
          <MapPin className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-medium text-foreground">主辦／場地備註</h2>
            <span className="rounded-full bg-muted/45 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
              整場適用
            </span>
          </div>
        </div>
      </div>

      <div className="mt-3 rounded-lg bg-background px-3 py-3">
        {normalizedNote ? (
          <p className="whitespace-pre-wrap text-sm leading-6 text-foreground">{normalizedNote}</p>
        ) : (
          <details><summary className="min-h-11 cursor-pointer text-sm text-muted-foreground">尚未填寫（點開說明）</summary>
          <p className="mt-1 text-sm text-muted-foreground">主辦／場地備註可在管理頁補上。</p></details>
        )}
      </div>
    </section>
  );
}
