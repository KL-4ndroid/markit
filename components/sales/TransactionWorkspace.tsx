'use client';

import { CheckCircle2, DollarSign, ImagePlus, ShoppingBag } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

import type {
  SalesPhotoEvidenceRuntimeResultHandler,
  SalesPhotoEvidenceTransactionContext,
} from '@/lib/sales/photo-evidence-runtime-enqueue';
import {
  formatSalesPaymentMethod,
  isSalesPaymentMethod,
  type SalesPaymentMethod,
} from '@/lib/sales/payment-methods';
import { draftKey, isLiveScope, sharedDraftStore, type DraftScope, type LiveScope } from '@/lib/sales/transaction-drafts';
import { readSaleMode } from '@/lib/platform/sale-mode-preference';
import { useSaleSyncLabel } from '@/lib/sales/use-sale-sync-label';
import { useLiveSale } from './useLiveSale';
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
  scope?: Omit<DraftScope, 'marketId'>;
  initialMode?: TransactionMode | 'preferred';
  onInitialModeConsumed?: () => void;
  presentation?: TransactionPresentation;
  showRecentSale?: boolean;
}

export function TransactionWorkspace(props: TransactionWorkspaceProps) {
  const scope = { ...props.scope, marketId: props.marketId };
  if (!isLiveScope(scope)) return null;
  return <ScopedTransactionWorkspace key={draftKey(scope, 'quick')} {...props} scope={scope} />;
}

