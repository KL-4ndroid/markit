import { Button } from '@/components/ui/Button';
import { formatCurrency } from '@/lib/utils';

interface MarketSaleReceiptProps {
  amount: number;
  paymentLabel: string;
  totalRevenue: number;
  onReview: () => void;
  syncLabel?: string;
}

export function MarketSaleReceipt({ amount, paymentLabel, totalRevenue, onReview, syncLabel = '本機已記 · 待同步' }: MarketSaleReceiptProps) {
  return (
    <section aria-label="成交回饋" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-card border border-mist-line bg-mist-soft p-4">
      <div role="status" aria-atomic="true">
        <p className="font-semibold text-mist-ink">已記錄 {formatCurrency(amount)} · {paymentLabel}</p>
        <p className="mt-1 text-xs font-medium text-mist-primary">{syncLabel}</p>
        <p className="mt-1 text-sm text-muted-foreground">本場累計收入 {formatCurrency(totalRevenue)}</p>
      </div>
      <Button variant="secondary" onClick={onReview}>查看回顧</Button>
    </section>
  );
}
