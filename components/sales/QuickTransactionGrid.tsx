'use client';

import {
  Loader2,
  Minus,
  Package,
  Plus,
  ShoppingCart,
  Trash2,
} from 'lucide-react';
import Link from 'next/link';
import { buildProductManagementHref } from '@/lib/navigation/market-product-return';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';

import { useProducts } from '@/lib/db/hooks';
import { formatSalesPaymentMethod, type SalesPaymentMethod } from '@/lib/sales/payment-methods';
import {
  recordDealWithOptionalSalesPhotoEvidence,
  type SalesPhotoEvidenceRuntimeResultHandler,
  type SalesPhotoEvidenceTransactionContext,
} from '@/lib/sales/photo-evidence-runtime-enqueue';
import type { Product } from '@/types/db';
import { PaymentMethodSelector } from './PaymentMethodSelector';

interface QuickTransactionGridProps {
  marketId: string;
  marketReturnTo?: string | null;
  isExpanded?: boolean;
  onToggle?: () => void;
  embedded?: boolean;
  paymentMethod?: SalesPaymentMethod;
  onPaymentMethodChange?: (value: SalesPaymentMethod) => void;
  salesPhotoEvidenceContext?: SalesPhotoEvidenceTransactionContext;
  onSalesPhotoEvidenceResult?: SalesPhotoEvidenceRuntimeResultHandler;
  onTransactionCompleted?: () => void;
  onProcessingChange?: (isProcessing: boolean) => void;
  presentation?: 'card' | 'sheet';
}

interface CartItem {
  product: Product;
  quantity: number;
}

