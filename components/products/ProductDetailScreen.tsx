'use client';

import { useEffect, useRef, useState } from 'react';
import { useSubscriptionExperience } from '@/components/subscription/SubscriptionExperienceProvider';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { buildProductManagementHref, resolveProductMarketReturn } from '@/lib/navigation/market-product-return';
import { resolveReportEntityReturn } from '@/lib/reporting/settlement-report-navigation';
import {
  ArrowLeft,
  BookOpen,
  Cookie,
  Gem,
  Hand,
  MoreHorizontal,
  Package,
  Palette,
  Shirt,
  TrendingUp,
  AlertCircle,
  Edit,
  type LucideIcon,
} from 'lucide-react';
import { useProduct } from '@/lib/db/hooks';
import { initializeDatabaseSafely, type DatabaseInitResult } from '@/lib/db';
import { formatCurrency } from '@/lib/utils';
import { toast } from 'sonner';
import { NavigationVisibilityLease } from '@/components/navigation/NavigationVisibilityLease';
import { DetailPageSkeleton } from '@/components/ui/DetailPageSkeleton';
import { ProductCoverPhotoImage } from '@/components/products/ProductCoverPhotoImage';
import { getProductDetail } from '@/lib/products/detail-service';
import { useRoleContext } from '@/lib/role-context';
import { useAuth } from '@/lib/supabase/auth-context';
import { canReadCachedEntity } from '@/lib/permissions/cached-entity-access';
import { RetainedDataAccessNotice } from '@/components/common/RetainedDataAccessNotice';
import { deriveRoleCapabilities, hasCapability } from '@/lib/permissions/role-capabilities';
import type { Product, ProductCategory } from '@/types/db';

const EditProductForm = dynamic(() =>
  import('@/components/products/EditProductForm').then(module => module.EditProductForm)
);

interface ProductDetailScreenProps {
  productId: string;
}

export function ProductDetailScreen({ productId }: ProductDetailScreenProps) {
  const { user } = useAuth();
  const { userRole, roleRefreshState } = useRoleContext();
  const { canRecord, isLoading } = useSubscriptionExperience();
  const scope = JSON.stringify([user?.id, userRole.ownerId, userRole.staffRole, userRole.isStaff, productId]);
  const opened = useRef<string | null>(null);
  const ready = roleRefreshState.isAuthorizationFresh && (userRole.isStaff || (canRecord && !isLoading));
  useEffect(() => {
    if (ready) opened.current = scope;
    else if (scope !== opened.current || !roleRefreshState.shouldMountProtectedChildren) opened.current = null;
  }, [scope, ready, roleRefreshState.shouldMountProtectedChildren]);
  if (!ready && (userRole.isStaff || !roleRefreshState.shouldMountProtectedChildren || opened.current !== scope)) {
    return <DetailPageSkeleton stats={2} sections={2} />;
  }
  return <ScopedProductDetail key={scope} productId={productId} paused={!ready} />;
}

