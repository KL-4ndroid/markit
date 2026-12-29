'use client';

import { startSyncPhase } from '@/lib/sync/sync-phase-timing';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { buildProductManagementHref, resolveProductMarketReturn } from '@/lib/navigation/market-product-return';
import {
  AlertCircle,
  BookOpen,
  Cookie,
  Gem,
  Hand,
  MoreHorizontal,
  Package,
  Palette,
  Plus,
  Search,
  Shirt,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Component, createRef, Suspense, useDeferredValue, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ResumeList } from '@/components/auth/ResumeList';
import { useListRefreshScroll } from '@/hooks/useListRefreshScroll';
import { toast } from 'sonner';

import { WorkspacePageHeader } from '@/components/layout/WorkspacePageHeader';
import { ProductCard } from '@/components/products/ProductCard';
import { mergeProductPhotoMetadata } from '@/lib/products/product-cover-photo-read';
import { fetchProductCoverPhotoMetadata } from '@/lib/products/product-cover-photo-client';
import { Button } from '@/components/ui/Button';
import { IconButton } from '@/components/ui/IconButton';
import { StateView } from '@/components/ui/StateView';
import { Tabs, type TabItem } from '@/components/ui/Tabs';
import { initializeDatabaseSafely, type DatabaseInitResult } from '@/lib/db';
import { useProductsQuery } from '@/lib/db/hooks';
import { clampListScroll } from '@/lib/navigation/list-scroll-position';
import { isEntityCreateDeepLink } from '@/lib/navigation/entity-create-deep-link';
import { NavigationVisibilityLease } from '@/components/navigation/NavigationVisibilityLease';
import { getDeepLinkPort } from '@/lib/platform/interaction-capabilities';
import { deriveRoleCapabilities, hasCapability } from '@/lib/permissions/role-capabilities';
import { buildProductDetailHref } from '@/lib/navigation/product-detail-route';
import {
  filterProductList,
  needsRestock,
  type ProductListCategory,
} from '@/lib/products/product-list-view-model';
import { useRoleContext } from '@/lib/role-context';
import { useSubscriptionExperience } from '@/components/subscription/SubscriptionExperienceProvider';
import { useAuth } from '@/lib/supabase/auth-context';
import { productListStateKey, readProductListState, writeProductListState, type ProductListReturnState } from '@/lib/products/product-list-return-state';
import type { Product, ProductCategory } from '@/types/db';
import ProductsLoading from './loading';

const AddProductForm = dynamic(
  () => import('@/components/products/AddProductForm').then(module => module.AddProductForm),
  { ssr: false },
);

interface ProductCategoryPresentation {
  id: ProductCategory;
  label: string;
  icon: LucideIcon;
}

const CATEGORY_OPTIONS: readonly ProductCategoryPresentation[] = [
  { id: 'handmade', label: '手作', icon: Hand },
  { id: 'food', label: '食品', icon: Cookie },
  { id: 'accessory', label: '飾品', icon: Gem },
  { id: 'clothing', label: '服飾', icon: Shirt },
  { id: 'art', label: '藝術', icon: Palette },
  { id: 'stationery', label: '文具', icon: BookOpen },
  { id: 'other', label: '其他', icon: MoreHorizontal },
];
const ROLE_NOT_READY_OWNER_ID = '__role_not_ready__';

interface PhotoNoticeFrameProps {
  noticeKey: 'hidden' | 'unavailable' | 'disabled';
  viewKey: string;
  canPreservePosition: () => boolean;
  children: ReactNode;
}

/**
 * Web presentation only: measure the same in-flow boundary before and after
 * a notice changes. Deep-list readers stay in place; at the top the notice
 * remains ordinary visible content. No reserved blank space or global lock.
 */
class PhotoNoticeFrame extends Component<PhotoNoticeFrameProps> {
  private readonly boundary = createRef<HTMLDivElement>();

