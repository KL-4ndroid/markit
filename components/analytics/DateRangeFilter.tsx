'use client';

import { BarChart3 } from 'lucide-react';
import type { AnalyticsRange } from '@/lib/analytics/subscription-view';
import type { Market } from '@/types/db';

export type { AnalyticsRange };

interface DateRangeFilterProps {
  value: AnalyticsRange;
  onChange: (value: AnalyticsRange) => void;
  markets?: Market[];
  selectedMarketId?: string;
  onMarketChange?: (marketId: string) => void;
}

const options: Array<{ value: AnalyticsRange; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'recent3', label: '最近 3 場' },
  { value: 'recent10', label: '最近 10 場' },
  { value: 'single', label: '單一市集' },
];

export function DateRangeFilter({
  value,
  onChange,
  markets = [],
  selectedMarketId,
  onMarketChange,
}: DateRangeFilterProps) {
  return (
    <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 sm:flex-1">
      <label className="relative min-w-0 max-w-full sm:hidden">
        <BarChart3 aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-primary" />
        <span className="sr-only">分析範圍</span>
        <select
          value={value}
          onChange={event => {
            const range = options.find(option => option.value === event.target.value);
            if (range) onChange(range.value);
          }}
          className="min-h-11 max-w-full rounded-control border border-atelier-line bg-atelier-paper pl-9 pr-2 text-base text-foreground focus-visible:ring-2 focus-visible:ring-primary"
        >
          {options.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
      </label>
      <div role="group" aria-label="分析範圍" className="hidden gap-1 sm:flex sm:flex-wrap">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={`min-h-[44px] rounded-lg px-3 text-sm font-medium transition-colors lg:flex-1 ${
              value === option.value
                ? 'bg-primary text-white'
                : 'bg-atelier-paper text-muted-foreground hover:bg-primary/5'
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {value === 'single' && (
        <div className="min-w-0 basis-full sm:max-w-xs sm:flex-1 sm:basis-48">
          <label className="sr-only" htmlFor="analytics-market-filter">選擇市集</label>
          <select
            id="analytics-market-filter"
            value={selectedMarketId ?? ''}
            onChange={(event) => onMarketChange?.(event.target.value)}
            className="min-h-11 w-full min-w-0 rounded-control border border-atelier-line bg-atelier-paper px-3 text-base md:text-sm text-foreground focus-visible:ring-2 focus-visible:ring-primary"
          >
            <option value="">請選擇市集</option>
            {markets.map((market) => (
              <option key={market.id} value={market.id}>
                {market.startDate} - {market.name}
              </option>
            ))}
          </select>
        </div>
      )}
    </div>
  );
}