function ScopedProductDetail({ productId, paused }: ProductDetailScreenProps & { paused: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const reportReturn = resolveReportEntityReturn(params);
  const origin = { fromMarket: params.get('fromMarket'), marketReturnTo: params.get('marketReturnTo') };
  const productListHref = reportReturn?.href ?? buildProductManagementHref(origin);
  const productBackLabel = reportReturn?.label ?? '返回商品列表';
  const marketReturn = resolveProductMarketReturn(origin);
  const liveProduct = useProduct(paused ? undefined : productId);
  const [directLocalProduct, setDirectLocalProduct] = useState<Product | undefined>(undefined);
  const [localProductLookupComplete, setLocalProductLookupComplete] = useState(false);
  const [editTarget, setEditTarget] = useState<Product>();
  const candidateProduct = paused ? editTarget : liveProduct ?? directLocalProduct;
  const { user } = useAuth();
  const [dbStatus, setDbStatus] = useState<DatabaseInitResult | null>(null);
  const showEditForm = !!editTarget;
  const [coverPhotoRevision, setCoverPhotoRevision] = useState(0);
  const {
    isStaff,
    isOwner,
    userRole,
    canViewSensitiveData,
    roleRefreshState,
    refreshRole,
    isLoading: isRoleLoading,
  } = useRoleContext();
  const cacheAccessDenied = Boolean(candidateProduct && !canReadCachedEntity(candidateProduct, user?.id, userRole));
  const product = cacheAccessDenied ? undefined : candidateProduct;
  const roleCapabilities = deriveRoleCapabilities({
    isOwner,
    staffRole: userRole.staffRole,
  });
  const canEditProductBasic =
    !isRoleLoading && hasCapability(roleCapabilities, 'canEditProductBasic');
  const canShowSensitiveProductData = !isRoleLoading && canViewSensitiveData;
  const canShowOperationalData = roleRefreshState.isAuthorizationFresh && roleRefreshState.syncInfoLevel >= 2;
  const canEditProductActions = isOwner || canEditProductBasic;

  // 初始化資料庫（使用安全初始化）
  useEffect(() => {
    if (isRoleLoading) return;

    setDbStatus(null);
    initializeDatabaseSafely({
      profile: isStaff ? 'staff_scoped' : 'owner_full',
      identity: user?.id
        ? {
            userId: user.id,
            ownerId: isStaff ? (userRole.ownerId ?? '') : user.id,
            profile: isStaff ? 'staff_scoped' : 'owner_full',
          }
        : undefined,
    })
      .then((result) => setDbStatus(result))
      .catch((error) => {
        console.error('資料庫初始化失敗：', error);
        setDbStatus({
          ok: false,
          error: error instanceof Error ? error : new Error(String(error)),
          recoverable: true,
        });
      });
  }, [isRoleLoading, isStaff, user?.id, userRole.ownerId]);
  useEffect(() => {
    let cancelled = false;

    setDirectLocalProduct(undefined);
    setLocalProductLookupComplete(false);

    if (dbStatus === null) {
      return () => {
        cancelled = true;
      };
    }

    if (dbStatus.ok === false) {
      setLocalProductLookupComplete(true);
      return () => {
        cancelled = true;
      };
    }

    if (!productId) {
      setLocalProductLookupComplete(true);
      return () => {
        cancelled = true;
      };
    }

    getProductDetail(productId)
      .then((productData) => {
        if (!cancelled) {
          setDirectLocalProduct(productData);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          console.error('Local product lookup failed:', error);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLocalProductLookupComplete(true);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [productId, dbStatus]);

  // 分類樣式
  const getCategoryStyle = (category: ProductCategory): {
    bg: string;
    text: string;
    icon: LucideIcon;
  } => {
    const styles: Record<ProductCategory, { bg: string; text: string; icon: LucideIcon }> = {
      handmade: { bg: 'bg-soft-pink', text: '手作', icon: Hand },
      food: { bg: 'bg-soft-yellow', text: '食品', icon: Cookie },
      accessory: { bg: 'bg-soft-green', text: '飾品', icon: Gem },
      clothing: { bg: 'bg-cat-clothing', text: '服飾', icon: Shirt },
      art: { bg: 'bg-cat-art', text: '藝術品', icon: Palette },
      stationery: { bg: 'bg-cat-stationery', text: '文具', icon: BookOpen },
      other: { bg: 'bg-cat-other', text: '其他', icon: MoreHorizontal },
    };
    return styles[category] || styles.other;
  };

  // 處理編輯成功
  const handleEditSuccess = () => {
    toast.success('商品已更新');
    setCoverPhotoRevision(previous => previous + 1);
  };

  // 處理打開編輯表單
  const handleOpenEditForm = () => {
    if (dbStatus?.ok === false || !canEditProductActions) return;
    if (!paused && product) setEditTarget(product);
  };

  // 處理關閉編輯表單
  const handleCloseEditForm = () => {
    setEditTarget(undefined);
  };

  const handleProductDeleted = () => {
    toast.success('商品已刪除');
    setEditTarget(undefined);
    router.replace(productListHref);
  };

  // 載入中（初始化中）
  if (isRoleLoading || dbStatus === null || !localProductLookupComplete || (paused && !editTarget)) {
    return <DetailPageSkeleton stats={2} sections={2} />;
  }

  if (cacheAccessDenied) {
    return <RetainedDataAccessNotice href={productListHref} returnLabel={productBackLabel} />;
  }

  // DB 不健康
  if (dbStatus.ok === false) {
    return (
      <div className="min-h-screen bg-background">
        <div className="japanese-gradient-header rounded-b-[2rem] px-6 pb-8 pt-12">
          <div className="max-w-lg mx-auto">
            <button
              onClick={() => router.push(productListHref)}
              aria-label={productBackLabel}
              className="mb-4 flex min-h-11 items-center gap-2 rounded-control px-2 text-white transition-colors hover:bg-primary-hover hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <ArrowLeft className="w-5 h-5" />
              <span>{reportReturn ? productBackLabel : '返回'}</span>
            </button>
            <h1 className="text-2xl font-medium text-white">
              資料庫異常
            </h1>
          </div>
        </div>

        <div className="max-w-lg mx-auto px-6 -mt-4 pb-6">
          <div className="bg-white rounded-[1.5rem] p-8 shadow-lg shadow-secondary/10 text-center space-y-4">
            <div className="w-16 h-16 bg-amber-100 rounded-full flex items-center justify-center mx-auto">
              <AlertCircle className="w-8 h-8 text-amber-600" />
            </div>
            <h2 className="text-lg font-medium text-foreground">
              本機資料庫無法正常存取
            </h2>
            <p className="text-muted-foreground text-sm leading-relaxed">
              系統無法讀取本地資料庫，可能因瀏覽器儲存空間不足、隱私模式，或資料庫結構損壞。
            </p>
            {dbStatus.recoverable && (
              <p className="text-muted-foreground text-sm">
                請保留這台裝置的資料，重新開啟頁面；若問題持續，可前往支援頁取得協助。
              </p>
            )}
            <button
              onClick={() => router.push('/support')}
              className="w-full bg-secondary text-white px-6 py-3 rounded-2xl hover:bg-secondary/85 transition-colors font-medium"
            >
              取得協助
            </button>
            <button
              onClick={() => router.push(productListHref)}
              className="w-full bg-soft-pink text-foreground px-6 py-3 rounded-2xl hover:bg-soft-pink/80 transition-colors font-medium"
            >
              {productBackLabel}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 找不到商品
  if (!product) {
    return (
      <div className="min-h-screen bg-background">
        <div className="japanese-gradient-header rounded-b-[2rem] px-6 pb-8 pt-12">
          <div className="max-w-lg mx-auto">
            <button
              onClick={() => router.push(productListHref)}
              aria-label={productBackLabel}
              className="mb-4 flex min-h-11 items-center gap-2 rounded-control px-2 text-white transition-colors hover:bg-primary-hover hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <ArrowLeft className="w-5 h-5" />
              <span>{reportReturn ? productBackLabel : '返回'}</span>
            </button>
            <h1 className="text-2xl font-medium text-white">
              找不到商品
            </h1>
          </div>
        </div>

        <div className="max-w-lg mx-auto px-6 -mt-4">
          <div className="bg-white rounded-[1.5rem] p-12 shadow-lg shadow-primary/10 text-center">
            <AlertCircle className="w-16 h-16 text-primary mx-auto mb-4 opacity-50" />
            <h2 className="text-lg font-medium text-foreground mb-2">
              找不到此商品
            </h2>
            <p className="text-muted-foreground text-sm mb-6">
              此商品可能已被刪除或不存在
            </p>
            <button
              onClick={() => router.push(productListHref)}
              className="bg-primary text-white px-6 py-3 rounded-2xl hover:bg-primary/85 transition-colors"
            >
              {productBackLabel}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const categoryStyle = getCategoryStyle(product.category);
  const CategoryIcon = categoryStyle.icon;
  const profitMargin = canShowSensitiveProductData && product.cost && product.cost > 0 && product.price > 0
    ? Math.round(((product.price - product.cost) / product.price) * 100)
    : null;
  const stockLabel = product.unlimitedStock ? '不限' : product.stock == null ? '未提供' : String(product.stock);

  return (
    <div className="min-h-screen bg-mist-canvas text-mist-ink">
      {!paused && <>
      <header className="border-b border-atelier-line bg-atelier-paper px-4 pb-4 pt-[calc(.5rem+env(safe-area-inset-top))]">
        <div className="mx-auto max-w-lg">
          <nav aria-label="返回來源" className="mb-2 flex flex-wrap items-center justify-between gap-x-2">
            <button
              type="button"
              onClick={() => router.push(productListHref)}
              aria-label={productBackLabel}
              className="flex min-h-11 items-center gap-2 rounded-control px-2 text-sm font-medium text-primary hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-primary"
            >
              <ArrowLeft className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{productBackLabel}</span>
            </button>
            {marketReturn && <Link href={marketReturn.href} className="inline-flex min-h-11 items-center rounded-control bg-primary/10 px-3 text-sm font-medium text-primary focus-visible:ring-2 focus-visible:ring-primary">{marketReturn.label}</Link>}
          </nav>
          <h1 className="text-2xl font-semibold [overflow-wrap:anywhere]">{product.name}</h1>
        </div>
      </header>

      {/* Content */}
      <div className="mx-auto mt-4 max-w-lg space-y-4 px-4 pb-8 sm:px-6">
        <section className="rounded-card border border-atelier-line bg-atelier-paper p-4 [overflow-wrap:anywhere]" aria-labelledby="product-summary-heading">
          <h2 id="product-summary-heading" className="sr-only">商品摘要</h2>
          <div className="flex flex-wrap items-start gap-4">
            <div className={`flex aspect-square h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-card ${categoryStyle.bg}`}>
              <ProductCoverPhotoImage
                key={`${product.id}-${coverPhotoRevision}`}
                productId={product.id}
                productName={product.name}
                variant="display"
                fallback={<CategoryIcon className="h-8 w-8 text-foreground/55" aria-hidden="true" />}
              />
            </div>

            <div className="min-w-0 flex-1 basis-28">
              <div className="flex flex-wrap gap-2 text-xs font-medium">
                <span className={product.isActive
                  ? 'rounded-full bg-status-good-bg px-2.5 py-1 text-status-good-text'
                  : 'rounded-full bg-muted px-2.5 py-1 text-muted-foreground'}>
                  {product.isActive ? '販售中' : '已停用'}
                </span>
                <span className="rounded-full bg-muted px-2.5 py-1 text-muted-foreground">
                  {categoryStyle.text}
                </span>
              </div>
              <p className="mt-3 text-xs text-muted-foreground">售價</p>
              <p className="mt-0.5 break-words text-2xl font-semibold tabular-nums text-primary">
                {canShowOperationalData ? formatCurrency(product.price) : '未提供'}
              </p>
            </div>
          </div>

          <dl className="mt-4 grid grid-cols-2 gap-2">
            <div className="rounded-control bg-background p-3">
              <dt className="text-xs text-muted-foreground">庫存</dt>
              <dd className="mt-1 font-semibold tabular-nums text-foreground">{canShowOperationalData ? stockLabel : '未提供'}</dd>
            </div>
            <div className="rounded-control bg-background p-3">
              <dt className="text-xs text-muted-foreground">{isStaff ? '可見場次已售' : '已售出'}</dt>
              <dd className="mt-1 font-semibold tabular-nums text-foreground">
                {(isOwner && !isRoleLoading) || (canShowOperationalData && product.staffSalesProjectionReady === true) ? product.totalSold || 0 : <span aria-label="已售數量尚未確認">—</span>}
              </dd>
            </div>
          </dl>

          {canShowSensitiveProductData && (
            <details className="mt-3 border-t border-atelier-line">
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-primary focus-visible:ring-2 focus-visible:ring-primary">成本與利潤率</summary>
              <dl className="grid grid-cols-2 gap-2">
                <div className="rounded-control bg-mist-canvas p-3">
                  <dt className="text-xs text-muted-foreground">成本</dt>
                  <dd className="mt-1 font-semibold tabular-nums text-foreground">{product.cost == null ? '—' : formatCurrency(product.cost)}</dd>
                </div>
                <div className="rounded-control bg-mist-canvas p-3">
                  <dt className="text-xs text-muted-foreground">利潤率</dt>
                  <dd className="mt-1 flex flex-wrap items-center gap-1 font-semibold tabular-nums text-foreground">
                    {profitMargin === null ? '—' : `${profitMargin}%`}
                    {profitMargin !== null && profitMargin > 50 && <TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />}
                  </dd>
                </div>
              </dl>
            </details>
          )}

          {canEditProductActions && (
            <button
              onClick={handleOpenEditForm}
              className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-control bg-primary px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary/88 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
            >
              <Edit className="h-4 w-4" aria-hidden="true" />
              編輯與管理
            </button>
          )}
        </section>

        {/* 商品描述 */}
        {product.description && (
          <div className="rounded-card border border-atelier-line bg-atelier-paper p-4 [overflow-wrap:anywhere]">
            <h2 className="text-lg font-medium text-foreground mb-3">商品描述</h2>
            <p className="text-muted-foreground text-sm leading-relaxed">
              {product.description}
            </p>
          </div>
        )}

      </div>

      </>}
      {/* Keep only the current editor mounted during the same owner's plan check. */}
      <NavigationVisibilityLease active={Boolean(product && showEditForm && canEditProductActions)} />
      {product && showEditForm && canEditProductActions && (
        <EditProductForm
          canSubmit={!paused && roleRefreshState.isAuthorizationFresh}
          product={product}
          isOpen={showEditForm}
          onClose={handleCloseEditForm}
          mode={isStaff ? 'manager' : 'owner'}
          onRefreshRole={isStaff ? refreshRole : undefined}
          isRefreshingRole={roleRefreshState.isRefreshing}
          onSuccess={handleEditSuccess}
          onDeleted={handleProductDeleted}
        />
      )}
    </div>
  );
}
