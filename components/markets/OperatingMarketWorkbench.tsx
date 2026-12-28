'use client';

import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import {
  Banknote,

  X,
} from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { isLiveScope, sharedDraftStore, type DraftScope } from '@/lib/sales/transaction-drafts';
import { sharedSubmissionController } from '@/lib/sales/submission-controller';
import { useVisibleViewportFrame } from '@/hooks/useVisibleViewportFrame';

import {
  TransactionWorkspace,
  type TransactionMode,
} from '@/components/sales/TransactionWorkspace';
import type {
  SalesPhotoEvidenceRuntimeResultHandler,
  SalesPhotoEvidenceTransactionContext,
} from '@/lib/sales/photo-evidence-runtime-enqueue';

interface OperatingMarketWorkbenchProps {
  marketId: string;
  marketName?: string;
  marketReturnTo?: string | null;
  canRecordDeal: boolean;
  salesPhotoEvidenceRequired: boolean;
  pendingPhotoCount: number;
  onOpenPendingPhotos: () => void;
  salesPhotoEvidenceContext?: SalesPhotoEvidenceTransactionContext;
  onSalesPhotoEvidenceResult?: SalesPhotoEvidenceRuntimeResultHandler;
  hideProfit?: boolean;
  scope?: Omit<DraftScope, 'marketId'>;
  initialMode?: TransactionMode | 'preferred';
  onInitialModeConsumed?: () => void;
}

export function OperatingMarketWorkbench({
  marketId,
  marketName,
  marketReturnTo,
  canRecordDeal,
  salesPhotoEvidenceRequired,
  pendingPhotoCount,
  onOpenPendingPhotos,
  salesPhotoEvidenceContext,
  onSalesPhotoEvidenceResult,
  hideProfit = false,
  scope,
  initialMode,
  onInitialModeConsumed,
}: OperatingMarketWorkbenchProps) {
  const [activeTransactionMode, setActiveTransactionMode] = useState<TransactionMode | 'preferred' | null>(null);
  const [isTransactionProcessing, setIsTransactionProcessing] = useState(false);
  const viewportFrame = useVisibleViewportFrame(420);
  const ready = canRecordDeal && isLiveScope({ ...scope, marketId });
  const consumed = useRef(false);
  const dirty = useSyncExternalStore(sharedDraftStore.subscribe,
    () => ready && sharedDraftStore.isDirty({ ...scope, marketId }), () => false);

  useEffect(() => {
    if (!ready) {
      setIsTransactionProcessing(false);
      setActiveTransactionMode(null);
      return;
    }
    if (!initialMode) consumed.current = false;
    else if (!consumed.current && !window.matchMedia('(min-width: 1024px)').matches) {
      consumed.current = true;
      setActiveTransactionMode(initialMode);
      onInitialModeConsumed?.();
    }
  }, [ready, initialMode, onInitialModeConsumed]);

  if (!ready) return null;

  const requestCloseTransaction = () => {
    if (sharedSubmissionController.state === 'submitting') return;
    if (!isTransactionProcessing) setActiveTransactionMode(null);
  };
  const completeTransaction = () => {
    setIsTransactionProcessing(false);
    setActiveTransactionMode(null);
  };

  return (
    <>
      <section className="mb-4 lg:hidden" aria-label="收款與銷售">
        <button type="button" aria-haspopup="dialog" aria-expanded={activeTransactionMode !== null}
          onClick={() => setActiveTransactionMode('preferred')}
          className="flex min-h-14 w-full items-center justify-center gap-2 rounded-card bg-mist-primary px-4 text-base font-semibold text-white shadow-atelier-key focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2">
          <Banknote className="h-5 w-5 shrink-0" aria-hidden="true" />
          記一筆
        </button>
        {dirty && <p role="status" className="mt-1 text-center text-xs text-mist-ink">這場有未完成的單，開啟後可以繼續。重新整理或登出會清除草稿。</p>}
      </section>

      <Dialog
        open={activeTransactionMode !== null}
        onClose={requestCloseTransaction}
        className="relative z-[1100] lg:hidden"
      >
        <div className="fixed inset-0 bg-black/45" aria-hidden="true" />
        <div ref={activeTransactionMode !== null ? viewportFrame : undefined} className="sales-workbench-frame fixed inset-0 overflow-y-auto sm:p-4">
          <div className="sales-workbench-position flex min-h-full items-end justify-center sm:items-center">
          <DialogPanel className="sales-workbench-panel flex max-h-[92dvh] w-full min-w-0 max-w-lg flex-col overflow-hidden rounded-t-lg bg-background shadow-2xl sm:rounded-lg">
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-atelier-line bg-atelier-paper px-4 py-2">
              <div className="min-w-0">
                <DialogTitle className="mt-0.5 text-lg font-semibold text-atelier-ink">
                  記一筆
                </DialogTitle>
                <p className="flex gap-2 text-sm text-mist-ink">
                  <span className="truncate" title={marketName}>{marketName ?? '本場市集'}</span>
                  <span className="shrink-0">營業日 {scope?.sessionDate?.slice(5).replace('-', '/')}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={requestCloseTransaction}
                disabled={isTransactionProcessing}
                className="flex h-11 w-11 items-center justify-center rounded-control text-atelier-muted transition-colors hover:bg-atelier-canvas hover:text-atelier-ink"
                aria-label="關閉收款面板"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </header>

            <div className="sales-workbench-body min-h-0 min-w-0 flex-1 overflow-y-auto px-4 py-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
              {activeTransactionMode && (
                <TransactionWorkspace
                  marketId={marketId}
                  marketReturnTo={marketReturnTo}
                  scope={scope}
                  initialMode={activeTransactionMode}
                  presentation="sheet"
                  salesPhotoEvidenceRequired={salesPhotoEvidenceRequired}
                  pendingPhotoCount={pendingPhotoCount}
                  onOpenPendingPhotos={onOpenPendingPhotos}
                  salesPhotoEvidenceContext={salesPhotoEvidenceContext}
                  onSalesPhotoEvidenceResult={onSalesPhotoEvidenceResult}
                  onTransactionCompleted={completeTransaction}
                  onProcessingChange={setIsTransactionProcessing}
                  hideProfit={hideProfit}
                />
              )}
            </div>
          </DialogPanel>
          </div>
        </div>
      </Dialog>
    </>
  );
}
