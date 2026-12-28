'use client';

import { useId, useState, type ReactNode } from 'react';
import { ChevronRight, Clock3 } from 'lucide-react';
import {
  getMarketWorkspacePhaseLabel,
  type MarketWorkspacePhase,
} from '@/lib/markets/market-workspace';

interface MarketWorkspaceSummaryItem {
  label: string;
  value: ReactNode;
  emphasis?: boolean;
  tone?: 'neutral' | 'danger';
  onClick?: () => void;
  actionLabel?: string;
}

interface MarketWorkspaceSummaryProps {
  phase: MarketWorkspacePhase;
  phaseLabel?: string;
  operatingTime?: string | null;
  description?: string;
  children?: ReactNode;
  items: readonly MarketWorkspaceSummaryItem[];
  compactOnMobile?: boolean;
  disclosure?: string;
}

const PHASE_STYLES: Record<MarketWorkspacePhase, string> = {
  'not-started': 'bg-muted-foreground',
  operating: 'bg-primary',
  ended: 'bg-muted-foreground',
};

function SummaryValue({ item }: { item: MarketWorkspaceSummaryItem }) {
  if (!item.onClick) return item.value;

  return (
    <button
      type="button"
      onClick={item.onClick}
      aria-label={item.actionLabel ?? `${item.label}：${String(item.value)}`}
      className="-my-2 inline-flex min-h-11 max-w-full items-center gap-0.5 text-left underline decoration-primary/30 underline-offset-4 transition-colors hover:text-primary"
    >
      <span className="min-w-0 break-words">{item.value}</span>
      <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
    </button>
  );
}

export function MarketWorkspaceSummary({
  phase,
  phaseLabel,
  operatingTime,
  description,
  children,
  items,
  compactOnMobile = false,
  disclosure,
}: MarketWorkspaceSummaryProps) {
  const detailsId = useId();
  const [expanded, setExpanded] = useState(false);
  const primaryIndex = Math.max(0, items.findIndex(item => item.emphasis));
  const primaryItem = items[primaryIndex];
  const secondaryItems = items.filter((_, index) => index !== primaryIndex);

  return (
    <section className={`rounded-card border border-mist-line bg-atelier-paper shadow-atelier ${compactOnMobile ? 'mb-3 p-3 sm:mb-5 sm:p-5' : 'mb-5 p-4 sm:p-5'}`} aria-label="市集摘要">
      <div className="flex min-h-8 items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2 text-sm font-semibold text-atelier-ink">
          <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${PHASE_STYLES[phase]}`} aria-hidden="true" />
          <span>{phaseLabel ?? getMarketWorkspacePhaseLabel(phase)}</span>
        </div>
        {operatingTime && (
          <div className="flex min-w-0 items-center gap-1.5 text-xs text-atelier-muted">
            <Clock3 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{operatingTime}</span>
          </div>
        )}
      </div>

      {description && <p className="mt-1 text-xs leading-5 text-atelier-muted">{description}</p>}
      {disclosure && (
        <div className="flex flex-wrap items-center justify-between gap-1 lg:hidden">
          <button type="button" aria-expanded={expanded} aria-controls={detailsId} onClick={() => setExpanded(!expanded)}
            className="inline-flex min-h-11 items-center gap-1 rounded-control px-1 text-sm font-medium text-primary focus-visible:ring-2 focus-visible:ring-primary">
            {expanded ? '收合小計' : disclosure}
            <ChevronRight className={expanded ? 'h-4 w-4 rotate-90' : 'h-4 w-4'} aria-hidden="true" />
          </button>
          {!expanded && items.filter(item => item.onClick).map(item => (
            <span className="rounded-control bg-mist-soft px-2 py-2 text-xs font-medium text-primary" key={item.label}>
              {item.label} <SummaryValue item={item} />
            </span>
          ))}
        </div>
      )}
      <div id={detailsId} className={disclosure && !expanded ? 'hidden lg:block' : undefined}>
      {items.length > 0 && <dl className={`${compactOnMobile ? 'mt-3 grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] items-end gap-3 sm:mt-5 sm:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] sm:gap-5' : 'mt-5 gap-5 sm:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] sm:items-end'} grid`}>
        {primaryItem && (
          <div className="min-w-0">
            <dt className="text-xs font-medium text-atelier-muted">{primaryItem.label}</dt>
            <dd
              className={`mt-1 break-words font-semibold leading-tight tabular-nums ${primaryItem.tone === 'danger' ? 'text-status-danger-text' : 'text-atelier-ink'} ${compactOnMobile ? 'text-2xl sm:text-[2rem]' : 'text-[1.75rem] sm:text-[2rem]'}`}
              title={typeof primaryItem.value === 'string' || typeof primaryItem.value === 'number' ? String(primaryItem.value) : undefined}
            >
              <SummaryValue item={primaryItem} />
            </dd>
          </div>
        )}

        {secondaryItems.length > 0 && (
          <div className={`grid gap-x-3 gap-y-2 sm:gap-x-5 sm:gap-y-4 ${secondaryItems.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {secondaryItems.map(item => (
              <div key={item.label} className="min-w-0">
                <dt className="text-[11px] font-medium text-atelier-muted">{item.label}</dt>
                <dd
                  className={`mt-1 break-words font-semibold tabular-nums ${item.tone === 'danger' ? 'text-status-danger-text' : 'text-atelier-ink'} ${compactOnMobile ? 'text-sm sm:text-lg' : 'text-base sm:text-lg'}`}
                  title={typeof item.value === 'string' || typeof item.value === 'number' ? String(item.value) : undefined}
                >
                  <SummaryValue item={item} />
                </dd>
              </div>
            ))}
          </div>
        )}
      </dl>}
      {children && <div className="mt-3 border-t border-primary/10 pt-3">{children}</div>}
      </div>
    </section>
  );
}
