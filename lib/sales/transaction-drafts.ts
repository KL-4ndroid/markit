import { isSalesPaymentMethod, type SalesPaymentMethod } from './payment-methods';

export type DraftMode = 'quick' | 'products';
export interface DraftScope { userId?: string; brandId?: string; marketId: string; sessionDate?: string }
export type LiveScope = Required<DraftScope>;
export function isLiveScope(scope: DraftScope): scope is LiveScope {
  return Boolean(scope.userId && scope.brandId && scope.marketId && scope.sessionDate);
}
export interface TransactionDraft {
  mode: DraftMode; amount: number | null;
  items: Array<{ productId: string; quantity: number; unitPrice?: number; name?: string }>;
  paymentMethod: SalesPaymentMethod; note: string; error: string | null;
}
const empty = (mode: DraftMode): TransactionDraft => ({ mode, amount: null, items: [], paymentMethod: 'cash', note: '', error: null });
const dirty = (d: TransactionDraft) => d.amount != null || d.items.length > 0 || d.paymentMethod !== 'cash' || d.note !== '';
export const draftKey = (s: DraftScope, mode: DraftMode) =>
  [s.userId ?? 'anon', s.brandId ?? 'default', s.marketId, s.sessionDate ?? 'today', mode].join('|');
export const preferenceKey = (userId = 'anon', brandId = 'default', deviceId = 'this-device') =>
  `mist-v3:mode-pref:${userId}|${brandId}|${deviceId}`;
export function parseModePreference(raw: unknown): DraftMode {
  return raw === 'products' || raw === 'quick' ? raw : 'quick'; // bad value -> quick (T09)
}

/** In-memory only. Navigation retains drafts, sign-out and authorization changes clear them.
 * Unresolved transaction IDs are kept separately by the submission controller. */
export class TransactionDraftStore {
  private drafts = new Map<string, TransactionDraft>();
  private listeners = new Set<() => void>();
  private epoch = 0;
  get generation() { return this.epoch; }
  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => { this.listeners.delete(notify); };
  };
  private notify() { for (const notify of this.listeners) notify(); }
  clear(scope: DraftScope) {
    this.drafts.delete(draftKey(scope, 'quick'));
    this.drafts.delete(draftKey(scope, 'products'));
    this.notify();
  }
  clearAll() {
    this.epoch++;
    this.drafts.clear();
    this.notify();
  }
  hasDirtyDrafts() { return [...this.drafts.values()].some(dirty); }
  reset(scope: DraftScope, mode: DraftMode) { this.update(scope, mode, empty(mode)); }
  private submitting: string | null = null;
  get(scope: DraftScope, mode: DraftMode): TransactionDraft {
    const k = draftKey(scope, mode);
    if (!this.drafts.has(k)) this.drafts.set(k, empty(mode));
    return this.drafts.get(k)!;
  }
  update(scope: DraftScope, mode: DraftMode, patch: Partial<Omit<TransactionDraft, 'mode'>>): TransactionDraft {
    const d = { ...this.get(scope, mode), ...patch };
    if (!isSalesPaymentMethod(d.paymentMethod)) d.paymentMethod = 'cash';
    this.drafts.set(draftKey(scope, mode), d);
    this.notify();
    return d;
  }
  isDirty(scope: DraftScope, mode?: DraftMode): boolean {
    const modes: DraftMode[] = mode ? [mode] : ['quick', 'products'];
    return modes.some(m => dirty(this.get(scope, m)));
  }
  /** Single controller: second submit (double-tap/Enter/mode-switch race) is rejected. */
  async submit<T>(scope: DraftScope, mode: DraftMode, fn: (d: TransactionDraft) => Promise<T>): Promise<T> {
    const k = draftKey(scope, mode);
    if (this.submitting) throw new Error('submit-in-progress');
    this.submitting = k;
    const generation = this.epoch;
    try {
      const result = await fn(this.get(scope, mode));
      if (generation === this.epoch) this.update(scope, mode, empty(mode));
      return result;
    } catch (e) {
      if (generation === this.epoch) this.update(scope, mode, { error: e instanceof Error ? e.message : 'submit-failed' });
      throw e;
    } finally { this.submitting = null; }
  }
  get isSubmitting() { return this.submitting !== null; }
}
export const sharedDraftStore = new TransactionDraftStore();
