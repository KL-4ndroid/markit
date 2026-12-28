import type { DealClosedPayload } from '@/types/db';

type Line = Pick<DealClosedPayload['items'][number], 'quantity' | 'price'>;

/** Live sales use whole NT dollars. Historical import and backfill have separate contracts. */
export function assertLiveAmount(quick: boolean, items: readonly Line[], total: number | null): asserts total is number {
  if (total == null || !Number.isSafeInteger(total) || total < 0 ||
      (quick ? total === 0 || items.length !== 0 : items.length === 0)) {
    throw new Error('sale-invalid-amount');
  }
  if (quick) return;
  let sum = 0;
  for (const { price, quantity } of items) {
    const subtotal = price * quantity;
    sum += subtotal;
    if (!Number.isSafeInteger(price) || price < 0 || !Number.isSafeInteger(quantity) || quantity <= 0 ||
        !Number.isSafeInteger(subtotal) || !Number.isSafeInteger(sum)) throw new Error('sale-invalid-amount');
  }
  if (sum !== total) throw new Error('sale-invalid-amount');
}
