'use client';

import { Ban, CheckCircle2, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

import { ProductCoverPhotoField } from '@/components/products/ProductCoverPhotoField';
import { ProductFormFields } from '@/components/products/ProductFormFields';
import { AppDialog } from '@/components/ui/AppDialog';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { deleteProduct, updateProduct } from '@/lib/db/hooks';
import type { PreparedProductCoverPhoto } from '@/lib/products/product-cover-photo-model';
import { uploadOrQueueProductCoverPhoto } from '@/lib/products/product-cover-photo-pending';
import {
  createProductFormValues,
  changedProductFormUpdates,
  getFirstProductFormError,
  validateProductForm,
  type ProductFormErrors,
  type ProductFormValues,
} from '@/lib/products/product-form';
import type { Product } from '@/types/db';
import { RoleFreshnessError } from '@/lib/permissions/role-freshness';

interface EditProductFormProps {
  canSubmit: boolean;
  product: Product;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  onDeleted?: () => void;
  mode?: 'owner' | 'manager';
  onRefreshRole?: () => void;
  isRefreshingRole?: boolean;
}

const FORM_ID = 'edit-product-form';
const FIELD_PREFIX = 'edit-product';

export function EditProductForm({
  canSubmit,
  product,
  isOpen,
  onClose,
  onSuccess,
  onDeleted,
  mode = 'owner',
  onRefreshRole,
  isRefreshingRole = false,
}: EditProductFormProps) {
  const isManagerMode = mode === 'manager';
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showStatusConfirm, setShowStatusConfirm] = useState(false);
  const [showZeroStockConfirm, setShowZeroStockConfirm] = useState(false);
  const [formData, setFormData] = useState<ProductFormValues>(() => createProductFormValues(product));
  const [errors, setErrors] = useState<ProductFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [roleRefreshRequired, setRoleRefreshRequired] = useState(false);
  const [coverPhoto, setCoverPhoto] = useState<PreparedProductCoverPhoto | null>(null);
  const initializedFor = useRef<string | null>(null);
  const initialValues = useRef(createProductFormValues(product));

  useEffect(() => {
    if (!isOpen) { initializedFor.current = null; return; }
    const key = product.id ?? 'local-product';
    // Sync/role refresh may replace the same record object while editing.
    // Initialize once per open product, rather than discarding the draft.
    if (initializedFor.current === key) return;
    initializedFor.current = key;
    initialValues.current = createProductFormValues(product);
    setFormData(createProductFormValues(product));
    setErrors({});
    setSubmitError(null);
    setRoleRefreshRequired(false);
    setCoverPhoto(null);
  }, [product, isOpen]);

  const handleChange = <Field extends keyof ProductFormValues>(
    field: Field,
    value: ProductFormValues[Field],
  ) => {
    setFormData(previous => ({ ...previous, [field]: value }));
    setErrors(previous => {
      if (!(field in previous)) return previous;
      const next = { ...previous };
      delete next[field as keyof ProductFormErrors];
      return next;
    });
    setSubmitError(null);
  };

  const focusFirstError = (nextErrors: ProductFormErrors) => {
    const firstError = getFirstProductFormError(nextErrors);
    if (!firstError) return;
    window.requestAnimationFrame(() => {
      document.getElementById(`${FIELD_PREFIX}-${firstError}`)?.focus();
    });
  };

  const updateValidatedProduct = async () => {
    if (!canSubmit || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const managerUpdates: Partial<Product> = {
        price: formData.price,
        stock: formData.unlimitedStock ? 0 : formData.stock,
        unlimitedStock: formData.unlimitedStock,
        description: formData.description.trim(),
        isActive: formData.isActive,
      };
      const ownerUpdates: Partial<Product> = {
        name: formData.name.trim(),
        category: formData.category,
        price: formData.price,
        cost: formData.cost,
        stock: formData.unlimitedStock ? 0 : formData.stock,
        unlimitedStock: formData.unlimitedStock,
        description: formData.description.trim(),
        isActive: formData.isActive,
      };

      const selectedUpdates = isManagerMode ? managerUpdates : ownerUpdates;
      const updates = changedProductFormUpdates(initialValues.current, formData, selectedUpdates);
      if (Object.keys(updates).length > 0) await updateProduct(product.id!, updates);
      if (coverPhoto) {
        const outcome = await uploadOrQueueProductCoverPhoto(product.id!, coverPhoto);
        if (outcome === 'queued') {
          toast.info('商品資料已更新；照片已保留，待連線恢復後可再次上傳。');
        }
      }
      setCoverPhoto(null);
      setShowZeroStockConfirm(false);
      onClose();
      onSuccess?.();
    } catch (error) {
      console.error('更新商品失敗：', error);
      setRoleRefreshRequired(error instanceof RoleFreshnessError);
      setSubmitError(error instanceof RoleFreshnessError
        ? '員工權限需要重新確認，確認完成後請再儲存變更。'
        : '變更尚未儲存，請確認連線後再試一次。');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit || isSubmitting) return;
    const nextErrors = validateProductForm(formData, { requireIdentity: !isManagerMode });
    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors);
      return;
    }

    if (!formData.unlimitedStock && formData.stock === 0) {
      setShowZeroStockConfirm(true);
      return;
    }

    void updateValidatedProduct();
  };

  const handleToggleActive = async () => {
    if (!canSubmit || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const nextActive = !formData.isActive;
      await updateProduct(product.id!, { isActive: nextActive });
      setFormData(previous => ({ ...previous, isActive: nextActive }));
      setShowStatusConfirm(false);
      onSuccess?.();
    } catch (error) {
      console.error('更新商品狀態失敗：', error);
      setSubmitError('商品狀態尚未更新，請稍後再試。');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!canSubmit || isSubmitting || isManagerMode) return;
    try {
      await deleteProduct(product.id!);
      setShowDeleteConfirm(false);
      onClose();
      onDeleted?.();
    } catch (error) {
      console.error('刪除商品失敗：', error);
      setSubmitError('商品尚未刪除，請稍後再試。');
      throw error;
    }
  };

  const handleClose = () => {
    if (isSubmitting) return;
    setSubmitError(null);
    onClose();
  };

  return (
    <>
      <AppDialog
        open={isOpen}
        onClose={handleClose}
        title="編輯商品"
        fitVisibleViewport
        size="lg"
        dismissible={!isSubmitting}
        footer={(
          <>
            <Button variant="secondary" onClick={handleClose} disabled={isSubmitting} data-dialog-dismiss="">
              取消
            </Button>
            <Button type="submit" form={FORM_ID} isLoading={isSubmitting} disabled={!canSubmit}>
              {canSubmit ? '儲存變更' : '確認權限中…'}
            </Button>
          </>
        )}
      >
        <form id={FORM_ID} onSubmit={handleSubmit} noValidate data-local-draft="">
          <ProductFormFields
            idPrefix={FIELD_PREFIX}
            values={formData}
            errors={errors}
            mode={mode}
            onChange={handleChange}
            disabled={isSubmitting}
          />
          <ProductCoverPhotoField
              productId={product.id}
              productName={formData.name || product.name}
              value={coverPhoto}
              onChange={setCoverPhoto}
              disabled={isSubmitting || !canSubmit}
              onDeleted={onSuccess}
          />

          <section className="mt-6 space-y-3 border-t border-primary/10 pt-5" aria-labelledby="product-management-heading">
            <h3 id="product-management-heading" className="text-sm font-medium text-foreground">
              商品狀態
            </h3>
            <Button
              variant="secondary"
              className="w-full"
              onClick={() => formData.isActive ? setShowStatusConfirm(true) : void handleToggleActive()}
              disabled={isSubmitting || !canSubmit}
              leadingIcon={formData.isActive
                ? <Ban className="h-4 w-4" aria-hidden="true" />
                : <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
            >
              {formData.isActive ? '停用商品' : '啟用商品'}
            </Button>

            {!isManagerMode && (
              <Button
                variant="ghost"
                className="w-full text-danger hover:bg-status-danger-bg"
                onClick={() => setShowDeleteConfirm(true)}
                disabled={isSubmitting || !canSubmit}
                leadingIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
              >
                刪除商品
              </Button>
            )}
          </section>

          {submitError && (
            <div className="mt-5 rounded-control border border-status-danger-border bg-status-danger-bg p-3 text-sm text-status-danger-text">
              <p role="alert">{submitError}</p>
              {roleRefreshRequired && onRefreshRole && (
                <Button type="button" variant="secondary" className="mt-2 min-h-11" onClick={onRefreshRole} disabled={isRefreshingRole || isSubmitting}>
                  {isRefreshingRole ? '確認權限中…' : '重新確認權限'}
                </Button>
              )}
            </div>
          )}
        </form>
      </AppDialog>

      <ConfirmDialog
        fitVisibleViewport
        open={showZeroStockConfirm && canSubmit}
        onClose={() => setShowZeroStockConfirm(false)}
        onConfirm={updateValidatedProduct}
        title="儲存為零庫存？"
        description="儲存後商品會顯示為已售完，仍可稍後補上庫存。"
        confirmLabel="仍要儲存"
      />

      <ConfirmDialog
        fitVisibleViewport
        open={showStatusConfirm && canSubmit}
        onClose={() => setShowStatusConfirm(false)}
        onConfirm={handleToggleActive}
        title="停用這項商品？"
        description="停用後將不再出現於可銷售商品中，之後仍可重新啟用。"
        confirmLabel="停用商品"
      />

      <ConfirmDialog
        fitVisibleViewport
        open={showDeleteConfirm && canSubmit}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={handleDelete}
        title="確認刪除商品？"
        description="刪除後商品將無法繼續販售，此操作無法復原。"
        confirmLabel="刪除商品"
        tone="danger"
      />
    </>
  );
}
