'use client';

import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import type { BackfillAuthorization } from '@/lib/sales/live-sale-guard';
import { useVisibleViewportFrame } from '@/hooks/useVisibleViewportFrame';
import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { X, Calendar, AlertCircle } from 'lucide-react';
import { useProducts } from '@/lib/db/hooks';
import {
  recordDealWithOptionalSalesPhotoEvidence,
  type SalesPhotoEvidenceRuntimeContext,
  type SalesPhotoEvidenceRuntimeResultHandler,
} from '@/lib/sales/photo-evidence-runtime-enqueue';
import { formatCurrency, formatDate } from '@/lib/utils';
import { toast } from 'sonner';
import { useNavigationVisibilityLease } from '@/components/navigation/NavigationVisibilityLease';
import type { SalesPaymentMethod } from '@/lib/sales/payment-methods';
import type { Product } from '@/types/db';
import { PaymentMethodSelector } from '@/components/sales/PaymentMethodSelector';

interface AddRevenueDialogProps {
  actorId?: string;
  brandId?: string;
  canRecordDeal: boolean;
  isOpen: boolean;
  onClose: () => void;
  marketId: string;
  selectedDate: string;
  salesPhotoEvidenceContext?: Pick<
    SalesPhotoEvidenceRuntimeContext,
    'ownerId' | 'marketRequiresEvidence' | 'capturedByStaffId'
  >;
  onSalesPhotoEvidenceResult?: SalesPhotoEvidenceRuntimeResultHandler;
}

interface CartItem {
  product: Product;
  quantity: number;
  price: number;
}

type InputMode = 'simple' | 'full';

/**
 * 補登收入對話框
 * 
 * 支持兩種模式：
 * 1. 簡化輸入：直接輸入收入、成本、成交次數
 * 2. 完整輸入：選擇商品、數量、價格
 */
