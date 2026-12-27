'use client';

import { CheckCircle2, DollarSign, ImagePlus, ShoppingBag } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type {
  SalesPhotoEvidenceRuntimeResultHandler,
  SalesPhotoEvidenceTransactionContext,
} from '@/lib/sales/photo-evidence-runtime-enqueue';
import {
  formatSalesPaymentMethod,
  isSalesPaymentMethod,
  type SalesPaymentMethod,
} from '@/lib/sales/payment-methods';
import { parseModePreference, preferenceKey, sharedDraftStore } from '@/lib/sales/transaction-drafts';
import { pendingSyncLabel, sharedSubmissionController } from '@/lib/sales/submission-controller';
import { QuickInteractionButtons } from './QuickInteractionButtons';
import { QuickTransactionGrid } from './QuickTransactionGrid';

export type TransactionMode = 'quick' | 'products';
type TransactionPresentation = 'card' | 'sheet';

interface TransactionWorkspaceProps {
  marketId: string;
  marketReturnTo?: string | null;
  salesPhotoEvidenceRequired: boolean;
  pendingPhotoCount?: number;
  onOpenPendingPhotos: () => void;
  salesPhotoEvidenceContext?: SalesPhotoEvidenceTransactionContext;
  onSalesPhotoEvidenceResult?: SalesPhotoEvidenceRuntimeResultHandler;
  onTransactionCompleted?: () => void;
  onProcessingChange?: (isProcessing: boolean) => void;
  hideProfit?: boolean;
  mode?: TransactionMode;
  initialMode?: TransactionMode;
  presentation?: TransactionPresentation;
  showRecentSale?: boolean;
}

