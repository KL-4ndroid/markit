import { isMarketRegionCode, type MarketRegionCode } from '@/lib/markets/market-region';
import { createEmptyProductFormValues, type ProductFormValues } from '@/lib/products/product-form';
import type { ProductCategory } from '@/types/db';

const categories: readonly ProductCategory[] = ['handmade', 'food', 'accessory', 'clothing', 'art', 'stationery', 'other'];

export function emptyWeeklyDraft(today: string) {
  return {
    venueName: '', address: '', regionCode: null as MarketRegionCode | null, weekdays: [] as number[],
    startTime: '10:00', endTime: '18:00', startDate: today, endDate: '',
    defaults: {
      registrationFee: 0, boothCost: 0, deposit: 0, tableRental: 0, chairRental: 0,
      umbrellaRental: 0, tableclothRental: 0, commissionRate: 0,
      tableFree: false, chairFree: false, umbrellaFree: false, tableclothFree: false, notes: '',
    },
  };
}
type WeeklyDraft = ReturnType<typeof emptyWeeklyDraft>;

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// Drafts can be incomplete. Validate their shape before handing them to the
// controlled inputs. In particular, never spread arbitrary keys into defaults.
function matchesFields(value: Record<string, unknown>, template: object): boolean {
  return Object.keys(value).length === Object.keys(template).length
    && Object.entries(template).every(([key, sample]) =>
      typeof value[key] === typeof sample && (typeof sample !== 'number' || Number.isFinite(value[key])));
}

export function isProductDraft(value: unknown): value is ProductFormValues {
  return record(value) && matchesFields(value, createEmptyProductFormValues())
    && value.isActive === true && categories.some(category => category === value.category);
}

export function isWeeklyDraft(value: unknown): value is WeeklyDraft {
  if (!record(value)) return false;
  const { weekdays, defaults, regionCode, ...fields } = value;
  const empty = emptyWeeklyDraft('');
  return matchesFields(fields, {
    venueName: '', address: '', startTime: '', endTime: '', startDate: '', endDate: '',
  }) && (regionCode === null || isMarketRegionCode(regionCode))
    && Array.isArray(weekdays) && weekdays.every(day => Number.isInteger(day) && day >= 0 && day <= 6)
    && new Set(weekdays).size === weekdays.length
    && record(defaults) && matchesFields(defaults, empty.defaults);
}
