import { isSalesPaymentMethod, type SalesPaymentMethod } from './payment-methods';

export type DraftMode = 'quick' | 'products';
export interface DraftScope { userId?: string; brandId?: string; marketId: string; sessionDate?: string }
export interface TransactionDraft {
  mode: DraftMode; amount: number | null;
  items: Array<{ productId: string; quantity: number; unitPrice?: number }>;
  paymentMethod: SalesPaymentMethod; note: string; error: string | null;
}
const empty = (mode: DraftMode): TransactionDraft => ({ mode, amount: null, items: [], paymentMethod: 'cash', note: '', error: null });
export const draftKey = (s: DraftScope, mode: DraftMode) =>
  [s.userId ?? 'anon', s.brandId ?? 'default', s.marketId, s.sessionDate ?? 'today', mode].join('|');
export const preferenceKey = (userId = 'anon', brandId = 'default', deviceId = 'this-device') =>
  `mist-v3:mode-pref:${userId}|${brandId}|${deviceId}`;
export function parseModePreference(raw: unknown): DraftMode {
  return raw === 'products' || raw === 'quick' ? raw : 'quick'; // bad value -> quick (T09)
}

/** Two independent drafts + single submit lock. In-memory only: no URL/preference storage of trade content. */
export class TransactionDraftStore {
  private drafts = new Map<string, TransactionDraft>();
  private submitting: string | null = null;
  get(scope: DraftScope, mode: DraftMode): TransactionDraft {
    const k = draftKey(scope, mode);
    if (!this.drafts.has(k)) this.drafts.set(k, empty(mode));
    return this.drafts.get(k)!;
  }
  update(scope: DraftScope, mode: DraftMode, patch: Partial<Omit<TransactionDraft, 'mode'>>): TransactionDraft {
    const d = this.get(scope, mode);
    Object.assign(d, patch);
    if (!isSalesPaymentMethod(d.paymentMethod)) d.paymentMethod = 'cash';
    return d;
  }
  isDirty(scope: DraftScope, mode?: DraftMode): boolean {
    const modes: DraftMode[] = mode ? [mode] : ['quick', 'products'];
    return modes.some(m => { const d = this.get(scope, m);
      return d.amount != null || d.items.length > 0 || d.paymentMethod !== 'cash' || d.note !== ''; });
  }
  /** Single controller: second submit (double-tap/Enter/mode-switch race) is rejected. */
  async submit<T>(scope: DraftScope, mode: DraftMode, fn: (d: TransactionDraft) => Promise<T>): Promise<T> {
    const k = draftKey(scope, mode);
    if (this.submitting) throw new Error('submit-in-progress');
    this.submitting = k;
    try {
      const result = await fn(this.get(scope, mode));
      this.drafts.set(k, empty(mode)); // success clears only submitted draft
      return result;
    } catch (e) {
      this.get(scope, mode).error = e instanceof Error ? e.message : 'submit-failed'; // failure retains draft
      throw e;
    } finally { this.submitting = null; }
  }
  get isSubmitting() { return this.submitting !== null; }
}
export const sharedDraftStore = new TransactionDraftStore();