export function TransactionWorkspace({
  marketId,
  marketReturnTo,
  salesPhotoEvidenceRequired,
  pendingPhotoCount = 0,
  onOpenPendingPhotos,
  salesPhotoEvidenceContext,
  onSalesPhotoEvidenceResult,
  onTransactionCompleted,
  onProcessingChange,
  hideProfit = false,
  mode: controlledMode,
  initialMode = 'quick',
  presentation = 'card',
  showRecentSale = true,
}: TransactionWorkspaceProps) {
  const [mode, setMode] = useState<TransactionMode>(() => {
    try { return parseModePreference(window.localStorage.getItem(preferenceKey())); }
    catch { return initialMode; }
  });
  // Phase 2A: two independent drafts (R05) — payment per mode, scoped by market.
  const scope = { marketId };
  const [quickPayment, setQuickPayment] = useState<SalesPaymentMethod>(() => sharedDraftStore.get(scope, 'quick').paymentMethod);
  const [productsPayment, setProductsPayment] = useState<SalesPaymentMethod>(() => sharedDraftStore.get(scope, 'products').paymentMethod);
  const paymentFor = (m: TransactionMode) => (m === 'quick' ? quickPayment : productsPayment);
  const [recentSale, setRecentSale] = useState<{ amount: number; paymentMethod: SalesPaymentMethod; dealEventId?: string } | null>(null);
  const [processingMode, setProcessingMode] = useState<TransactionMode | null>(null);
  const noticeTimeoutRef = useRef<number | null>(null);
  const selectedMode = controlledMode ?? mode;
  const isSheet = presentation === 'sheet';

  useEffect(() => {
    if (!showRecentSale || isSheet) return;
    const handleDealClosed = (event: Event) => {
      const detail = (event as CustomEvent<{
        marketId?: string;
        amount?: number;
        paymentMethod?: unknown;
        dealEventId?: string;
      }>).detail;
      if (
        detail?.marketId !== marketId ||
        typeof detail.amount !== 'number' ||
        !Number.isFinite(detail.amount)
      ) {
        return;
      }

      setRecentSale({
        amount: detail.amount,
        paymentMethod: isSalesPaymentMethod(detail.paymentMethod) ? detail.paymentMethod : 'other',
        dealEventId: detail.dealEventId,
      });
      if (noticeTimeoutRef.current) window.clearTimeout(noticeTimeoutRef.current);
      noticeTimeoutRef.current = window.setTimeout(() => setRecentSale(null), 4000);
    };

    window.addEventListener('deal-closed', handleDealClosed);
    return () => {
      window.removeEventListener('deal-closed', handleDealClosed);
      if (noticeTimeoutRef.current) window.clearTimeout(noticeTimeoutRef.current);
    };
  }, [marketId, isSheet, showRecentSale]);

  const changePaymentMethodFor = (m: TransactionMode) => (next: SalesPaymentMethod) => {
    sharedDraftStore.update(scope, m, { paymentMethod: next });
    (m === 'quick' ? setQuickPayment : setProductsPayment)(next);
  };
  const completeTransactionFor = (m: TransactionMode) => () => {
    // Success clears only the submitted draft; the other mode's draft survives (T02-T04).
    sharedDraftStore.update(scope, m, { amount: null, items: [], paymentMethod: 'cash', note: '', error: null });
    (m === 'quick' ? setQuickPayment : setProductsPayment)('cash');
    try { window.localStorage.setItem(preferenceKey(), m); } catch { /* preference failure must not retry trade */ }
    onTransactionCompleted?.();
  };
  // Close protection: warn when either draft is dirty.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (sharedDraftStore.isDirty(scope)) { e.preventDefault(); }
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marketId, quickPayment, productsPayment]);

  const changeModeFromKeyboard = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    nextMode: TransactionMode
  ) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    setMode(nextMode);
    window.requestAnimationFrame(() => {
      document.getElementById(`transaction-tab-${nextMode}-${marketId}`)?.focus();
    });
  };

  return (
    <section aria-label="記一筆" className={isSheet ? '' : 'mb-6 overflow-hidden rounded-card border border-mist-line bg-mist-canvas shadow-atelier-lift'}>
      {!isSheet && <div className="flex items-start justify-between gap-3 border-b border-atelier-line bg-atelier-paper px-4 py-4 sm:px-5">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-mist-primary">現場 · 記一筆</p>
          <h2 className="mt-1 text-lg font-semibold text-mist-ink">把這筆交易收好</h2>
          <p className="mt-1 text-xs text-foreground">
            成交後安全儲存 · {salesPhotoEvidenceRequired ? '本場需拍照' : '本場免拍照'}
          </p>
        </div>
        {pendingPhotoCount > 0 ? (
          <button
            type="button"
            onClick={onOpenPendingPhotos}
            className="relative flex min-h-11 shrink-0 items-center gap-2 rounded-control bg-atelier-paper px-3 text-sm font-medium text-atelier-ink shadow-sm transition-colors hover:bg-muted/50"
            aria-label={`待補照片 ${pendingPhotoCount} 筆`}
          >
            <ImagePlus className="h-4 w-4 text-primary" aria-hidden="true" />
            待補
            <span className="min-w-5 rounded-full bg-status-warn-bg px-1.5 py-0.5 text-center text-xs text-status-warn-text">
              {pendingPhotoCount}
            </span>
          </button>
        ) : (
          <button type="button" onClick={onOpenPendingPhotos} className="flex min-h-11 shrink-0 items-center gap-2 rounded-control bg-atelier-paper/75 px-3 text-sm font-medium text-foreground" aria-label="查看本機待補照片">
            <ImagePlus className="h-4 w-4" aria-hidden="true" />
            本機待補
          </button>
        )}
      </div>}

      <div className={isSheet ? '' : 'p-4 sm:p-5'} aria-busy={processingMode !== null || sharedSubmissionController.isLocked}>
        {!isSheet && <div className="mb-5 grid grid-cols-2 rounded-control border border-atelier-line bg-atelier-paper p-1" role="tablist" aria-label="交易方式">
          <button
            id={`transaction-tab-quick-${marketId}`}
            type="button"
            role="tab"
            aria-selected={selectedMode === 'quick'}
            aria-controls={`transaction-panel-quick-${marketId}`}
            tabIndex={selectedMode === 'quick' ? 0 : -1}
            onClick={() => { if (!processingMode) setMode('quick'); }}
            onKeyDown={event => changeModeFromKeyboard(event, 'products')}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-control text-sm font-medium transition-colors ${selectedMode === 'quick' ? 'bg-mist-soft font-semibold text-mist-ink ring-1 ring-inset ring-mist-primary' : 'text-atelier-muted hover:bg-muted/50 hover:text-atelier-ink'}`}
          >
            <DollarSign className="h-4 w-4" />
            快速記帳
          </button>
          <button
            id={`transaction-tab-products-${marketId}`}
            type="button"
            role="tab"
            aria-selected={selectedMode === 'products'}
            aria-controls={`transaction-panel-products-${marketId}`}
            tabIndex={selectedMode === 'products' ? 0 : -1}
            onClick={() => { if (!processingMode) setMode('products'); }}
            onKeyDown={event => changeModeFromKeyboard(event, 'quick')}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-control text-sm font-medium transition-colors ${selectedMode === 'products' ? 'bg-mist-soft font-semibold text-mist-ink ring-1 ring-inset ring-mist-primary' : 'text-atelier-muted hover:bg-muted/50 hover:text-atelier-ink'}`}
          >
            <ShoppingBag className="h-4 w-4" />
            商品點單
          </button>
        </div>}

        {!isSheet && showRecentSale && <div className="min-h-0" aria-live="polite" aria-atomic="true">
          {recentSale && (
            <div className="mb-4 flex items-center gap-3 rounded-control bg-status-good-bg px-3 py-3 text-status-good-text shadow-sm" role="status">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <p className="text-sm font-medium">
                這筆收好了，{pendingSyncLabel({ dealEventId: recentSale.dealEventId ?? '', pendingSync: true }, typeof navigator === 'undefined' ? true : navigator.onLine)} NT${recentSale.amount.toLocaleString()} · {formatSalesPaymentMethod(recentSale.paymentMethod)}
              </p>
            </div>
          )}
        </div>}

        <div
          id={`transaction-panel-quick-${marketId}`}
          role="tabpanel"
          aria-labelledby={`transaction-tab-quick-${marketId}`}
          hidden={selectedMode !== 'quick'}
        >
          <QuickInteractionButtons
            marketId={marketId}
            hideProfit={hideProfit}
            paymentMethod={paymentFor('quick')}
            onPaymentMethodChange={changePaymentMethodFor('quick')}
            salesPhotoEvidenceContext={salesPhotoEvidenceContext}
            onSalesPhotoEvidenceResult={onSalesPhotoEvidenceResult}
            onTransactionCompleted={completeTransactionFor('quick')}
            onProcessingChange={(p) => { setProcessingMode(p ? 'quick' : null); onProcessingChange?.(p); }}
            presentation={presentation}
          />
        </div>
        <div
          id={`transaction-panel-products-${marketId}`}
          role="tabpanel"
          aria-labelledby={`transaction-tab-products-${marketId}`}
          hidden={selectedMode !== 'products'}
        >
          <QuickTransactionGrid
            marketId={marketId}
            marketReturnTo={marketReturnTo}
            embedded
            paymentMethod={paymentFor('products')}
            onPaymentMethodChange={changePaymentMethodFor('products')}
            salesPhotoEvidenceContext={salesPhotoEvidenceContext}
            onSalesPhotoEvidenceResult={onSalesPhotoEvidenceResult}
            onTransactionCompleted={completeTransactionFor('products')}
            onProcessingChange={(p) => { setProcessingMode(p ? 'products' : null); onProcessingChange?.(p); }}
            presentation={presentation}
          />
        </div>
      </div>
    </section>
  );
}
