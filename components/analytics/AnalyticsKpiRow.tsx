import { BadgeDollarSign, Receipt, Store, Target } from 'lucide-react';

import { formatCurrency } from '@/lib/presentation/formatters';

interface AnalyticsKpiRowProps {
  marketCount: number;
  totalRevenue: number;
  totalDeals: number;
  confidenceLabel: string;
}

const items = [
  { key: 'revenue', label: '範圍營收', Icon: BadgeDollarSign },
  { key: 'deals', label: '成交數', Icon: Receipt },
  { key: 'markets', label: '有效市集', Icon: Store },
  { key: 'confidence', label: '可信度', Icon: Target },
] as const;

export function AnalyticsKpiRow({
  marketCount,
  totalRevenue,
  totalDeals,
  confidenceLabel,
}: AnalyticsKpiRowProps) {
  const values: Record<(typeof items)[number]['key'], string> = {
    markets: `${marketCount} 場`,
    revenue: formatCurrency(totalRevenue),
    deals: `${Math.round(totalDeals).toLocaleString('zh-TW')} 筆`,
    confidence: confidenceLabel,
  };

  return (
    <section className="grid min-w-0 grid-cols-2 gap-x-3 gap-y-4 rounded-card border border-atelier-line bg-atelier-paper p-4 lg:grid-cols-4" aria-label="分析關鍵指標">
      {items.map(({ key, label, Icon }) => (
        <div key={key} className="min-w-0 lg:px-2">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="text-xs font-medium">{label}</p>
          </div>
          <p className={`mt-1 font-semibold tabular-nums [overflow-wrap:anywhere] ${key === 'revenue' ? 'text-xl text-primary' : 'text-base text-foreground'}`} title={values[key]}>
            {values[key]}
          </p>
        </div>
      ))}
    </section>
  );
}
