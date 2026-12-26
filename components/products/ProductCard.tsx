'use client';

import {
  BookOpen,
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
    <article className="flex flex-col rounded-card border border-primary/10 bg-atelier-paper p-4 shadow-atelier transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-atelier-lift xl:grid xl:grid-cols-[minmax(15rem,1.5fr)_minmax(7rem,.65fr)_minmax(7rem,.7fr)_minmax(6rem,.55fr)_auto] xl:items-center xl:gap-4 xl:px-5 xl:py-3">
      <div className="flex min-w-0 items-start gap-3">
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
          <div className="flex items-start justify-between gap-2">
            <span className="text-xs text-muted-foreground">{category.label}</span>
            {showOperationalData && <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-medium xl:hidden ${STOCK_TONE_CLASSES[stockState.tone]}`}>
              {stockState.label}
            </span>}
          </div>
          <h2 className="mt-1 break-words text-base font-semibold text-foreground">{product.name}</h2>
          {showOperationalData && <p className="mt-1 text-lg font-semibold tabular-nums text-primary xl:hidden">{formatCurrency(product.price)}</p>}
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

      <Button variant="secondary" className="mt-4 min-h-11 w-full whitespace-nowrap xl:mt-0 xl:w-auto" onClick={handleOpen} disabled={isOpening} aria-busy={isOpening}>
        {isOpening ? '開啟中...' : canEdit ? '查看與編輯' : '查看商品'}
      </Button>
    </article>
  );
}
