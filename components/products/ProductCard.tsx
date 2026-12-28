'use client';

import {
  BookOpen,
  ChevronRight,
  Cookie,
  Gem,
  Hand,
  MoreHorizontal,
  Package,
  Palette,
  Shirt,
  type LucideIcon,
} from 'lucide-react';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/Button';
import { ProductCoverPhotoImage } from '@/components/products/ProductCoverPhotoImage';
import { buildProductDetailHref } from '@/lib/navigation/product-detail-route';
import { getProductStockState, type ProductStockTone } from '@/lib/products/product-list-view-model';
import { formatCurrency } from '@/lib/utils';
import type { Product, ProductCategory } from '@/types/db';

interface ProductCardProps {
  product: Product;
  onOpen?: (product: Product) => void;
  canEdit?: boolean;
  coverPhotoVersion?: number | null;
  isOpening?: boolean;
  showSoldCount?: boolean;
  showOperationalData?: boolean;
}

const CATEGORY_PRESENTATION: Record<ProductCategory, {
  label: string;
  icon: LucideIcon;
  background: string;
}> = {
  handmade: { label: '手作', icon: Hand, background: 'bg-soft-pink' },
  food: { label: '食品', icon: Cookie, background: 'bg-soft-yellow' },
  accessory: { label: '飾品', icon: Gem, background: 'bg-soft-green' },
  clothing: { label: '服飾', icon: Shirt, background: 'bg-cat-clothing' },
  art: { label: '藝術', icon: Palette, background: 'bg-cat-art' },
  stationery: { label: '文具', icon: BookOpen, background: 'bg-cat-stationery' },
  other: { label: '其他', icon: MoreHorizontal, background: 'bg-cat-other' },
};

const STOCK_TONE_CLASSES: Record<ProductStockTone, string> = {
  good: 'bg-status-good-bg text-status-good-text',
  warn: 'bg-status-warn-bg text-status-warn-text',
  danger: 'bg-status-danger-bg text-status-danger-text',
  neutral: 'bg-muted text-muted-foreground',
};

export function ProductCard({ product, onOpen, canEdit = false, coverPhotoVersion, isOpening = false, showSoldCount = true, showOperationalData = true }: ProductCardProps) {
  const router = useRouter();
  const category = CATEGORY_PRESENTATION[product.category] ?? {
    label: '其他',
    icon: Package,
    background: 'bg-cat-other',
  };
  const CategoryIcon = category.icon;
  const stockState = getProductStockState(product);

  const handleOpen = () => {
    if (onOpen) {
      onOpen(product);
      return;
    }
    if (product.id) router.push(buildProductDetailHref(product.id));
  };

  return (
    <article className="relative flex min-w-0 scroll-mt-20 items-center rounded-card border border-atelier-line bg-atelier-paper py-3 pl-3 pr-1 focus-within:border-primary hover:border-primary/40 xl:grid xl:grid-cols-[minmax(15rem,1.5fr)_minmax(7rem,.65fr)_minmax(7rem,.7fr)_minmax(6rem,.55fr)_auto] xl:gap-4 xl:px-5">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <div className={`flex aspect-square h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-control ${category.background}`}>
          {coverPhotoVersion ? (
          <ProductCoverPhotoImage
            productId={product.id}
            productName={product.name}
            variant="thumbnail"
            fallback={<CategoryIcon className="h-8 w-8 text-foreground/60" aria-hidden="true" />}
          />
          ) : (
            <span className="text-xl font-semibold text-foreground/70" aria-hidden="true">{product.name.trim().charAt(0) || '商'}</span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-xs leading-5 text-muted-foreground">{category.label}</span>
            {showOperationalData && <span className={`max-w-full rounded-full px-2 py-0.5 text-xs font-medium [overflow-wrap:anywhere] xl:hidden ${STOCK_TONE_CLASSES[stockState.tone]}`}>
              {stockState.label}
            </span>}
          </div>
          <h2 className="text-base font-semibold leading-6 text-foreground [overflow-wrap:anywhere]">{product.name}</h2>
          {showOperationalData && <p className="text-base font-semibold tabular-nums text-primary [overflow-wrap:anywhere] xl:hidden">{formatCurrency(product.price)}</p>}
        </div>
      </div>

      <p className="hidden text-sm font-semibold tabular-nums text-primary xl:block">
        {showOperationalData ? formatCurrency(product.price) : '未提供'}
      </p>
      <div className="hidden xl:block">
        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${STOCK_TONE_CLASSES[showOperationalData ? stockState.tone : 'neutral']}`}>
          {showOperationalData ? stockState.label : '未提供'}
        </span>
      </div>
      <p className="hidden text-sm tabular-nums text-foreground xl:block">
        {showSoldCount ? `${product.totalSold ?? 0} 件` : <span aria-label="已售數量尚未確認">—</span>}
      </p>

      <Button variant="ghost" className="min-h-11 w-11 shrink-0 px-0 text-primary after:absolute after:inset-0 after:rounded-card active:translate-y-0 xl:w-auto xl:px-3 xl:after:hidden" onClick={handleOpen} disabled={isOpening} aria-busy={isOpening}>
        <span className="sr-only xl:not-sr-only">{isOpening ? '開啟中...' : canEdit ? '查看與編輯' : '查看商品'}</span>
        {isOpening ? <span className="text-lg xl:hidden" aria-hidden="true">…</span> : <ChevronRight className="h-5 w-5 xl:hidden" aria-hidden="true" />}
      </Button>
    </article>
  );
}
