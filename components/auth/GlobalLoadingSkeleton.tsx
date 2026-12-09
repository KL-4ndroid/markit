import { APP_BRAND } from '@/lib/app-brand';

export function GlobalLoadingSkeleton({ message }: { message?: string }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-background p-5 text-center">
      <div className="min-w-0 space-y-2">
        <p className="text-lg font-semibold text-foreground">{APP_BRAND.name}</p>
        <p role="status" className="break-words text-sm leading-relaxed text-muted-foreground">
          {message ?? '正在開啟工作區…'}
        </p>
      </div>
    </div>
  );
}