  getSnapshotBeforeUpdate(previous: PhotoNoticeFrameProps): number | null {
    if (previous.noticeKey === this.props.noticeKey
      || previous.viewKey !== this.props.viewKey
      || !this.props.canPreservePosition()
      || !this.boundary.current
      || window.scrollY <= 0) return null;
    const bottom = this.boundary.current.getBoundingClientRect().bottom;
    return bottom <= 0 ? bottom : null;
  }

  componentDidUpdate(_previous: PhotoNoticeFrameProps, _state: unknown, snapshot: number | null) {
    if (snapshot === null || !this.boundary.current || !this.props.canPreservePosition()) return;
    const delta = this.boundary.current.getBoundingClientRect().bottom - snapshot;
    // The browser may have already anchored the viewport. Correct only the
    // residual displacement, not the full notice height a second time.
    if (Math.abs(delta) <= 1) return;
    const root = document.scrollingElement ?? document.documentElement;
    const position = clampListScroll(window.scrollY + delta, root.scrollHeight, root.clientHeight);
    window.scrollTo({ top: position, behavior: 'instant' });
  }

  render() {
    return <div ref={this.boundary} className="flow-root">{this.props.children}</div>;
  }
}

export default function ProductsPage() {
  return <Suspense fallback={<ProductsLoading />}><ProductsPageContent /></Suspense>;
}

function ProductsPageContent() {
  const { userRole, roleRefreshState } = useRoleContext();
  const { user } = useAuth();
  const actorId = user?.id;
  const lastScope = useRef<{ actorId: string; key: string } | null>(null);
  if (roleRefreshState.stage === 'ready' && actorId) {
    const ownerId = userRole.isStaff ? userRole.ownerId : actorId;
    lastScope.current = ownerId ? {
      actorId,
      key: productListStateKey(actorId, ownerId, userRole.isStaff, userRole.staffRole),
    } : null;
  } else if (!actorId || lastScope.current?.actorId !== actorId || !roleRefreshState.shouldMountProtectedChildren) {
    lastScope.current = null;
  }
  const scope = lastScope.current;
  if (!scope) return <ProductsLoading />;
  return <ScopedProductsPage key={scope.key} stateKey={scope.key} />;
}