export function QuickTransactionGrid({
  marketId,
  marketReturnTo,
  isExpanded = true,
  onToggle,
  embedded = false,
  paymentMethod,
  onPaymentMethodChange,
  salesPhotoEvidenceContext,
  onSalesPhotoEvidenceResult,
  onTransactionCompleted,
  onProcessingChange,
  presentation = 'card',
}: QuickTransactionGridProps) {
  const products = useProducts({ isActive: true });
  const [cart, setCart] = useState<Map<string, CartItem>>(new Map());
  const [isProcessing, setIsProcessing] = useState(false);
  const [localPaymentMethod, setLocalPaymentMethod] = useState<SalesPaymentMethod>('cash');
  const selectedPaymentMethod = paymentMethod ?? localPaymentMethod;

  const totalAmount = useMemo(() => {
    let total = 0;
    cart.forEach(item => {
      total += item.product.price * item.quantity;
    });
    return total;
  }, [cart]);

  const changePaymentMethod = (next: SalesPaymentMethod) => {
    if (onPaymentMethodChange) onPaymentMethodChange(next);
    else setLocalPaymentMethod(next);
  };

  const addToCart = (product: Product) => {
    if (!product.id) return;
    setCart(previous => {
      const next = new Map(previous);
      const existing = next.get(product.id!);
      next.set(product.id!, {
        product,
        quantity: (existing?.quantity ?? 0) + 1,
      });
      return next;
    });
  };

  const changeQuantity = (productId: string, delta: number) => {
    setCart(previous => {
      const next = new Map(previous);
      const existing = next.get(productId);
      if (!existing) return previous;

      const quantity = existing.quantity + delta;
      if (quantity <= 0) next.delete(productId);
      else next.set(productId, { ...existing, quantity });
      return next;
    });
  };

  const handleCheckout = async () => {
    if (cart.size === 0 || isProcessing) return;
    setIsProcessing(true);
    onProcessingChange?.(true);

    let result;
    try {
      const submittedAt = new Date().toISOString();
      result = await recordDealWithOptionalSalesPhotoEvidence({
        marketId,
        items: Array.from(cart.values()).map(item => ({
          productId: item.product.id!,
          quantity: item.quantity,
          price: item.product.price,
        })),
        totalAmount,
        paymentMethod: selectedPaymentMethod,
      }, undefined, {
        evidenceContext: salesPhotoEvidenceContext
          ? {
              ...salesPhotoEvidenceContext,
              marketId,
              saleCompletedAt: submittedAt,
              now: submittedAt,
            }
          : undefined,
      });
    } catch (error) {
      console.error('記錄商品交易失敗：', error);
      toast.error('尚未完成記錄，請確認後重試；本次輸入已保留。');
      setIsProcessing(false);
      onProcessingChange?.(false);
      return;
    }

    setCart(new Map());
    if (!onPaymentMethodChange) setLocalPaymentMethod('cash');
    window.dispatchEvent(new CustomEvent('deal-closed', {
      detail: { marketId, amount: totalAmount, paymentMethod: selectedPaymentMethod, dealEventId: result.dealEventId },
    }));
    onTransactionCompleted?.();

    try {
      if (onSalesPhotoEvidenceResult) await onSalesPhotoEvidenceResult(result);
      else toast.success('成交完成', { description: `NT$${totalAmount.toLocaleString()}` });
    } catch (error) {
      console.error('開啟成交照片流程失敗：', error);
      toast.warning('交易已完成，請從待補照片補上紀錄');
    } finally {
      setIsProcessing(false);
      onProcessingChange?.(false);
    }
  };

  const content = (
    <div>
      <div className="mb-3 flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-atelier-ink">選擇商品</p>
          <p className="mt-0.5 text-xs text-atelier-muted">再次點選可增加數量</p>
        </div>
        <Link href={buildProductManagementHref({ fromMarket: marketId, marketReturnTo })} aria-disabled={isProcessing} onClick={event => { if (isProcessing) event.preventDefault(); }} className="inline-flex min-h-11 items-center rounded-control px-2 text-sm font-medium text-primary hover:bg-atelier-canvas">
          管理商品
        </Link>
      </div>

      {cart.size > 0 && <p className="mb-3 text-xs text-muted-foreground">離開管理商品後，本次商品需重新選取。</p>}
      {products && products.length > 0 ? (
        <div className="mb-5 grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">
          {products.map((product) => {
            const quantity = product.id ? cart.get(product.id)?.quantity ?? 0 : 0;
            return (
              <button
                key={product.id}
                type="button"
                onClick={() => addToCart(product)}
                disabled={isProcessing}
                className={`relative min-h-28 min-w-0 rounded-control border p-3 text-left shadow-atelier-key transition-[transform,box-shadow,background-color] duration-150 active:translate-y-0.5 active:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 disabled:opacity-50 ${
                  quantity > 0
                    ? 'border-primary bg-primary/10 ring-1 ring-inset ring-primary'
                    : 'border-atelier-line bg-atelier-paper hover:bg-muted/50'
                }`}
              >
                {quantity > 0 && (
                  <span className="absolute right-2 top-2 min-w-6 rounded-full bg-primary px-1.5 py-0.5 text-center text-xs font-medium text-white">
                    {quantity}
                  </span>
                )}
                <Package className="mb-3 h-5 w-5 text-primary" aria-hidden="true" />
                <span className="block break-words [overflow-wrap:anywhere] text-sm font-semibold text-atelier-ink">{product.name}</span>
                <span className="mt-1 block break-words [overflow-wrap:anywhere] text-sm tabular-nums text-atelier-muted">
                  NT${product.price.toLocaleString()}
                </span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="mb-5 rounded-card border border-dashed border-atelier-line px-4 py-8 text-center">
          <Package className="mx-auto mb-2 h-6 w-6 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">尚未建立可銷售商品</p>
          <Link href={buildProductManagementHref({ fromMarket: marketId, marketReturnTo })} aria-disabled={isProcessing} onClick={event => { if (isProcessing) event.preventDefault(); }} className="mt-2 inline-block text-sm font-medium text-primary hover:underline">
            前往新增商品
          </Link>
        </div>
      )}

      {cart.size > 0 && (
        <div className={`${presentation === 'sheet' ? '-mx-4 px-4' : '-mx-4 px-4 sm:-mx-5 sm:px-5'} mb-5 bg-atelier-blue-soft/45 py-4`}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-medium text-foreground">本次商品</h3>
            <button
              type="button"
              onClick={() => setCart(new Map())}
              disabled={isProcessing}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-sm text-muted-foreground hover:bg-muted/50 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              清空
            </button>
          </div>

          <div className="space-y-2">
            {Array.from(cart.values()).map(item => (
              <div key={item.product.id} className="flex min-h-16 min-w-0 flex-wrap items-center justify-between gap-3 rounded-control bg-atelier-paper px-3 py-2 shadow-sm">
                <div className="min-w-0 flex-1 basis-24">
                  <p className="break-words [overflow-wrap:anywhere] text-sm font-medium text-foreground">{item.product.name}</p>
                  <p className="break-words [overflow-wrap:anywhere] text-xs tabular-nums text-muted-foreground">
                    NT${(item.product.price * item.quantity).toLocaleString()}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1" aria-label={`${item.product.name} 數量`}>
                  <button
                    type="button"
                    onClick={() => changeQuantity(item.product.id!, -1)}
                    disabled={isProcessing}
                    className="flex h-11 w-11 items-center justify-center rounded-control bg-atelier-canvas text-atelier-ink transition-colors hover:bg-muted/50 disabled:opacity-50"
                    aria-label={`減少 ${item.product.name} 數量`}
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center text-sm font-medium tabular-nums text-foreground">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => changeQuantity(item.product.id!, 1)}
                    disabled={isProcessing}
                    className="flex h-11 w-11 items-center justify-center rounded-control bg-atelier-canvas text-atelier-ink hover:bg-muted/50 disabled:opacity-50"
                    aria-label={`增加 ${item.product.name} 數量`}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={`${presentation === 'sheet' ? 'mb-3' : 'mb-5'} relative flex min-w-0 flex-wrap items-center justify-between gap-2 overflow-hidden rounded-card bg-deep px-4 py-4 text-white shadow-atelier`}>
        <span className="absolute inset-y-0 left-0 w-1.5 bg-atelier-clay" aria-hidden="true" />
        <span className="text-sm font-medium text-white">交易總額</span>
        <span className="min-w-0 break-words [overflow-wrap:anywhere] text-2xl font-semibold tabular-nums">NT${totalAmount.toLocaleString()}</span>
      </div>

      <PaymentMethodSelector
        value={selectedPaymentMethod}
        onChange={changePaymentMethod}
        disabled={isProcessing}
      />

      <button
        type="button"
        onClick={() => void handleCheckout()}
        disabled={isProcessing || cart.size === 0}
        className={`${presentation === 'sheet' ? 'sales-checkout-action sticky bottom-0 z-10 mt-5 shadow-[0_-10px_24px_rgb(255_255_255_/_0.92)]' : 'mt-4'} inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-control bg-primary px-4 text-base font-semibold text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-atelier-line disabled:text-atelier-muted disabled:opacity-100`}
      >
        {isProcessing ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" /> : <ShoppingCart className="h-5 w-5 shrink-0" />}
        <span className="min-w-0 break-words [overflow-wrap:anywhere]">{isProcessing ? '正在記錄交易' : `完成交易 NT${totalAmount.toLocaleString()} · ${formatSalesPaymentMethod(selectedPaymentMethod)}`}</span>
      </button>
    </div>
  );

  if (embedded) return content;

  return (
    <section className="mb-6 overflow-hidden rounded-card bg-atelier-paper shadow-atelier">
      <div className="flex items-center justify-between gap-3 bg-atelier-apricot-soft/65 px-5 py-4">
        <h2 className="flex items-center gap-2 text-base font-medium text-foreground">
          <ShoppingCart className="h-5 w-5 text-primary" />
          商品銷售
        </h2>
        {onToggle && (
          <button
            type="button"
            role="switch"
            aria-checked={isExpanded}
            onClick={onToggle}
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${isExpanded ? 'bg-primary' : 'bg-gray-300'}`}
            aria-label="切換商品銷售區塊"
          >
            <span className={`h-4 w-4 rounded-full bg-white transition-transform ${isExpanded ? 'translate-x-6' : 'translate-x-1'}`} />
          </button>
        )}
      </div>
      {isExpanded && <div className="p-5">{content}</div>}
    </section>
  );
}