function ScopedTransactionWorkspace(props: TransactionWorkspaceProps & { scope: LiveScope }) {
  const { scope, marketId, marketReturnTo, salesPhotoEvidenceRequired, pendingPhotoCount = 0,
    onOpenPendingPhotos, initialMode, onInitialModeConsumed, presentation = 'card', showRecentSale = true } = props;
  const isSheet = presentation === 'sheet';
  const [mode, setMode] = useState<TransactionMode>(() =>
    initialMode && initialMode !== 'preferred' ? initialMode : readSaleMode(scope));
  const quick = useSyncExternalStore(sharedDraftStore.subscribe, () => sharedDraftStore.get(scope, 'quick'));
  const products = useSyncExternalStore(sharedDraftStore.subscribe, () => sharedDraftStore.get(scope, 'products'));
  const { submit, verify, unresolved, state, locked, invalid } = useLiveSale(props);
  const selectedMode = unresolved ?? mode;
  const selectedDraft = selectedMode === 'quick' ? quick : products;
  const viewId = marketId + '-' + presentation;
  const [recentSale, setRecentSale] = useState<{ amount: number; paymentMethod: SalesPaymentMethod; dealEventId?: string } | null>(null);
  const syncLabel = useSaleSyncLabel(recentSale?.dealEventId);
  const noticeTimeoutRef = useRef<number | null>(null);
  const consumed = useRef(false);
  useEffect(() => {
    if (!initialMode) consumed.current = false;
    else if (!consumed.current && !isSheet && window.matchMedia('(min-width: 1024px)').matches && !locked) {
      consumed.current = true;
      setMode(initialMode === 'preferred' ? readSaleMode(scope) : initialMode);
      onInitialModeConsumed?.();
    }
  }, [scope, initialMode, isSheet, onInitialModeConsumed, locked]);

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

  const changeModeFromKeyboard = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    nextMode: TransactionMode
  ) => {
    if (locked) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    setMode(nextMode);
    window.requestAnimationFrame(() => {
      document.getElementById(`transaction-tab-${nextMode}-${viewId}`)?.focus();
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

      <div className={isSheet ? '' : 'p-4 sm:p-5'} aria-busy={state === 'submitting'}>
        <div className="mb-3 grid grid-cols-2 rounded-control border border-atelier-line bg-atelier-paper p-1" role="tablist" aria-label="交易方式">
          <button
            id={`transaction-tab-quick-${viewId}`}
            type="button"
            role="tab"
            disabled={locked}
            aria-selected={selectedMode === 'quick'}
            aria-controls={`transaction-panel-quick-${viewId}`}
            tabIndex={selectedMode === 'quick' ? 0 : -1}
            onClick={() => { if (!locked) setMode('quick'); }}
            onKeyDown={event => changeModeFromKeyboard(event, 'products')}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-control text-sm font-medium transition-colors ${selectedMode === 'quick' ? 'bg-mist-soft font-semibold text-mist-ink ring-1 ring-inset ring-mist-primary' : 'text-atelier-muted hover:bg-muted/50 hover:text-atelier-ink'}`}
          >
            <DollarSign className="h-4 w-4" />
            快速記帳{sharedDraftStore.isDirty(scope, 'quick') && <span className="text-xs">暫存</span>}
          </button>
          <button
            id={`transaction-tab-products-${viewId}`}
            type="button"
            role="tab"
            disabled={locked}
            aria-selected={selectedMode === 'products'}
            aria-controls={`transaction-panel-products-${viewId}`}
            tabIndex={selectedMode === 'products' ? 0 : -1}
            onClick={() => { if (!locked) setMode('products'); }}
            onKeyDown={event => changeModeFromKeyboard(event, 'quick')}
            className={`flex min-h-11 items-center justify-center gap-2 rounded-control text-sm font-medium transition-colors ${selectedMode === 'products' ? 'bg-mist-soft font-semibold text-mist-ink ring-1 ring-inset ring-mist-primary' : 'text-atelier-muted hover:bg-muted/50 hover:text-atelier-ink'}`}
          >
            <ShoppingBag className="h-4 w-4" />
            商品點單{sharedDraftStore.isDirty(scope, 'products') && <span className="text-xs">暫存</span>}
          </button>
        </div>
        {invalid && <p role="alert" className="mb-3 rounded-control bg-status-warn-bg p-3 text-sm text-status-warn-text">
          無法讀取本機交易狀態，請先核對紀錄。請勿清除網站資料或重複收款。
        </p>}
        {!invalid && state === 'unknown' && <div role="alert" className="mb-3 rounded-control bg-status-warn-bg p-3 text-sm text-status-warn-text">
          {unresolved ? '上一筆結果不明，請先核對原紀錄，勿重複記帳。' : '另有交易結果待確認，請回原場次核對。'}
          {unresolved && <button type="button" className="ml-1 min-h-11 px-3 font-semibold underline" onClick={() => void verify()}>核對原交易</button>}
        </div>}
        {selectedDraft.error && !locked && <p role="alert" className="mb-2 text-sm text-status-warn-text">
          {selectedDraft.error === 'sale-products-changed' ? '商品價格或庫存有變動，請核對本單。'
            : selectedDraft.error === 'sale-invalid-amount' ? '金額或數量有誤，請確認單價、數量與合計均為有效整數。'
            : '尚未完成記錄，本次輸入已保留。'}
        </p>}
        {!isSheet && showRecentSale && <div className="min-h-0" aria-live="polite" aria-atomic="true">
          {recentSale && (
            <div className="mb-4 flex items-center gap-3 rounded-control bg-status-good-bg px-3 py-3 text-status-good-text shadow-sm" role="status">
              <CheckCircle2 className="h-5 w-5 shrink-0" aria-hidden="true" />
              <p className="text-sm font-medium">
                這筆收好了，{syncLabel} NT${recentSale.amount.toLocaleString()} · {formatSalesPaymentMethod(recentSale.paymentMethod)}
              </p>
            </div>
          )}
        </div>}

        <div
          id={`transaction-panel-quick-${viewId}`}
          role="tabpanel"
          aria-labelledby={`transaction-tab-quick-${viewId}`}
          hidden={selectedMode !== 'quick'}
        >
          <QuickInteractionButtons
            scope={scope} draft={quick} isProcessing={locked} onComplete={() => void submit('quick')}
            presentation={presentation}
          />
        </div>
        <div
          id={`transaction-panel-products-${viewId}`}
          role="tabpanel"
          aria-labelledby={`transaction-tab-products-${viewId}`}
          hidden={selectedMode !== 'products'}
        >
          {selectedMode === 'products' && <QuickTransactionGrid
            scope={scope} draft={products} isProcessing={locked} onComplete={() => void submit('products')}
            marketReturnTo={marketReturnTo} presentation={presentation}
          />}
        </div>
        <details key={selectedMode} className="mt-2 text-sm text-mist-ink">
          <summary className="min-h-11 cursor-pointer py-3">{selectedDraft.note ? '編輯本單備註' : '新增備註'}</summary>
          <textarea aria-label="本單備註" value={selectedDraft.note} disabled={locked}
            onChange={event => sharedDraftStore.update(scope, selectedMode, { note: event.target.value })}
            className="w-full rounded-control border border-mist-line bg-atelier-paper p-3 text-base"/>
        </details>
      </div>
    </section>
  );
}