export function AddRevenueDialog({
  actorId,
  brandId,
  canRecordDeal,
  isOpen,
  onClose,
  marketId,
  selectedDate,
  salesPhotoEvidenceContext,
  onSalesPhotoEvidenceResult,
}: AddRevenueDialogProps) {
  const products = useProducts({ isActive: true });
  const [mode, setMode] = useState<InputMode>('simple');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const viewportFrame = useVisibleViewportFrame(420);
  useNavigationVisibilityLease(isOpen);
  const authorization = useRef<BackfillAuthorization | null>(null);
  useLayoutEffect(() => {
    if (!isOpen || !canRecordDeal || !actorId || !brandId || !marketId || !selectedDate) return;
    const grant: BackfillAuthorization = {
      scope: { userId: actorId, brandId, marketId, sessionDate: selectedDate },
      stillAuthorized: () => authorization.current === grant,
    };
    authorization.current = grant;
    return () => { authorization.current = null; };
  }, [isOpen, canRecordDeal, actorId, brandId, marketId, selectedDate]);

  function requireAuthorization() {
    const grant = authorization.current;
    if (!grant) throw new Error('sale-context-changed');
    return grant;
  }
  
  // 簡化模式狀態
  const [revenue, setRevenue] = useState('');
  const [cost, setCost] = useState('');
  const [dealCount, setDealCount] = useState('1');
  const [simpleNotes, setSimpleNotes] = useState('');
  
  // 完整模式狀態
  const [cart, setCart] = useState<CartItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<SalesPaymentMethod>('cash');
  const [fullNotes, setFullNotes] = useState('');

  // 處理對話框開啟/關閉
  useEffect(() => {
    if (isOpen) {
      // 重置狀態
      setMode('simple');
      setRevenue('');
      setCost('');
      setDealCount('1');
      setSimpleNotes('');
      setCart([]);
      setPaymentMethod('cash');
      setFullNotes('');
    }
  }, [isOpen]);

  // 計算利潤（簡化模式）
  const calculatedProfit = (parseFloat(revenue) || 0) - (parseFloat(cost) || 0);

  const createSalesPhotoEvidenceRuntimeContext = (): SalesPhotoEvidenceRuntimeContext | undefined => {
    if (!salesPhotoEvidenceContext) return undefined;

    const submittedAt = new Date().toISOString();
    return {
      ...salesPhotoEvidenceContext,
      marketId,
      saleCompletedAt: submittedAt,
      now: submittedAt,
    };
  };
  
  // 提交簡化模式
  const handleSimpleSubmit = async () => {
    const revenueNum = parseFloat(revenue);
    const costNum = parseFloat(cost) || 0;
    const dealCountNum = parseInt(dealCount) || 1;
    
    if (!revenueNum || revenueNum <= 0) {
      toast.error('請輸入有效的收入金額');
      return;
    }
    
    if (dealCountNum <= 0) {
      toast.error('成交次數必須大於 0');
      return;
    }
    
    setIsSubmitting(true);
    
    let result;
    try {
      result = await recordDealWithOptionalSalesPhotoEvidence({
        marketId,
        isBackfill: true,
        isManualEntry: true,
        manualRevenue: revenueNum,
        manualCost: costNum,
        manualDealCount: dealCountNum,
        items: [], // 簡化模式不需要商品
        totalAmount: revenueNum,
        paymentMethod, // 預設現金，亦可使用表單選擇的付款方式
        notes: simpleNotes || `補登收入 - ${formatDate(selectedDate)}`,
      }, selectedDate, { backfill: requireAuthorization(), evidenceContext: createSalesPhotoEvidenceRuntimeContext() });
    } catch (error) {
      console.error('補登收入失敗：', error);
      toast.error('補登失敗，請稍後再試');
      setIsSubmitting(false);
      return;
    }

    window.dispatchEvent(new CustomEvent('deal-closed', {
      detail: { marketId, date: selectedDate, amount: revenueNum },
    }));
    onClose();

    try {
      if (onSalesPhotoEvidenceResult) await onSalesPhotoEvidenceResult(result);
      else toast.success('收入補登成功', { description: `已記錄到 ${formatDate(selectedDate)}` });
    } catch (error) {
      console.error('開啟補登照片流程失敗：', error);
      toast.warning('補登已完成，照片可從待補照片處理');
    } finally {
      setIsSubmitting(false);
    }
  };
  
  // 完整模式：添加商品到購物車
  const addToCart = (product: Product) => {
    const existingItem = cart.find(item => item.product.id === product.id);
    
    if (existingItem) {
      setCart(cart.map(item =>
        item.product.id === product.id
          ? { ...item, quantity: item.quantity + 1 }
          : item
      ));
    } else {
      setCart([...cart, { product, quantity: 1, price: product.price }]);
    }
  };

  // 完整模式：更新數量
  const updateQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      setCart(cart.filter(item => item.product.id !== productId));
    } else {
      setCart(cart.map(item =>
        item.product.id === productId
          ? { ...item, quantity }
          : item
      ));
    }
  };

  // 完整模式：更新價格
  const updatePrice = (productId: string, price: number) => {
    setCart(cart.map(item =>
      item.product.id === productId
        ? { ...item, price }
        : item
    ));
  };

  // 完整模式：計算總金額
  const totalAmount = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  // 提交完整模式
  const handleFullSubmit = async () => {
    if (cart.length === 0) {
      toast.error('請至少添加一個商品');
      return;
    }

    setIsSubmitting(true);

    let result;
    try {
      result = await recordDealWithOptionalSalesPhotoEvidence({
        marketId,
        isBackfill: true,
        isManualEntry: false,
        items: cart.map(item => ({
          productId: item.product.id!,
          quantity: item.quantity,
          price: item.price,
        })),
        totalAmount,
        paymentMethod,
        notes: fullNotes || `補登收入 - ${formatDate(selectedDate)}`,
      }, selectedDate, { backfill: requireAuthorization(), evidenceContext: createSalesPhotoEvidenceRuntimeContext() });
    } catch (error) {
      console.error('補登收入失敗：', error);
      toast.error('補登失敗，請稍後再試');
      setIsSubmitting(false);
      return;
    }

    window.dispatchEvent(new CustomEvent('deal-closed', {
      detail: { marketId, date: selectedDate, amount: totalAmount },
    }));
    onClose();

    try {
      if (onSalesPhotoEvidenceResult) await onSalesPhotoEvidenceResult(result);
      else toast.success('收入補登成功', { description: `已記錄到 ${formatDate(selectedDate)}` });
    } catch (error) {
      console.error('開啟補登照片流程失敗：', error);
      toast.warning('補登已完成，照片可從待補照片處理');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <Dialog open={isOpen} onClose={() => { if (!isSubmitting) onClose(); }} className="relative z-[1000]">
      {/* 背景遮罩 - 確保覆蓋全螢幕 */}
      <div 
        className="fixed inset-0 bg-black/50 transition-opacity"
        aria-hidden="true"
      />
      
      {/* 對話框容器 - 強制鎖定螢幕正中央 */}
      <div ref={viewportFrame} className="sales-workbench-frame fixed inset-0 overflow-y-auto sm:p-4">
        <div className="sales-workbench-position flex min-h-full items-end justify-center sm:items-center">
        <DialogPanel
          className="sales-workbench-panel bg-white rounded-t-[2rem] sm:rounded-[2rem] w-full min-w-0 sm:max-w-2xl max-h-[90dvh] overflow-hidden flex flex-col"
        >
          {/* Header */}
          <div className="shrink-0 bg-gradient-to-br from-primary to-secondary p-4 sm:p-6">
            <div className="flex min-w-0 items-center justify-between gap-2 mb-4">
              <div>
                <DialogTitle className="text-xl font-medium text-white">補登收入</DialogTitle>
                <p className="text-white/80 text-sm mt-1 flex items-center gap-1">
                  <Calendar className="w-4 h-4" />
                  {formatDate(selectedDate)}
                </p>
              </div>
              <button
                data-dialog-dismiss=""
                onClick={onClose}
                disabled={isSubmitting}
                className="flex h-11 w-11 shrink-0 items-center justify-center text-white/80 hover:text-white transition-colors"
                aria-label="關閉補登收入視窗"
              >
                <X className="w-6 h-6" />
              </button>
            </div>
            
            {/* 模式切換 */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMode('simple')}
                disabled={isSubmitting}
                aria-pressed={mode === 'simple'}
                className={`min-h-11 min-w-0 flex-1 py-2 px-2 sm:px-4 rounded-xl font-medium transition-all ${
                  mode === 'simple'
                    ? 'bg-white text-primary shadow-lg'
                    : 'bg-white/20 text-white hover:bg-white/30'
                }`}
              >
                簡化輸入
              </button>
              <button
                type="button"
                onClick={() => setMode('full')}
                disabled={isSubmitting}
                aria-pressed={mode === 'full'}
                className={`min-h-11 min-w-0 flex-1 py-2 px-2 sm:px-4 rounded-xl font-medium transition-all ${
                  mode === 'full'
                    ? 'bg-white text-primary shadow-lg'
                    : 'bg-white/20 text-white hover:bg-white/30'
                }`}
              >
                完整輸入
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="sales-workbench-body min-h-0 min-w-0 flex-1 overflow-y-auto p-4 sm:p-6" data-local-draft="">
            {/* 簡化模式 */}
            {mode === 'simple' && (
              <div className="space-y-4">
                {/* 收入金額 */}
                <div>
                  <label htmlFor="backfill-revenue" className="block text-sm font-medium text-foreground mb-2">
                    收入金額 <span className="text-danger">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="backfill-revenue"
                      type="number"
                      inputMode="decimal"
                      disabled={isSubmitting}
                      value={revenue}
                      onChange={(e) => setRevenue(e.target.value)}
                      placeholder="請輸入收入金額"
                      className="w-full min-w-0 max-w-full border-2 border-soft-green rounded-xl px-4 py-3 pr-12 text-lg focus:border-primary focus:outline-none"
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground">
                      元
                    </span>
                  </div>
                </div>

                <PaymentMethodSelector
                  value={paymentMethod}
                  onChange={setPaymentMethod}
                  disabled={isSubmitting}
                />

                {/* 成本金額 */}
                <div>
                  <label htmlFor="backfill-cost" className="block text-sm font-medium text-foreground mb-2">
                    成本金額（可選）
                  </label>
                  <div className="relative">
                    <input
                      id="backfill-cost"
                      type="number"
                      inputMode="decimal"
                      disabled={isSubmitting}
                      value={cost}
                      onChange={(e) => setCost(e.target.value)}
                      placeholder="請輸入成本金額"
                      className="w-full min-w-0 max-w-full border-2 border-soft-green rounded-xl px-4 py-3 pr-12 text-lg focus:border-primary focus:outline-none"
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground">
                      元
                    </span>
                  </div>
                  {revenue && (
                    <div className="mt-2 text-sm text-muted-foreground">
                      → 銷售利潤：
                      <span className={`font-medium ml-1 ${
                        calculatedProfit >= 0 ? 'text-primary' : 'text-danger'
                      }`}>
                        {formatCurrency(calculatedProfit)}
                      </span>
                      <p className="mt-1 text-xs">尚未扣除整場攤位費與設備租金。</p>
                    </div>
                  )}
                </div>

                {/* 成交次數 */}
                <div>
                  <label htmlFor="backfill-deal-count" className="block text-sm font-medium text-foreground mb-2">
                    成交次數 <span className="text-danger">*</span>
                  </label>
                  <div className="relative">
                    <input
                      id="backfill-deal-count"
                      type="number"
                      inputMode="numeric"
                      disabled={isSubmitting}
                      value={dealCount}
                      onChange={(e) => setDealCount(e.target.value)}
                      min="1"
                      className="w-full min-w-0 max-w-full border-2 border-soft-green rounded-xl px-4 py-3 pr-12 text-lg focus:border-primary focus:outline-none"
                    />
                    <span className="absolute right-4 top-1/2 -translate-y-1/2 text-muted-foreground">
                      筆
                    </span>
                  </div>
                </div>

                {/* 備註 */}
                <div>
                  <label htmlFor="backfill-notes" className="block text-sm font-medium text-foreground mb-2">
                    備註（可選）
                  </label>
                  <textarea
                    id="backfill-notes"
                    disabled={isSubmitting}
                    value={simpleNotes}
                    onChange={(e) => setSimpleNotes(e.target.value)}
                    placeholder="輸入備註..."
                    className="w-full min-w-0 max-w-full border-2 border-soft-green rounded-xl px-4 py-3 text-base resize-y focus:border-primary focus:outline-none"
                    rows={3}
                  />
                </div>

                {/* 提示 */}
                <div className="bg-soft-yellow border border-secondary/20 rounded-xl p-4 flex gap-3">
                  <AlertCircle className="w-5 h-5 text-secondary flex-shrink-0 mt-0.5" />
                  <div className="text-sm text-foreground">
                    <p className="font-semibold mb-1">💡 提示：</p>
                    <p>補登收入不會扣除商品庫存，僅用於記錄遺漏的收入資料。</p>
                  </div>
                </div>
              </div>
            )}
            {/* 完整模式 */}
            {mode === 'full' && (
              <div className="space-y-6">
                {/* 商品選擇 */}
                <div>
                  <h3 className="text-sm font-medium text-foreground mb-3">選擇商品</h3>
                  <div className="grid min-w-0 grid-cols-2 sm:grid-cols-3 gap-3">
                    {products?.map((product) => (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => addToCart(product)}
                        disabled={isSubmitting}
                        className="min-h-11 min-w-0 bg-neutral-alt hover:bg-soft-green rounded-xl p-3 text-left transition-colors"
                      >
                        <div className="break-words [overflow-wrap:anywhere] text-sm font-medium text-foreground mb-1">
                          {product.name}
                        </div>
                        <div className="break-words [overflow-wrap:anywhere] text-xs text-primary">
                          {formatCurrency(product.price)}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 購物車 */}
                {cart.length > 0 && (
                  <div>
                    <h3 className="text-sm font-medium text-foreground mb-3">購物車</h3>
                    <div className="space-y-3">
                      {cart.map((item) => (
                        <div
                          key={item.product.id}
                          className="bg-white border-2 border-soft-green rounded-xl p-4"
                        >
                          <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 mb-3">
                            <div className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] font-medium text-foreground">
                              {item.product.name}
                            </div>
                            <button
                              type="button"
                              aria-label={`移除${item.product.name}`}
                              onClick={() => updateQuantity(item.product.id!, 0)}
                                  disabled={isSubmitting}
                              className="min-h-11 px-2 text-danger text-sm hover:underline"
                            >
                              移除
                            </button>
                          </div>
                          
                          <div className="grid min-w-0 gap-3 sm:grid-cols-2">
                            {/* 數量 */}
                            <div>
                              <label htmlFor={`backfill-quantity-${item.product.id}`} className="text-xs text-muted-foreground mb-1 block">數量</label>
                              <div className="flex min-w-0 items-center gap-2">
                                <button
                                  type="button"
                                  aria-label={`減少${item.product.name}數量`}
                                  onClick={() => updateQuantity(item.product.id!, item.quantity - 1)}
                                  disabled={isSubmitting}
                                  className="w-11 h-11 shrink-0 rounded-lg bg-neutral-alt hover:bg-soft-green flex items-center justify-center"
                                >
                                  -
                                </button>
                                <input
                                  id={`backfill-quantity-${item.product.id}`}
                                  aria-label={`${item.product.name}數量`}
                                  type="number"
                                  inputMode="numeric"
                                  disabled={isSubmitting}
                                  value={item.quantity}
                                  onChange={(e) => updateQuantity(item.product.id!, parseInt(e.target.value) || 0)}
                                  className="min-h-11 min-w-0 w-16 flex-1 max-w-full text-base text-center border-2 border-soft-green rounded-lg px-2 py-1"
                                />
                                <button
                                  type="button"
                                  aria-label={`增加${item.product.name}數量`}
                                  onClick={() => updateQuantity(item.product.id!, item.quantity + 1)}
                                  disabled={isSubmitting}
                                  className="w-11 h-11 shrink-0 rounded-lg bg-neutral-alt hover:bg-soft-green flex items-center justify-center"
                                >
                                  +
                                </button>
                              </div>
                            </div>
                            
                            {/* 單價 */}
                            <div>
                              <label htmlFor={`backfill-price-${item.product.id}`} className="text-xs text-muted-foreground mb-1 block">單價</label>
                              <input
                                id={`backfill-price-${item.product.id}`}
                                aria-label={`${item.product.name}單價`}
                                type="number"
                                  inputMode="decimal"
                                  disabled={isSubmitting}
                                value={item.price}
                                onChange={(e) => updatePrice(item.product.id!, parseFloat(e.target.value) || 0)}
                                className="min-h-11 min-w-0 max-w-full w-full text-base border-2 border-soft-green rounded-lg px-3 py-1"
                              />
                            </div>
                          </div>
                          
                          <div className="mt-3 pt-3 border-t border-soft-green text-right">
                            <span className="text-sm text-muted-foreground">小計：</span>
                            <span className="break-words [overflow-wrap:anywhere] text-lg font-medium text-primary ml-2">
                              {formatCurrency(item.price * item.quantity)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* 支付方式 */}
                {cart.length > 0 && (
                  <div>
                    <h3 className="text-sm font-medium text-foreground mb-3">支付方式</h3>
                    <PaymentMethodSelector
                      value={paymentMethod}
                      onChange={setPaymentMethod}
                      disabled={isSubmitting}
                    />
                  </div>
                )}

                {/* 備註 */}
                {cart.length > 0 && (
                  <div>
                    <label htmlFor="backfill-full-notes" className="block text-sm font-medium text-foreground mb-3">備註（可選）</label>
                    <textarea
                      id="backfill-full-notes"
                    disabled={isSubmitting}
                      value={fullNotes}
                      onChange={(e) => setFullNotes(e.target.value)}
                      placeholder="輸入備註..."
                      className="w-full min-w-0 max-w-full border-2 border-soft-green rounded-xl px-4 py-3 text-base resize-y focus:border-primary focus:outline-none"
                      rows={3}
                    />
                  </div>
                )}

                {/* 提示 */}
                <div className="bg-soft-yellow border border-secondary/20 rounded-xl p-4 flex gap-3">
                  <AlertCircle className="w-5 h-5 text-secondary flex-shrink-0 mt-0.5" />
                  <div className="text-sm text-foreground">
                    <p className="font-semibold mb-1">💡 提示：</p>
                    <p>補登收入不會扣除商品庫存，僅用於記錄遺漏的收入資料。</p>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
            <div className="shrink-0 border-t border-soft-green p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-6 sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]">
              {mode === 'simple' ? (
                <>
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 mb-4">
                    <span className="text-muted-foreground">收入金額</span>
                    <span className="min-w-0 break-words [overflow-wrap:anywhere] text-2xl font-bold text-primary">
                      {formatCurrency(parseFloat(revenue) || 0)}
                    </span>
                  </div>
                  
                  <button
                    onClick={handleSimpleSubmit}
                    disabled={!canRecordDeal || isSubmitting || !revenue || Number(revenue) <= 0}
                    className="w-full bg-primary text-white py-4 rounded-2xl hover:bg-primary/85 transition-colors disabled:opacity-50 font-medium"
                  >
                    {isSubmitting ? '處理中...' : '確認補登'}
                  </button>
                </>
              ) : (
                <>
                  <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 mb-4">
                    <span className="text-muted-foreground">總金額</span>
                    <span className="min-w-0 break-words [overflow-wrap:anywhere] text-2xl font-bold text-primary">
                      {formatCurrency(totalAmount)}
                    </span>
                  </div>
                  
                  <button
                    onClick={handleFullSubmit}
                    disabled={!canRecordDeal || isSubmitting || cart.length === 0}
                    className="w-full bg-primary text-white py-4 rounded-2xl hover:bg-primary/85 transition-colors disabled:opacity-50 font-medium"
                  >
                    {isSubmitting ? '處理中...' : '確認補登'}
                  </button>
                </>
              )}
            </div>
        </DialogPanel>
        </div>
      </div>
    </Dialog>
  );
}
