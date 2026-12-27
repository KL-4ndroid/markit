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

  get isLocked() { return this.state === 'submitting' || this.state === 'unknown'; }
  get unknownDealEventId() { return this.state === 'unknown' ? this.lockedDealEventId : null; }

  /**
   * Run one submission. `revalidate` (session/role/time window) runs before
   * any write; rejection = known not-written, draft may retry.
   * If `fn` throws UnknownResultError, the order locks until verify() proves
   * by dealEventId whether it was recorded. Other errors = known failure.
   */
  async submit(
    fn: () => Promise<SubmitOutcome>,
    opts: { revalidate?: () => boolean | Promise<boolean> } = {},
  ): Promise<SubmitOutcome> {
    if (this.isLocked) throw new Error('submit-in-progress');
    if (opts.revalidate && !(await opts.revalidate())) throw new Error('session-revalidation-failed');
    this.state = 'submitting';
    try {
      const outcome = await fn();
      this.state = 'recorded';
      this.lastOutcome = outcome;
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
    }
  }

  /** Resolve an unknown result by looking up the original dealEventId only. */
  async verify(lookup: (dealEventId: string) => Promise<boolean>): Promise<'recorded' | 'not-recorded' | 'still-unknown'> {
    if (this.state !== 'unknown') return this.state === 'recorded' ? 'recorded' : 'not-recorded';
    if (!this.lockedDealEventId) return 'still-unknown'; // no reliable ID: stay locked, guide manual check
    const found = await lookup(this.lockedDealEventId);
    if (found) {
      this.state = 'recorded';
      this.lastOutcome = { dealEventId: this.lockedDealEventId, pendingSync: true };
      return 'recorded';
    }
    this.state = 'idle';
    this.lockedDealEventId = null;
    return 'not-recorded';
  }

  /** Photo retry touches only the photo task; never re-records or re-deducts. */
  async retryPhotoOnly<T>(dealEventId: string, photoFn: (dealEventId: string) => Promise<T>): Promise<T> {
    if (!dealEventId) throw new Error('photo-retry-requires-deal-event-id');
    return photoFn(dealEventId);
  }

  reset() { if (!this.isLocked) { this.state = 'idle'; this.lockedDealEventId = null; } }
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