function ScopedProductsPage({ stateKey }: { stateKey: string }) {
  const productParams = useSearchParams();
  const shortcutAction = productParams.get('action');
  const productOrigin = useMemo(() => ({ fromMarket: productParams.get('fromMarket'), marketReturnTo: productParams.get('marketReturnTo') }), [productParams]);
  const marketReturn = resolveProductMarketReturn(productOrigin);
  const productManagementHref = buildProductManagementHref(productOrigin);
  const router = useRouter();
  const { userRole, roleRefreshState } = useRoleContext();
  const { user } = useAuth();
  const { canRecord, isLoading: isPlanLoading } = useSubscriptionExperience();
  const isRoleReady = roleRefreshState.stage === 'ready'
    && (userRole.isStaff || (canRecord && !isPlanLoading));
  const isStaffMode = isRoleReady ? userRole.isStaff : true;
  const effectiveOwnerId = isRoleReady ? (isStaffMode ? userRole.ownerId : user?.id) : undefined;
  const scopedOwnerId = effectiveOwnerId ?? ROLE_NOT_READY_OWNER_ID;
  const canLoadScopedData = isRoleReady && Boolean(effectiveOwnerId);
  const roleCapabilities = deriveRoleCapabilities({
    isOwner: isRoleReady && roleRefreshState.permissions.isOwner,
    staffRole: userRole.staffRole,
  });
  const canEditProductBasic = isRoleReady && hasCapability(roleCapabilities, 'canEditProductBasic');

  const [initialState] = useState(() => isRoleReady ? readProductListState(stateKey) : null);
  const [activeCategory, setActiveCategory] = useState<ProductListCategory>(initialState?.category ?? 'all');
  const [searchQuery, setSearchQuery] = useState(initialState?.query ?? '');
  const [showInactive, setShowInactive] = useState(!isStaffMode && initialState?.showInactive === true);
  const [restockSelected, setRestockSelected] = useState(initialState?.needsRestock === true);
  const canCheckStock = roleRefreshState.isAuthorizationFresh && roleRefreshState.syncInfoLevel >= 2;
  const restockOnly = canCheckStock && restockSelected;
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [openingProductId, setOpeningProductId] = useState<string | null>(null);
  const [dbStatus, setDbStatus] = useState<DatabaseInitResult | null>(null);
  const canPersistRef = useRef(false);
  const openingFromListRef = useRef(false);
  const pendingScrollRef = useRef<number | null>(initialState?.scrollY ?? null);
  const returnStateRef = useRef<ProductListReturnState>({
    category: 'all',
    query: '',
    showInactive: false,
    scrollY: 0,
  });
  const shortcutHandledRef = useRef(false);
  const deferredSearchQuery = useDeferredValue(searchQuery);

  useEffect(() => {
    // The page key already isolates actor, owner and role. Do not reopen
    // an initialized database for a transient authorization check.
    if (!isRoleReady || !effectiveOwnerId) return;
    if (dbStatus !== null) return;
    let active = true;
    initializeDatabaseSafely({
      profile: isStaffMode ? 'staff_scoped' : 'owner_full',
      identity: user?.id
        ? { userId: user.id, ownerId: effectiveOwnerId, profile: isStaffMode ? 'staff_scoped' : 'owner_full' }
        : undefined,
    })
      .then(result => { if (active) setDbStatus(result); })
      .catch(error => {
        if (!active) return;
        console.error('資料庫初始化失敗：', error);
        setDbStatus({
          ok: false,
          error: error instanceof Error ? error : new Error(String(error)),
          recoverable: true,
        });
      });
    return () => { active = false; };
  }, [effectiveOwnerId, dbStatus, isRoleReady, isStaffMode, user?.id]);

  useEffect(() => () => {
    if (!canPersistRef.current || openingFromListRef.current || pendingScrollRef.current !== null) return;
    writeProductListState(stateKey, { ...returnStateRef.current, scrollY: window.scrollY });
  }, [stateKey]);

  const { products: allProducts, isLoading: productsLoading, error: productsError } = useProductsQuery({
    isActive: isStaffMode ? true : undefined,
    ownerId: scopedOwnerId,
  });
  canPersistRef.current = canLoadScopedData && dbStatus?.ok === true && !productsLoading && !productsError;
  const productDataReady = canLoadScopedData && dbStatus?.ok === true && !productsLoading && !productsError;
  useEffect(() => {
    if (productDataReady) startSyncPhase('ui.products-ready')();
  }, [productDataReady, stateKey]);
  const [photoMetadata,setPhotoMetadata]=useState<{scope:string|null;photos:Record<string,number>;state:'loading'|'ready'|'disabled'|'unavailable'}>({scope:null,photos:{},state:'loading'});
  const [photoMetadataRevision,setPhotoMetadataRevision]=useState(0);
  const photoScope=stateKey ? `${stateKey}:${userRole.staffRole ?? 'owner'}` : null;
  const coverPhotoVersions=photoMetadata.scope===photoScope ? photoMetadata.photos : {};
  const photoNoticeKey = photoMetadata.scope === photoScope
    && (photoMetadata.state === 'unavailable' || photoMetadata.state === 'disabled')
    ? photoMetadata.state : 'hidden';
  const productIdKey = useMemo(() => allProducts
    .map(product => product.id)
    .filter((id): id is string => Boolean(id))
    .sort()
    .join(','), [allProducts]);

  useEffect(() => {
    let active = true;
    if(!canLoadScopedData || !photoScope || productsLoading || productsError) return;
    const productIds = productIdKey ? productIdKey.split(',') : [];
    setPhotoMetadata(previous=>({scope:photoScope,photos:previous.scope===photoScope?previous.photos:{},state:'loading'}));
    if (productIds.length === 0) {
      setPhotoMetadata({scope:photoScope,photos:{},state:'ready'});
      return;
    }
    const batches = Array.from({ length: Math.ceil(productIds.length / 100) }, (_, index) => (
      productIds.slice(index * 100, (index + 1) * 100)
    ));
    void Promise.all(batches.map(fetchProductCoverPhotoMetadata)).then(results => {
      if (active) setPhotoMetadata(previous=>({scope:photoScope,...mergeProductPhotoMetadata(previous.scope===photoScope?previous.photos:{},results)}));
    });
    return () => { active = false; };
  }, [productIdKey,photoScope,photoMetadataRevision,canLoadScopedData,productsLoading,productsError]);
  const categorySource = useMemo(
    () => allProducts.filter(product => restockOnly ? needsRestock(product) : showInactive || product.isActive),
    [allProducts, showInactive, restockOnly],
  );
  const categoryCounts = useMemo(() => {
    const counts = new Map<ProductCategory, number>();
    for (const product of filterProductList(categorySource, { category: 'all', query: deferredSearchQuery, includeInactive: !isStaffMode && showInactive })) {
      counts.set(product.category, (counts.get(product.category) ?? 0) + 1);
    }
    return counts;
  }, [categorySource, deferredSearchQuery, isStaffMode, showInactive]);
  const tabs = useMemo<readonly TabItem<ProductListCategory>[]>(() => {
    const categoryTabs = CATEGORY_OPTIONS
      .filter(option => categorySource.some(product => product.category === option.id) || activeCategory === option.id)
      .map(option => {
        const CategoryIcon = option.icon;
        return {
          id: option.id,
          label: option.label,
          count: categoryCounts.get(option.id) ?? 0,
          icon: <CategoryIcon className="h-4 w-4" aria-hidden="true" />,
        };
      });

    return [{ id: 'all', label: '全部', count: [...categoryCounts.values()].reduce((sum, count) => sum + count, 0) }, ...categoryTabs];
  }, [activeCategory, categoryCounts, categorySource]);

  useEffect(() => {
    if (!tabs.some(tab => tab.id === activeCategory)) setActiveCategory('all');
  }, [activeCategory, tabs]);

  const matchingProducts = useMemo(() => filterProductList(allProducts, {
    category: activeCategory,
    query: deferredSearchQuery,
    includeInactive: !isStaffMode && showInactive,
  }), [activeCategory, allProducts, deferredSearchQuery, isStaffMode, showInactive]);
  const lowStockProducts = useMemo(
    () => canCheckStock ? matchingProducts.filter(needsRestock) : [],
    [matchingProducts, canCheckStock],
  );
  const filteredProducts = restockOnly ? lowStockProducts : matchingProducts;

  const rememberRestoredScroll = useListRefreshScroll(
    canPersistRef.current && !openingProductId,
    pendingScrollRef, openingFromListRef, filteredProducts.length,
    JSON.stringify([activeCategory, searchQuery, showInactive, restockOnly]),
  );
  useEffect(() => {
    if (!canPersistRef.current || pendingScrollRef.current === null || openingProductId) return;
    if (searchQuery !== deferredSearchQuery) return;
    const position = pendingScrollRef.current;
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        if (!canPersistRef.current || pendingScrollRef.current !== position) return;
        const root = document.scrollingElement ?? document.documentElement;
        const restored = clampListScroll(position, root.scrollHeight, root.clientHeight);
        window.scrollTo({ top: restored, behavior: 'instant' });
        rememberRestoredScroll(restored, position);
        pendingScrollRef.current = null;
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, [activeCategory, canLoadScopedData, dbStatus?.ok, deferredSearchQuery, filteredProducts.length, openingProductId, productsLoading, productsError, searchQuery, showInactive, rememberRestoredScroll]);

  useEffect(() => {
    for (const product of filteredProducts.slice(0, 8)) {
      if (product.id) router.prefetch(buildProductDetailHref(product.id, productOrigin));
    }
  }, [filteredProducts, productOrigin, router]);

  returnStateRef.current = {
    category: activeCategory,
    query: searchQuery,
    showInactive,
    ...(restockOnly ? { needsRestock: true } : {}),
    scrollY: typeof window === 'undefined' ? 0 : window.scrollY,
  };

  const changeSearch = (query: string) => {
    pendingScrollRef.current = null;
    setSearchQuery(query);
  };
  const changeCategory = (category: ProductListCategory) => {
    pendingScrollRef.current = null;
    setActiveCategory(category);
  };

  const openProduct = (product: Product) => {
    if (!product.id || !canPersistRef.current || openingFromListRef.current) return;
    pendingScrollRef.current = null;
    writeProductListState(stateKey, { ...returnStateRef.current, scrollY: window.scrollY });
    openingFromListRef.current = true;
    setOpeningProductId(product.id);
    router.push(buildProductDetailHref(product.id, productOrigin));
  };

  useEffect(() => {
    if (!openingProductId) return;
    const timeout = window.setTimeout(() => {
      openingFromListRef.current = false;
      setOpeningProductId(null);
      toast.error('商品開啟時間較久，請再試一次');
    }, 8_000);
    return () => window.clearTimeout(timeout);
  }, [openingProductId]);

  const handleOpenForm = () => {
    if (!canLoadScopedData || dbStatus?.ok === false) return;
    setIsFormOpen(true);
  };

  const handleCloseForm = () => {
    setIsFormOpen(false);
  };

  const handleAddSuccess = () => {
    toast.success('商品建立成功');
    pendingScrollRef.current = null;
    setRestockSelected(false);
    setActiveCategory('all');
    setSearchQuery('');
  };

  useEffect(() => {
    if (shortcutAction !== 'add') { shortcutHandledRef.current = false; return; }
    if (shortcutHandledRef.current || !isRoleReady || dbStatus === null) return;

    let active = true;
    const handle = (url: string | null) => {
      if (!active || shortcutHandledRef.current || !isEntityCreateDeepLink(url, '/products')) return;
      shortcutHandledRef.current = true;
      router.replace(productManagementHref);
      if (isStaffMode || !canLoadScopedData || dbStatus.ok === false) return;
      setIsFormOpen(true);
    };
    const links = getDeepLinkPort();
    void links.getCurrentUrl().then(url => handle(url)).catch(() => undefined);

    return () => { active = false; };
  }, [canLoadScopedData, dbStatus, isRoleReady, isStaffMode, productManagementHref, router, shortcutAction]);

  const pauseList = !userRole.isStaff && dbStatus?.ok === true
    && ((roleRefreshState.refreshReason === 'app_resumed' && roleRefreshState.isRefreshing)
      || (isPlanLoading && canRecord));
  const withForms = (content: React.ReactNode) => (
    <>
      <div className="contents" ref={node => { node?.toggleAttribute('inert', pauseList); }}>
        <ResumeList paused={pauseList}>{content}</ResumeList>
      </div>
      <NavigationVisibilityLease active={isFormOpen} />
      {isFormOpen && user?.id && !userRole.isStaff && (
        <AddProductForm key={user.id} ownerId={user.id} isOpen onClose={handleCloseForm} onSuccess={handleAddSuccess} />
      )}
    </>
  );

  if (!canLoadScopedData || dbStatus === null) return withForms(<ProductsLoading />);

  if (dbStatus.ok === false) {
    return withForms(
      <div className="mx-auto flex min-h-screen max-w-xl items-center px-4 py-10">
        <StateView
          icon={<AlertCircle className="h-5 w-5" aria-hidden="true" />}
          title="本機資料庫無法正常存取"
          description="可能是儲存空間不足、隱私模式或資料庫結構異常。你的雲端資料不會因此被刪除。"
          className="w-full"
          action={(
            <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
              <Button onClick={() => router.push('/support')}>取得協助</Button>
              <Button variant="secondary" onClick={() => window.location.reload()}>重新整理</Button>
            </div>
          )}
        />
      </div>
    );
  }

  if (productsLoading) return withForms(<ProductsLoading />);
  if (productsError) return withForms(
    <div className="mx-auto flex min-h-screen max-w-xl items-center px-4 py-10">
      <StateView icon={<AlertCircle className="h-5 w-5" aria-hidden="true" />}
        title={productsError} description="請重新整理後再試一次，原有清單操作紀錄會保留。"
        className="w-full" action={<Button variant="secondary" onClick={() => window.location.reload()}>重新整理</Button>} />
    </div>
  );

  return withForms(
    <div className="min-h-screen bg-mist-canvas text-mist-ink">
      {marketReturn && <Link href={marketReturn.href} className="mx-4 mt-4 inline-flex min-h-11 items-center rounded-xl border border-primary/20 bg-white px-4 text-sm font-medium text-primary">← {marketReturn.label}</Link>}
      <WorkspacePageHeader
        title="商品"
        eyebrow={isStaffMode ? '現場查詢' : '查價與庫存'}
        icon={Package}
        isStaff={isStaffMode}
        widthMode="workspace"
        action={!isStaffMode ? (
            <IconButton
              label="新增商品"
              tone="inverse"
              icon={<Plus className="h-5 w-5" aria-hidden="true" />}
              onClick={handleOpenForm}
            />
        ) : undefined}
      />

      <div className="mx-auto max-w-5xl px-4 pb-8 sm:px-6">
        <PhotoNoticeFrame
          noticeKey={photoNoticeKey}
          viewKey={JSON.stringify([stateKey, productIdKey, activeCategory, searchQuery, deferredSearchQuery, showInactive, restockOnly, filteredProducts.length, productManagementHref])}
          canPreservePosition={() => canPersistRef.current && pendingScrollRef.current === null && !openingFromListRef.current && !isFormOpen}
        >
        {photoNoticeKey !== 'hidden' && (
          <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-control bg-muted/40 px-3 py-2">
            <p className="text-xs leading-5 text-muted-foreground">{photoMetadata.state==='disabled'?'照片服務目前暫停；商品資料仍可使用。':'商品照片暫時無法確認；已載入的照片紀錄仍保留。'}</p>
            <Button variant="ghost" className="min-h-11 text-xs" onClick={()=>setPhotoMetadataRevision(previous=>previous+1)}>重試照片</Button>
          </div>
        )}
        </PhotoNoticeFrame>
        <div className="sticky top-0 z-20 -mx-4 bg-mist-canvas px-4 py-3 sm:-mx-6 sm:px-6 [@media(max-height:420px)]:static">
          <div className="relative">
            <label htmlFor="product-search" className="sr-only">搜尋商品</label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              id="product-search"
              type="search"
              value={searchQuery}
              onChange={event => changeSearch(event.target.value)}
              placeholder="搜尋商品名稱或描述"
              className="min-h-11 w-full rounded-control border border-primary/15 bg-atelier-paper pl-10 pr-12 text-base md:text-sm text-foreground shadow-sm shadow-primary/5 outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => changeSearch('')}
                aria-label="清除搜尋"
                className="absolute right-0 top-0 flex h-11 w-11 items-center justify-center rounded-control text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>

        </div>
        <section aria-label="篩選商品">
          {tabs.length > 1 && (
            <Tabs
              items={tabs}
              value={activeCategory}
              onChange={changeCategory}
              ariaLabel="商品分類"
              className="mb-1"
            />
          )}

          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            {canCheckStock && (
              <button
                type="button"
                aria-pressed={restockOnly}
                className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-control px-3 text-sm font-medium text-primary hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-primary aria-pressed:bg-primary/10 aria-pressed:ring-1 aria-pressed:ring-inset aria-pressed:ring-primary"
                onClick={() => { pendingScrollRef.current = null; setRestockSelected(current => !current); }}
              >
                <Package aria-hidden="true" className="h-4 w-4 shrink-0" />
                <span>待補貨 <span className="tabular-nums">{lowStockProducts.length}</span></span>
              </button>
            )}
            {!isStaffMode && (
              <label className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground">
                <input
                  type="checkbox"
                  checked={showInactive && !restockOnly}
                  onChange={event => { pendingScrollRef.current = null; setRestockSelected(false); setShowInactive(event.target.checked); }}
                  className="h-4 w-4 rounded border-primary/30 text-primary focus:ring-primary"
                />
                顯示停用商品
              </label>
            )}
          </div>
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-2">
            <p className="text-xs leading-5 text-muted-foreground" role="status">
              目前找到 {filteredProducts.length} 項商品{restockOnly && ' · 庫存剩 5 件以下'}
            </p>
            {(searchQuery || activeCategory !== 'all' || showInactive || restockOnly) && (
              <button type="button" className="min-h-11 rounded-control px-2 text-sm font-medium text-primary focus-visible:ring-2 focus-visible:ring-primary"
                onClick={() => { changeSearch(''); changeCategory('all'); setRestockSelected(false); setShowInactive(false); }}>
                清除篩選
              </button>
            )}
          </div>
        </section>

        {filteredProducts.length > 0 ? (
          <div className="grid gap-2 pb-4 sm:grid-cols-2 xl:grid-cols-1">
            <div className="hidden grid-cols-[minmax(15rem,1.5fr)_minmax(7rem,.65fr)_minmax(7rem,.7fr)_minmax(6rem,.55fr)_auto] gap-4 px-5 text-xs font-semibold text-muted-foreground xl:grid">
              <span>商品</span>
              <span>售價</span>
              <span>庫存</span>
              <span>{isStaffMode ? '可見場次已售' : '已售'}</span>
              <span className="w-28 text-center">操作</span>
            </div>
            {filteredProducts.map(product => (
              <ProductCard
                key={product.id ?? `${product.name}-${product.createdAt}`}
                product={product}
                canEdit={canEditProductBasic}
                showSoldCount={!isStaffMode || (roleRefreshState.isAuthorizationFresh && roleRefreshState.syncInfoLevel >= 2 && product.staffSalesProjectionReady === true)}
                showOperationalData={roleRefreshState.isAuthorizationFresh && roleRefreshState.syncInfoLevel >= 2}
                coverPhotoVersion={product.id ? coverPhotoVersions[product.id] : null}
                isOpening={openingProductId === product.id}
                onOpen={openProduct}
              />
            ))}
          </div>
        ) : (
          <StateView
            className="mt-4"
            icon={<Package className="h-5 w-5" aria-hidden="true" />}
            title={restockOnly ? '目前範圍沒有待補貨商品' : searchQuery ? '找不到符合的商品' : '這個分類目前沒有商品'}
            description={restockOnly ? '只列出已啟用且庫存剩 5 件以下的商品。' : searchQuery ? '可清除搜尋或改用其他關鍵字。' : isStaffMode ? '目前沒有可銷售的商品。' : '新增商品後會顯示在這裡。'}
            action={restockOnly ? <Button variant="secondary" onClick={() => setRestockSelected(false)}>取消待補貨篩選</Button> : searchQuery
              ? <Button variant="secondary" onClick={() => changeSearch('')}>清除搜尋</Button>
              : !isStaffMode
                ? <Button onClick={handleOpenForm} leadingIcon={<Plus className="h-4 w-4" />}>新增商品</Button>
                : undefined}
          />
        )}
      </div>
    </div>
  );
}
