import { saleWorkspace, type DraftMode, type LiveScope } from '@/lib/sales/transaction-drafts';

// Local recovery only. Neither the order nor payment details belong in this marker.
const prefix = 'mist-v3:pending:';
const signal = 'mist-sale-pending-changed';
export type PendingSale = {
  version: 1;
  createdAt: number;
  updatedAt: number;
  scope: LiveScope;
  eventId: string;
  mode: DraftMode;
  phase: 'prepared' | 'committing';
};

const key = (scope: LiveScope) => prefix + saleWorkspace(scope);

export function pendingSnapshot(scope: LiveScope) {
  try { return window.localStorage.getItem(key(scope)); }
  catch { return 'unavailable'; }
}

export function decodePending(raw: string | null): PendingSale | null {
  if (raw === null) return null;
  const value = JSON.parse(raw);
  if (!value || value.version !== 1 || !Number.isFinite(value.createdAt) || !Number.isFinite(value.updatedAt) ||
      typeof value.eventId !== 'string' || !value.eventId.trim() ||
      !['quick', 'products'].includes(value.mode) || !['prepared', 'committing'].includes(value.phase) ||
      !['marketId','userId','brandId','sessionDate'].every(k => typeof value.scope?.[k] === 'string' && value.scope[k])) {
    throw new Error('sale-marker-invalid');
  }
  return value;
}

export function readPending(scope: LiveScope) {
  const marker = decodePending(pendingSnapshot(scope));
  if (marker && key(marker.scope) !== key(scope)) throw new Error('sale-marker-mismatch');
  return marker;
}

/** Mutations must be serialized by an IndexedDB read-write transaction on events. */
export function putPending({ userId, brandId, marketId, sessionDate }: LiveScope,
  eventId: string, mode: DraftMode, phase: PendingSale['phase']) {
  const scope = { userId, brandId, marketId, sessionDate };
  const current = readPending(scope);
  if (phase === 'prepared' ? !!current
    : !current || current.eventId !== eventId || current.mode !== mode || current.phase !== 'prepared') {
    throw new Error('sale-marker-conflict');
  }
  const now = Date.now();
  const raw = JSON.stringify({ version: 1, createdAt: current?.createdAt ?? now, updatedAt: now, scope, eventId, mode, phase });
  window.localStorage.setItem(key(scope), raw);
  if (pendingSnapshot(scope) !== raw) throw new Error('sale-marker-unavailable');
  window.dispatchEvent(new Event(signal));
}

export function removePending(scope: LiveScope, eventId: string) {
  if (readPending(scope)?.eventId !== eventId) return false;
  window.localStorage.removeItem(key(scope));
  if (pendingSnapshot(scope) !== null) throw new Error('sale-marker-unavailable');
  window.dispatchEvent(new Event(signal));
  return true;
}

export function watchPending(notify: () => void) {
  const changed = (e: StorageEvent) => { if (!e.key || e.key.startsWith(prefix)) notify(); };
  window.addEventListener(signal, notify);
  window.addEventListener('storage', changed);
  window.addEventListener('pageshow', notify);
  return () => {
    window.removeEventListener(signal, notify);
    window.removeEventListener('storage', changed);
    window.removeEventListener('pageshow', notify);
  };
}

/** A stable snapshot for the original cashier, including previous operating dates. */
export function pendingForCashier(userId: string, brandId: string) {
  const markers: PendingSale[] = [];
  try {
    const storage = window.localStorage;
    for (let i = 0; i < storage.length; i++) {
      const name = storage.key(i);
      if (!name?.startsWith(prefix)) continue;
      try {
        const marker = decodePending(storage.getItem(name));
        if (marker && key(marker.scope) === name && marker.scope.userId === userId &&
            marker.scope.brandId === brandId) markers.push(marker);
      } catch { /* A corrupt key still blocks writes in its own workspace. */ }
    }
  } catch { return '[]'; }
  return JSON.stringify(markers);
}
