'use client';

import { Loader2, Minus, Package, Plus, ShoppingCart, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { buildProductManagementHref } from '@/lib/navigation/market-product-return';
import { useProductsQuery } from '@/lib/db/hooks';
import { formatSalesPaymentMethod } from '@/lib/sales/payment-methods';
import { sharedDraftStore } from '@/lib/sales/transaction-drafts';
import { saleProductAvailable } from '@/lib/sales/live-sale-guard';
import { ProductCoverPhotoImage } from '@/components/products/ProductCoverPhotoImage';
import { PaymentMethodSelector } from './PaymentMethodSelector';
import type { SaleFormProps } from './QuickInteractionButtons';

export function QuickTransactionGrid({
  scope, draft, isProcessing, onComplete, presentation, marketReturnTo,
}: SaleFormProps & { marketReturnTo?: string | null }) {
  const [search, setSearch] = useState('');
  const [limit, setLimit] = useState(12);
  const { products, isLoading, error } = useProductsQuery({ isActive: true, ownerId: scope.brandId });
  const catalogue = products.filter(product => product.id && saleProductAvailable(product, scope.brandId));
  const byId = new Map(catalogue.map(product => [product.id!, product]));
  const visible = catalogue.filter(product => product.name.toLowerCase().includes(search.trim().toLowerCase()));
  const cart = draft.items.map(line => {
    const product = byId.get(line.productId);
    const changed = product && product.price !== line.unitPrice;
    const shortage = product && !product.unlimitedStock && (product.stock ?? 0) < line.quantity;
    return { ...line, product, changed, shortage };
  });
  const blocked = Boolean(error || isLoading || cart.some(line => !line.product || line.changed || line.shortage));
  const totalAmount = cart.reduce((sum, item) => sum + (item.unitPrice ?? 0) * item.quantity, 0);
  const selectedPaymentMethod = draft.paymentMethod;
  const changeQuantity = (productId: string, delta: number) => {
    const lines = sharedDraftStore.get(scope, 'products').items;
    const existing = lines.find(line => line.productId === productId);
    const quantity = (existing?.quantity ?? 0) + delta;
    const product = byId.get(productId);
    if (delta > 0 && (!product || (!product.unlimitedStock && quantity > (product.stock ?? 0)))) return;
    const items = existing
      ? lines.map(line => line === existing ? { ...line, quantity } : line).filter(line => line.quantity > 0)
      : [...lines, { productId, name: product?.name, unitPrice: product?.price, quantity }];
    sharedDraftStore.update(scope, 'products', { items, error: null });
  };
  const updatePrice = (id: string, price: number) => sharedDraftStore.update(scope, 'products', {
    items: draft.items.map(line => line.productId === id ? { ...line, unitPrice: price } : line), error: null,
  });
  const href = buildProductManagementHref({ fromMarket: scope.marketId, marketReturnTo });
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <input aria-label="搜尋商品" placeholder="搜尋商品" type="search" value={search} disabled={isProcessing}
          onChange={event => { setSearch(event.target.value); setLimit(12); }}
          className="min-h-11 min-w-0 flex-1 rounded-control border border-mist-line bg-atelier-paper px-3 text-base text-mist-ink"/>
        <Link href={href} aria-disabled={isProcessing} onClick={event => { if (isProcessing) event.preventDefault(); }}
          className="inline-flex min-h-11 shrink-0 items-center rounded-control px-2 text-sm font-medium text-mist-primary">
          管理商品
        </Link>
      </div>
      {cart.length > 0 && <p className="mb-3 text-xs text-muted-foreground">本單已暫存。查價返回後，請核對品項與價格。</p>}
      {isLoading || error || visible.length === 0 ? (
        <p className="mb-4 rounded-control bg-mist-soft p-4 text-sm text-mist-ink" role="status">
          {error || (isLoading ? '正在讀取商品…' : catalogue.length ? '找不到符合的商品，請換個關鍵字。' : '還沒有商品，可先用快速記帳，或到管理商品新增。')}
        </p>
      ) : (
        <div className="mb-4 grid min-w-0 grid-cols-2 gap-2 sm:grid-cols-3">
          {visible.slice(0, limit).map(product => {
            const quantity = draft.items.find(item => item.productId === product.id)?.quantity ?? 0;
            const soldOut = !product.unlimitedStock && (product.stock ?? 0) <= quantity;
            return (
              <div key={product.id} className={`relative min-w-0 overflow-hidden rounded-card border bg-atelier-paper ${quantity ? 'border-mist-primary ring-1 ring-mist-primary' : 'border-mist-line'}`}>
                <div className="h-16 overflow-hidden">
                <ProductCoverPhotoImage productId={product.id} productName={product.name}
                  className="h-16 w-full object-cover"
                  fallback={<div className="flex h-16 items-center justify-center bg-mist-soft"><Package className="h-6 w-6 text-mist-primary" aria-hidden="true" /></div>} />
                </div>
                <button type="button" onClick={() => changeQuantity(product.id!, 1)} disabled={isProcessing || soldOut}
                  className="block min-h-14 w-full p-2 text-left after:absolute after:inset-0 focus-visible:outline focus-visible:-outline-offset-2 disabled:opacity-60">
                  {quantity > 0 && <span className="absolute right-2 top-2 min-w-6 rounded-full bg-mist-primary px-1.5 py-0.5 text-center text-xs font-semibold text-white">{quantity}</span>}
                  <span className="block text-sm font-semibold text-mist-ink [overflow-wrap:anywhere]">{product.name}</span>
                  <span className="block text-sm tabular-nums text-mist-primary [overflow-wrap:anywhere]">NT${product.price.toLocaleString()}</span>
                  {!product.unlimitedStock && <span className="text-xs text-atelier-muted">{soldOut ? '可選庫存已用完' : '庫存 ' + product.stock}</span>}
                </button>
              </div>
            );
          })}
          {visible.length > limit && <button type="button" className="col-span-full min-h-11 text-sm text-primary" onClick={() => setLimit(limit + 12)}>顯示更多商品</button>}
        </div>
      )}

      {cart.length > 0 && (
        <div className={`${presentation === 'sheet' ? '-mx-4 mb-2 px-4 py-2' : '-mx-4 mb-5 px-4 py-4 sm:-mx-5 sm:px-5'} bg-atelier-blue-soft/45`}>
          <div className="mb-1 flex items-center justify-between">
            <h3 className="text-sm font-medium text-foreground">本次商品</h3>
            <button
              type="button"
              onClick={() => sharedDraftStore.update(scope, 'products', { items: [], error: null })}
              disabled={isProcessing}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-sm text-muted-foreground hover:bg-muted/50 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" />
              清空
            </button>
          </div>

          <div className="space-y-2">
            {cart.map(item => (
              <div key={item.productId} className="flex min-h-16 min-w-0 flex-wrap items-center justify-between gap-3 rounded-control bg-atelier-paper px-3 py-2 shadow-sm">
                <div className="min-w-0 flex-1 basis-24">
                  <p className="break-words [overflow-wrap:anywhere] text-sm font-medium text-foreground">{item.name ?? item.product?.name ?? '已停售商品'}</p>
                  <p className="break-words [overflow-wrap:anywhere] text-xs tabular-nums text-muted-foreground">
                    NT${((item.unitPrice ?? 0) * item.quantity).toLocaleString()}
                  </p>
                  {!isLoading && !item.product && <p role="alert" className="text-xs text-status-warn-text">無法供應，請移除此項</p>}
                  {item.shortage && <p role="alert" className="text-xs text-status-warn-text">庫存不足，請減少數量</p>}
                  {item.changed && item.product && <button type="button" disabled={isProcessing} className="min-h-11 text-left text-xs text-primary underline"
                    onClick={() => updatePrice(item.productId, item.product!.price)}>單價已變更，確認套用 NT${item.product.price.toLocaleString()}</button>}
                </div>
                <div className="flex shrink-0 items-center gap-1" aria-label={`${item.name ?? item.product?.name ?? '已停售商品'} 數量`}>
                  <button
                    type="button"
                    onClick={() => changeQuantity(item.productId, -1)}
                    disabled={isProcessing}
                    className="flex h-11 w-11 items-center justify-center rounded-control bg-atelier-canvas text-atelier-ink transition-colors hover:bg-muted/50 disabled:opacity-50"
                    aria-label={`減少 ${item.name ?? item.product?.name ?? '已停售商品'} 數量`}
                  >
                    <Minus className="h-4 w-4" />
                  </button>
                  <span className="w-8 text-center text-sm font-medium tabular-nums text-foreground">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => changeQuantity(item.productId, 1)}
                    disabled={isProcessing || !item.product || (!item.product.unlimitedStock && item.quantity >= (item.product.stock ?? 0))}
                    className="flex h-11 w-11 items-center justify-center rounded-control bg-atelier-canvas text-atelier-ink hover:bg-muted/50 disabled:opacity-50"
                    aria-label={`增加 ${item.name ?? item.product?.name ?? '已停售商品'} 數量`}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={`${presentation === 'sheet' ? 'mb-1' : 'mb-5'} relative flex min-w-0 flex-wrap items-center justify-between gap-2 overflow-hidden rounded-card bg-deep px-4 py-4 text-white shadow-atelier`}>
        <span className="absolute inset-y-0 left-0 w-1.5 bg-atelier-clay" aria-hidden="true" />
        <span className="text-sm font-medium text-white">交易總額</span>
        <span className="min-w-0 break-words [overflow-wrap:anywhere] text-2xl font-semibold tabular-nums">NT${totalAmount.toLocaleString()}</span>
      </div>

      <div className={presentation === 'sheet' ? 'sales-checkout-action sticky bottom-0 z-10 bg-mist-canvas pt-2' : undefined}>
        <PaymentMethodSelector
          value={selectedPaymentMethod}
          onChange={paymentMethod => sharedDraftStore.update(scope, 'products', { paymentMethod })}
          disabled={isProcessing}
        />

        <button
          type="button"
          onClick={onComplete}
          disabled={isProcessing || cart.length === 0 || blocked}
          className={`mt-3 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-control bg-primary px-4 text-base font-semibold text-white transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:bg-atelier-line disabled:text-atelier-muted disabled:opacity-100`}
        >
          {isProcessing ? <Loader2 className="h-5 w-5 shrink-0 animate-spin" /> : <ShoppingCart className="h-5 w-5 shrink-0" />}
          <span className="min-w-0 break-words [overflow-wrap:anywhere]">{isProcessing ? '正在記錄交易' : `完成交易 NT${totalAmount.toLocaleString()} · ${formatSalesPaymentMethod(selectedPaymentMethod)}`}</span>
        </button>
      </div>
    </div>
  );

}
