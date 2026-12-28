import { isLiveScope, parseModePreference, preferenceKey, type DraftMode, type DraftScope } from '@/lib/sales/transaction-drafts';

// Device-local and independent of the account's synchronized data. No cart data here.
export function readSaleMode(scope: DraftScope): DraftMode {
  if (!isLiveScope(scope)) return 'quick';
  try {
    return parseModePreference(window.localStorage.getItem(preferenceKey(scope.userId, scope.brandId)));
  } catch { return 'quick'; }
}

export function saveSaleMode(scope: DraftScope, mode: DraftMode) {
  if (!isLiveScope(scope)) return;
  try { window.localStorage.setItem(preferenceKey(scope.userId, scope.brandId), mode); }
  catch { /* A preference failure must never cause a second sale. */ }
}
