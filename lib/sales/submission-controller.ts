/**
 * Phase 2B submission controller (R06): one in-flight submit across modes,
 * unknown-result lock verified by original dealEventId (never re-record by
 * amount/time), photo retry isolated from the deal, pending-sync labelling.
 * Pure logic; persistence stays with existing recordDeal/event services.
 */
export type SubmitState = 'idle' | 'submitting' | 'unknown' | 'recorded';
export interface SubmitOutcome { dealEventId: string; pendingSync: boolean }

export class UnknownResultError extends Error {
  constructor(public dealEventId?: string) { super('submit-result-unknown'); }
}

export class SubmissionController {
  state: SubmitState = 'idle';
  private lockedDealEventId: string | null = null;
  private lastOutcome: SubmitOutcome | null = null;
  private scopeKey: string | null = null;
  private activeWorkspace = '';
  // No amounts, cart or user-facing state here. A sign-out clears all draft content,
  // but must not let a returning cashier resubmit an unresolved event.
  private readonly unresolved = new Map<string, { key: string | null; id: string | null }>();
  activateWorkspace(workspace: string) {
    if (this.activeWorkspace === workspace || this.state === 'submitting') return;
    this.lookup = null;
    if (this.state === 'unknown') {
      this.unresolved.set(this.activeWorkspace, { key: this.scopeKey, id: this.lockedDealEventId });
    }
    this.activeWorkspace = workspace;
    const pending = this.unresolved.get(workspace);
    this.unresolved.delete(workspace);
    this.state = pending ? 'unknown' : 'idle';
    this.scopeKey = pending?.key ?? null;
    this.lockedDealEventId = pending?.id ?? null;
    this.lastOutcome = null;
    this.notify();
  }
  belongsTo(workspace: string) { return this.activeWorkspace === workspace; }
  restore(workspace: string, key: string, id: string) {
    if (!this.belongsTo(workspace) || this.isLocked) return;
    this.state = 'unknown';
    this.scopeKey = key;
    this.lockedDealEventId = id;
    this.lastOutcome = null;
    this.notify();
  }
  resolveOriginal(workspace: string, id: string) {
    if (this.unresolved.get(workspace)?.id === id) this.unresolved.delete(workspace);
    if (this.belongsTo(workspace) && this.unknownDealEventId === id) {
      this.lookup = null;
      this.state = 'idle';
      this.lockedDealEventId = null;
    }
    this.notify();
  }
  isLockedFor(workspace: string) {
    return this.belongsTo(workspace) ? this.isLocked : this.unresolved.has(workspace);
  }
  private lookup: symbol | null = null;
  private listeners = new Set<() => void>();
  subscribe = (notify: () => void) => {
    this.listeners.add(notify);
    return () => { this.listeners.delete(notify); };
  };
  snapshot = () => this.state;
  private revision = 0;
  version = () => this.revision;
  private notify() {
    this.revision++;
    for (const notify of this.listeners) notify();
  }
  isUnresolvedFor(key: string) { return this.state === 'unknown' && this.scopeKey === key; }

  get isLocked() { return this.state === 'submitting' || this.state === 'unknown'; }
  get unknownDealEventId() { return this.state === 'unknown' ? this.lockedDealEventId : null; }

  /**
   * Run one submission. `revalidate` (session/role/time window) runs before
   * any write; rejection = known not-written, draft may retry.
   * If `fn` throws UnknownResultError, the order locks until verify() proves
   * by dealEventId whether it was recorded. Other errors = known failure.
   */
  async submit<T extends SubmitOutcome = SubmitOutcome>(
    fn: () => Promise<T>,
    opts: { revalidate?: () => boolean | Promise<boolean>; scopeKey?: string } = {},
  ): Promise<T> {
    if (this.isLocked) throw new Error('submit-in-progress');
    this.state = 'submitting';
    this.scopeKey = opts.scopeKey ?? null;
    this.lastOutcome = null;
    this.lockedDealEventId = null;
    this.notify();
    try {
      if (opts.revalidate && !(await opts.revalidate())) throw new Error('session-revalidation-failed');
      const outcome = await fn();
      if (!outcome.dealEventId) throw new UnknownResultError();
      this.state = 'recorded';
      this.lastOutcome = { dealEventId: outcome.dealEventId, pendingSync: outcome.pendingSync };
      this.lockedDealEventId = outcome.dealEventId;
      return outcome;
    } catch (e) {
      if (e instanceof UnknownResultError) {
        this.state = 'unknown';
        this.lockedDealEventId = e.dealEventId ?? null;
      } else {
        this.state = 'idle'; // known not-written: retry allowed, draft retained by caller
      }
      throw e;
    } finally { this.notify(); }
  }

  /** Resolve an unknown result by looking up the original dealEventId only. */
  async verify(lookup: (dealEventId: string, active: () => boolean) => Promise<boolean>): Promise<'recorded' | 'not-recorded' | 'still-unknown'> {
    if (this.state !== 'unknown') return this.state === 'recorded' ? 'recorded' : 'not-recorded';
    if (!this.lockedDealEventId) return 'still-unknown'; // no reliable ID: stay locked, guide manual check
    if (this.lookup) return 'still-unknown';
    const token = this.lookup = Symbol();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let found: boolean;
    try {
      found = await Promise.race([
        lookup(this.lockedDealEventId, () => this.lookup === token),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('sale-lookup-timeout')), 15000);
        }),
      ]);
      if (this.lookup !== token) return 'still-unknown';
    }
    catch { return 'still-unknown'; }
    finally {
      clearTimeout(timer);
      if (this.lookup === token) this.lookup = null;
    }
    if (found) {
      this.state = 'recorded';
      this.lastOutcome = { dealEventId: this.lockedDealEventId, pendingSync: true };
      this.notify();
      return 'recorded';
    }
    this.state = 'idle';
    this.lockedDealEventId = null;
    this.notify();
    return 'not-recorded';
  }

  /** Photo retry touches only the photo task; never re-records or re-deducts. */
  async retryPhotoOnly<T>(dealEventId: string, photoFn: (dealEventId: string) => Promise<T>): Promise<T> {
    if (!dealEventId) throw new Error('photo-retry-requires-deal-event-id');
    return photoFn(dealEventId);
  }

  reset() { if (!this.isLocked) { this.state = 'idle'; this.lockedDealEventId = null; this.lastOutcome = null; this.notify(); } }
  get outcome() { return this.lastOutcome; }
}

export const sharedSubmissionController = new SubmissionController();

/** O01/O05: local-recorded vs pending-sync are distinct labels, never fake zero. */
export function pendingSyncLabel(outcome: SubmitOutcome | null, online: boolean): string {
  if (!outcome) return '';
  return outcome.pendingSync || !online ? '本機已記 · 待同步' : '已記錄';
}

/** T11: only originally-deducted finite stock is restored on deletion. */
export function shouldRestoreStock(args: {
  canDetermineBackfill: boolean; wasBackfill: boolean; unlimitedStock?: boolean; stock?: number;
}): boolean {
  return args.canDetermineBackfill && !args.wasBackfill && !args.unlimitedStock && args.stock !== undefined;
}
