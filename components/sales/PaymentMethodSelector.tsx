'use client';

import { Banknote, Check, CreditCard, MoreHorizontal, Smartphone } from 'lucide-react';

import {
  SALES_PAYMENT_METHODS,
  SALES_PAYMENT_METHOD_LABELS,
  type SalesPaymentMethod,
} from '@/lib/sales/payment-methods';

interface PaymentMethodSelectorProps {
  value: SalesPaymentMethod;
  onChange: (value: SalesPaymentMethod) => void;
  disabled?: boolean;
}

const ICONS = {
  cash: Banknote,
  mobile: Smartphone,
  card: CreditCard,
  other: MoreHorizontal,
} satisfies Record<SalesPaymentMethod, typeof Banknote>;

export function PaymentMethodSelector({
  value,
  onChange,
  disabled = false,
}: PaymentMethodSelectorProps) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 text-sm font-medium text-atelier-ink">支付方式</legend>
      <div className="grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label="支付方式">
      {SALES_PAYMENT_METHODS.map(method => {
        const Icon = ICONS[method];
        const selected = value === method;
        return (
          <button
            key={method}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(method)}
            disabled={disabled}
            className={`flex min-h-12 min-w-0 items-center justify-center gap-1.5 rounded-control border px-2 py-2 text-xs font-medium transition-[transform,box-shadow,background-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 ${
              selected
                ? 'border-primary bg-primary/10 font-semibold text-foreground ring-1 ring-inset ring-primary'
                : 'border-atelier-line bg-atelier-paper text-atelier-muted hover:bg-muted/50 hover:text-atelier-ink active:translate-y-0.5'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words [overflow-wrap:anywhere]">{SALES_PAYMENT_METHOD_LABELS[method]}</span>
            <span className="h-3.5 w-3.5 shrink-0" aria-hidden="true">{selected && <Check className="h-3.5 w-3.5" />}</span>
          </button>
        );
      })}
      </div>
    </fieldset>
  );
}
