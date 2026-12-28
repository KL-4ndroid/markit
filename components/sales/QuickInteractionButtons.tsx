'use client';

import { toast } from 'sonner';
import { sharedDraftStore, type LiveScope, type TransactionDraft } from '@/lib/sales/transaction-drafts';
import { QuickAmountCheckout } from './QuickAmountCheckout';

export interface SaleFormProps {
  scope: LiveScope;
  draft: TransactionDraft;
  isProcessing: boolean;
  onComplete: () => void;
  presentation: 'card' | 'sheet';
}

export function QuickInteractionButtons({ scope, draft, isProcessing, onComplete, presentation }: SaleFormProps) {
  return (
    <QuickAmountCheckout
      displayAmount={String(draft.amount ?? 0)}
      setDisplayAmount={next => {
        const previous = String(sharedDraftStore.get(scope, 'quick').amount ?? 0);
        const amount = Number(typeof next === 'function' ? next(previous) : next);
        if (!Number.isSafeInteger(amount)) {
          toast.error('超過可記錄的金額，請調整後再試。');
          return;
        }
        sharedDraftStore.update(scope, 'quick', { amount: amount || null, error: null });
      }}
      paymentMethod={draft.paymentMethod}
      onPaymentMethodChange={paymentMethod => sharedDraftStore.update(scope, 'quick', { paymentMethod })}
      onComplete={onComplete}
      isProcessing={isProcessing}
      presentation={presentation}
    />
  );
}
