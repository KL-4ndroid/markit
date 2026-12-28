'use client';

import { useEffect, useRef, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { saveSaleMode } from '@/lib/platform/sale-mode-preference';
import { assertLiveAmount } from '@/lib/sales/live-sale-amount';
import { prepareSaleWriter, settlePending, verifyPending } from '@/lib/sales/live-sale-checks';
import { decodePending, pendingSnapshot, watchPending, type PendingSale } from '@/lib/platform/pending-sale';
import { sharedSubmissionController as controller, UnknownResultError } from '@/lib/sales/submission-controller';
import { isLiveScope, saleWorkspace, sharedDraftStore, type DraftMode, type LiveScope } from '@/lib/sales/transaction-drafts';
import {
  recordDealWithOptionalSalesPhotoEvidence,
  type SalesPhotoEvidenceRuntimeResult,
  type SalesPhotoEvidenceRuntimeResultHandler,
  type SalesPhotoEvidenceTransactionContext,
} from '@/lib/sales/photo-evidence-runtime-enqueue';
import type { SalesTransactionSummary } from '@/lib/sales/sale-summary';

interface LiveSaleProps {
  scope: LiveScope;
  salesPhotoEvidenceContext?: SalesPhotoEvidenceTransactionContext;
  onSalesPhotoEvidenceResult?: SalesPhotoEvidenceRuntimeResultHandler;
  onTransactionCompleted?: () => void;
  onProcessingChange?: (busy: boolean) => void;
}

export function useLiveSale({ scope, salesPhotoEvidenceContext, onSalesPhotoEvidenceResult,
  onTransactionCompleted, onProcessingChange }: LiveSaleProps) {
  useSyncExternalStore(controller.subscribe, controller.version, () => 0);
  const workspace = saleWorkspace(scope);
  const raw = useSyncExternalStore(watchPending, () => pendingSnapshot(scope), () => null);
  let marker: PendingSale | null = null;
  try { marker = decodePending(raw); } catch { /* Fail closed below. */ }
  const invalid = raw !== null && (!marker || saleWorkspace(marker.scope) !== workspace);
  const originalId = invalid ? undefined : marker?.eventId;
  const originalMode = marker?.mode;
  const localState = controller.state;
  // A sibling tab's in-flight marker is a temporary lock. Mirroring it into
  // the controller would leave a phantom order after that tab acknowledges it.
  const state = originalId && !controller.isLocked ? 'unknown' : localState;
  const orderKey = (mode: DraftMode) => workspace + mode;
  useEffect(() => { controller.activateWorkspace(workspace); }, [workspace, localState]);
  const current = useRef(false);
  useEffect(() => {
    current.current = true;
    return () => { current.current = false; };
  }, []);
  const unresolved = (['quick', 'products'] as const).find(mode => controller.isUnresolvedFor(orderKey(mode))) ??
    (originalId ? originalMode : undefined);

  function finish(mode: DraftMode, sale: SalesTransactionSummary) {
    saveSaleMode(scope, mode);
    if (!current.current) return;
    window.dispatchEvent(new CustomEvent('deal-closed', {
      detail: { marketId: scope.marketId, amount: sale.totalAmount, paymentMethod: sale.paymentMethod, dealEventId: sale.dealEventId },
    }));
    onTransactionCompleted?.();
  }

  async function submit(mode: DraftMode) {
    if (!isLiveScope(scope) || pendingSnapshot(scope) !== null ||
      !controller.belongsTo(workspace) || controller.isLocked || sharedDraftStore.isSubmitting) return;
    const generation = sharedDraftStore.generation;
    const stillAuthorized = () => current.current && generation === sharedDraftStore.generation;
    onProcessingChange?.(true);
    let result: SalesPhotoEvidenceRuntimeResult;
    try {
      result = await sharedDraftStore.submit(scope, mode, async draft => {
        const outcome = await controller.submit(async () => {
          const quick = mode === 'quick';
          const items = quick ? [] : draft.items.map(item => ({
            productId: item.productId, quantity: item.quantity, price: item.unitPrice ?? NaN,
          }));
          const totalAmount = quick ? draft.amount : items.reduce((n, item) => n + item.price * item.quantity, 0);
          assertLiveAmount(quick, items, totalAmount);
          const { writer, eventId } = prepareSaleWriter(scope, stillAuthorized, mode);
          const submittedAt = new Date().toISOString();
          let written = false;
          try {
            const receipt = await recordDealWithOptionalSalesPhotoEvidence({
              marketId: scope.marketId, dealDate: scope.sessionDate, items, totalAmount, paymentMethod: draft.paymentMethod,
              ...(quick ? { isManualEntry: true, manualRevenue: totalAmount, manualDealCount: 1 } : {}),
              ...(draft.note.trim() ? { notes: draft.note.trim() } : {}),
            }, undefined, {
              deps: { recordDeal: async (input, date) => {
                const id = await writer(input, date);
                written = true;
                return id;
              } },
              evidenceContext: salesPhotoEvidenceContext ? {
                ...salesPhotoEvidenceContext, marketId: scope.marketId, saleCompletedAt: submittedAt, now: submittedAt,
              } : undefined,
            });
            if (!receipt.dealEventId || !receipt.transaction || receipt.dealEventId !== eventId ||
                receipt.transaction.dealEventId !== eventId || !stillAuthorized() ||
                !await settlePending(scope, eventId, stillAuthorized, 'acknowledge')) {
              throw new UnknownResultError(eventId);
            }
            return { receipt, dealEventId: receipt.dealEventId, pendingSync: true };
          } catch (error) {
            if (written) throw new UnknownResultError(eventId);
            throw error;
          }
        }, { scopeKey: orderKey(mode), revalidate: stillAuthorized });
        return outcome.receipt;
      });
    } catch (error) {
      if (stillAuthorized() && !(error instanceof UnknownResultError)) {
        toast.error(error instanceof Error && error.message === 'sale-context-changed'
          ? '場次或權限已變更，請重新確認營業狀態。'
          : '尚未完成記錄，請確認後重試。本次輸入已保留。');
      }
      return;
    } finally {
      if (current.current) onProcessingChange?.(false);
    }
    if (generation !== sharedDraftStore.generation) return;
    // Receipt and photo work are strictly post-commit. Never retry the sale for a presentation failure.
    try {
      finish(mode, result.transaction);
      if (onSalesPhotoEvidenceResult) await onSalesPhotoEvidenceResult(result);
      else toast.success('成交完成', { description: 'NT$' + result.transaction.totalAmount.toLocaleString() });
    } catch {
      toast.warning('交易已完成，請從待補照片補上紀錄');
    }
  }

  async function verify() {
    if (!unresolved || !isLiveScope(scope) || !controller.belongsTo(workspace)) return;
    if (!controller.isLocked) {
      if (!originalId || raw !== pendingSnapshot(scope)) return;
      controller.restore(workspace, orderKey(unresolved), originalId);
    }
    if (!controller.isUnresolvedFor(orderKey(unresolved))) return;
    const generation = sharedDraftStore.generation;
    let sale: SalesTransactionSummary | null = null;
    const id = controller.unknownDealEventId;
    const status = await controller.verify(async (dealId, active) => {
      const allowed = () => active() && current.current && generation === sharedDraftStore.generation;
      sale = await verifyPending(scope, dealId, allowed);
      if (!allowed()) throw new Error('sale-context-changed');
      return sale !== null;
    });
    if (!current.current || generation !== sharedDraftStore.generation || !controller.belongsTo(workspace)) return;
    if (status === 'recorded' && sale && id) {
      sharedDraftStore.confirmOriginal(scope, unresolved, id);
      finish(unresolved, sale);
      toast.success('已核對成交紀錄，請至回顧確認照片。');
    } else if (status === 'not-recorded') {
      toast('確認本機未入帳，請檢查原單再送出。');
    } else toast.warning('暫時無法確認，請勿重複記帳。');
  }
  return { submit, verify, unresolved, state, invalid,
    locked: controller.isLocked || raw !== null || !controller.belongsTo(workspace) };
}
