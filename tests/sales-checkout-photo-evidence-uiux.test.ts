import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const projectRoot = join(__dirname, '..');
const read = (path: string) => readFileSync(join(projectRoot, path), 'utf8');

const workspaceSource = read('components/sales/TransactionWorkspace.tsx');
const quickRevenueSource = read('components/sales/QuickInteractionButtons.tsx');
const quickAmountCheckout = read('components/sales/QuickAmountCheckout.tsx');
const productSaleSource = read('components/sales/QuickTransactionGrid.tsx');
const paymentSelectorSource = read('components/sales/PaymentMethodSelector.tsx');
const addRevenueSource = read('components/markets/AddRevenueDialog.tsx');
const flowDialogSource = read('components/markets/SalesPhotoEvidenceFlowDialog.tsx');
const flowHookSource = read('hooks/useSalesPhotoEvidenceFlow.ts');
const ownerPageSource = read('components/markets/MarketDetailScreen.tsx');
const receiptSource = read('components/markets/MarketSaleReceipt.tsx');
const dailyDealsSource = read('components/markets/DailyDealsModal.tsx');
const staffPageSource = read('components/markets/StaffMarketDetailView.tsx');
const manifestSource = read('scripts/test-files.txt');

assert.equal((ownerPageSource.match(/onSalesPhotoEvidenceResult=\{handleLiveSaleResult\}/g) ?? []).length, 2);
assert.match(ownerPageSource, /setSavedSale\([\s\S]*return handleSalesPhotoEvidenceResult\(result\)/);
assert.match(ownerPageSource, /reviewLatestSale[\s\S]*setReviewSaleId\(latestSale\.dealEventId\)[\s\S]*setOwnerOverviewDetail\('performance'\)/);
assert.match(ownerPageSource, /highlightedDealId=\{latestSale\?\.dealEventId\}/);
assert.match(dailyDealsSource, /deal\.id === highlightedDealId[\s\S]*剛新增/);
assert.match(receiptSource, /本場累計收入[\s\S]*查看回顧/);

assert.match(workspaceSource, /role="tablist"/);
assert.match(workspaceSource, /aria-controls=\{`transaction-panel-quick-/);
assert.match(workspaceSource, /aria-controls=\{`transaction-panel-products-/);
assert.match(workspaceSource, /const selectedMode = controlledMode \?\? mode/);
assert.match(workspaceSource, /hidden=\{selectedMode !== 'quick'\}/);
assert.match(workspaceSource, /hidden=\{selectedMode !== 'products'\}/);
// A new sale defaults to cash; changing the method applies only to this sale.
assert.match(workspaceSource, /useState<SalesPaymentMethod>\(\(\) => sharedDraftStore\.get\(scope, 'quick'\)\.paymentMethod\)/);
assert.doesNotMatch(workspaceSource, /markit:last-sales-payment-method/);
assert.match(workspaceSource, /const completeTransactionFor = \(m: TransactionMode\) => \(\) => \{/);
assert.equal((workspaceSource.match(/onTransactionCompleted=\{completeTransactionFor\('(quick|products)'\)\}/g) ?? []).length, 2);
assert.match(workspaceSource, /<QuickInteractionButtons/);
assert.match(workspaceSource, /<QuickTransactionGrid/);
assert.match(workspaceSource, /本場需拍照/);
assert.doesNotMatch(workspaceSource, /role="switch"|onTogglePhotoRequirement/);

for (const source of [quickRevenueSource, productSaleSource, addRevenueSource]) {
  assert.match(source, /recordDealWithOptionalSalesPhotoEvidence/);
  assert.match(source, /onSalesPhotoEvidenceResult/);
}
assert.match(quickRevenueSource, /<QuickAmountCheckout/);
for (const source of [quickAmountCheckout, productSaleSource, addRevenueSource]) {
  assert.match(source, /<PaymentMethodSelector/);
}
for (const source of [quickRevenueSource, productSaleSource]) {
  const failedSave = source.indexOf('本次輸入已保留。');
  const stopRetry = source.indexOf('return;', failedSave);
  const resetPayment = source.indexOf("setLocalPaymentMethod('cash')", failedSave);
  const completeSale = source.indexOf('onTransactionCompleted?.();', failedSave);
  assert.ok(failedSave > 0 && stopRetry > failedSave && resetPayment > stopRetry && completeSale > resetPayment,
    'Failed submissions must return before resetting the payment method or completing the sale');
}
assert.match(quickAmountCheckout, /完成收款 NT\$/);
assert.match(productSaleSource, /完成交易 NT\$/);
assert.doesNotMatch(productSaleSource, /handlePayment\(['"]cash['"]\)|grid-cols-5/);
assert.match(paymentSelectorSource, /SALES_PAYMENT_METHOD_LABELS/);
assert.match(paymentSelectorSource, /role="radiogroup"/);

assert.equal((flowDialogSource.match(/<Dialog(?:\s|>)/g) ?? []).length, 1);
assert.match(flowDialogSource, /DialogPanel/);
assert.match(flowDialogSource, /state: SaleCompletionFlowState/);
assert.match(flowDialogSource, /safe-area-inset-bottom/);
assert.match(flowDialogSource, /state\.returnTo === 'closed' \? '稍後補' : '忽略'/);
assert.match(flowDialogSource, /state\.returnTo === 'closed' \? onBack : onClose/);
assert.match(flowHookSource, /reduceSaleCompletionFlow/);
assert.match(flowHookSource, /pendingCreationFromSalesPhotoEvidenceResult/);
assert.match(flowHookSource, /補登完成，照片已列入待補/);
assert.match(flowHookSource, /catch \(refreshError\)/);
assert.match(staffPageSource, /item\.marketId === marketId/);

for (const source of [ownerPageSource, staffPageSource]) {
  assert.match(source, /<TransactionWorkspace/);
  assert.match(source, /<SalesPhotoEvidenceFlowDialog/);
  assert.doesNotMatch(source, /<SalesPhotoEvidencePostSalePrompt|<SalesPhotoEvidencePendingListDialog|<SalesPhotoEvidenceCapturePreviewDialog/);
}

const firstBackfillClose = addRevenueSource.indexOf('onClose();');
const firstBackfillResult = addRevenueSource.indexOf('if (onSalesPhotoEvidenceResult)');
assert.ok(firstBackfillClose > 0 && firstBackfillClose < firstBackfillResult);
assert.doesNotMatch(addRevenueSource, /toast\.success\(['"]✅ 收入補登成功/);
assert.match(manifestSource, /tsx tests\/sales-checkout-photo-evidence-uiux\.test\.ts/);

const workbench = read('components/markets/OperatingMarketWorkbench.tsx');
const globalCss = read('app/globals.css');
assert.match(workbench, /useVisibleViewportFrame\(420\)/);
assert.match(workbench, /ref=\{activeTransactionMode !== null \? viewportFrame : undefined\}/);
assert.match(workbench, /if \(!isTransactionProcessing\) setActiveTransactionMode\(null\)/);
assert.match(workbench, /disabled=\{isTransactionProcessing\}/);
assert.match(globalCss, /\.sales-workbench-frame\[data-viewport-compact="true"\] \.sales-checkout-action \{ position: static; \}/);
assert.match(quickAmountCheckout, /sales-checkout-action sticky bottom-0/);
assert.match(productSaleSource, /sales-checkout-action sticky bottom-0/);
assert.match(productSaleSource, /min-h-16 min-w-0 flex-wrap/);

assert.match(addRevenueSource, /useVisibleViewportFrame\(420\)/);
assert.match(addRevenueSource, /ref=\{viewportFrame\} className="sales-workbench-frame/);
assert.match(addRevenueSource, /sales-workbench-body min-h-0 min-w-0/);
assert.match(addRevenueSource, /safe-area-inset-bottom/);
for (const id of ['backfill-revenue','backfill-cost','backfill-deal-count','backfill-notes','backfill-full-notes']) {
  assert.ok(addRevenueSource.includes('id="' + id + '"'), id);
}
assert.match(addRevenueSource, /onClick=\{\(\) => setMode\('simple'\)\}\s+disabled=\{isSubmitting\}/);
assert.match(addRevenueSource, /onClick=\{\(\) => setMode\('full'\)\}\s+disabled=\{isSubmitting\}/);

const dailyLogSource = read('components/markets/DailyTransactionLog.tsx');
assert.match(dailyDealsSource, /useVisibleViewportFrame\(420\)/);
assert.match(dailyDealsSource, /sales-workbench-body min-h-0 min-w-0/);
assert.match(dailyLogSource, /if \(isDeleting\) return;\s*setShowDeleteConfirm\(false\)/);
assert.match(dailyLogSource, /<Dialog open=\{showDeleteConfirm\} onClose=\{requestCloseDelete\}/);
assert.match(dailyLogSource, /canDeleteDailyLogEntry\(allowDelete\) && showDeleteConfirm && isMounted && selectedLog/);
assert.match(dailyLogSource, /ownActorId: deleteActorId,\s*sameDayOnly: deleteSameDayOnly/);
const dealDetailSource = read('components/markets/DealDetailModal.tsx');
const interactionDetailSource = read('components/markets/InteractionDetailModal.tsx');
for (const source of [dealDetailSource, interactionDetailSource]) {
  assert.match(source, /useVisibleViewportFrame\(420\)/);
  assert.match(source, /sales-workbench-body min-h-0 min-w-0/);
  assert.match(source, /ref=\{isOpen \? viewportFrame : undefined\}/);
}
assert.match(dealDetailSource, /const requestClose = \(\) => \{ if \(!isDeleting\) onClose\(\); \}/);
assert.match(dealDetailSource, /onClick=\{requestClose\}\s+disabled=\{isDeleting\}/);
assert.match(dealDetailSource, /disabled=\{isDeleting\}\s+onClick=\{\(\) => onEdit\?\.\(deal\)\}/);
assert.match(dealDetailSource, /if \(!onDelete \|\| !window.confirm/);
assert.match(dealDetailSource, /!photoEvidence && expiredPhotoEvidence/);
assert.match(dealDetailSource, /<SalesPhotoEvidenceOwnerAlbumImage[\s\S]*evidenceId=\{photoEvidence.evidenceId\}[\s\S]*previewVariant=\{photoEvidence.previewVariant\}[\s\S]*fullVariant=\{photoEvidence.fullVariant\}/);
console.log('PASS sales checkout and photo evidence UI/UX contracts');
