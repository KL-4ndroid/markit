import { isLoginTraceActive, beginLoginTracePhase, type TraceOutcome, type TraceCause, type TraceAttempt } from './login-console-trace';
/** Local User Timing only; never sends data, URLs, IDs, tokens, or event payloads. */
const PREFIX = 'markit.sync.';
const MAX_PER_PHASE = 64;
export type SyncPhase = 'sync.attempt' | 'sync.push' | 'sync.pull'
  | 'owner.local-settings' | 'owner.read-scope' | 'owner.market-access'
  | 'owner.local-markets' | 'owner.member-page' | 'owner.owned-market-page'
  | 'owner.event-page-offset' | 'owner.event-page-status' | 'owner.event-duplicate' | 'owner.event-missing-id' | 'owner.event-order-inversion' | 'owner.event-invalid-time'
  | 'owner.event-download' | 'owner.event-page' | 'owner.hydration'
  | 'owner.hydration-local' | 'owner.hydration-page' | 'owner.hydration-write'
  | 'owner.hydration-incomplete' | 'owner.verify-required' | 'owner.accepted' | 'owner.touched' | 'owner.lower-repair' | 'owner.revision-write' | 'cursor.write-inserted' | 'cursor.write-updated' | 'cursor.write-zero' | 'cursor.write-rejected' | 'owner.cursor-not-required' | 'owner.reconciliation-errors' | 'owner.replay' | 'owner.history-verification' | 'owner.reconciliation'
  | 'owner.history-cloud-id' | 'owner.history-cloud-duplicate' | 'owner.history-cloud-status' | 'owner.history-cloud-empty' | 'owner.history-owner'
  | 'owner.history-field-id' | 'owner.history-field-type' | 'owner.history-field-payload' | 'owner.history-field-actor_id' | 'owner.history-field-market_id' | 'owner.history-field-timestamp' | 'owner.history-field-sync_status' | 'owner.history-field-metadata'
  | 'owner.history-expected' | 'owner.history-local' | 'owner.history-missing' | 'owner.history-extra' | 'owner.history-unsynced' | 'owner.history-mismatch' | 'owner.history-invariant'
  | 'owner.cursor-read' | 'owner.cursor-write' | 'owner.canonicalize' | 'owner.full-restore' | 'owner.incremental'
  | 'sync.failure.cursor' | 'sync.failure.revision' | 'sync.failure.reconciliation' | 'sync.failure.history' | 'sync.failure.other' | 'sync.failure.lower-repair-scope' | 'sync.failure.lower-repair-access' | 'sync.failure.lower-repair-history' | 'sync.failure.lower-repair-state' | 'sync.failure.lower-repair-postcheck' | 'sync.failure.lower-repair-transaction' | 'sync.failure.lower-repair-quota' | 'sync.failure.lower-repair-data' | 'sync.failure.lower-repair-bulk' | 'sync.failure.lower-repair-unknown' | 'sync.failure.pending-after' | 'sync.failure.pending-before' | 'sync.failure.push' | 'sync.failure.pull' | 'sync.failure.network' | 'sync.failure.permission'
  | 'sync.pending-before' | 'sync.pending-after' | 'sync.pending-after-retry'
  | 'auth.sign-in' | 'auth.submit' | 'auth.initial-session' | 'role.resolve' | 'role.relationship'
  | 'role.owner-profile' | 'subscription.capabilities'
  | 'staff.market-read' | 'staff.product-read' | 'staff.event-read'
  | 'staff.market-write' | 'staff.product-write' | 'staff.event-write'
  | 'staff.rebuild-sales' | 'staff.reconciliation'
  | 'ui.home-ready' | 'ui.products-ready' | 'ui.navigation-ready'
  | 'ui.initial-dialog-visible' | 'ui.initial-dialog-hidden';

/** Successful stage completion; an attempt total is recorded even on failure.
 *  Do not let unavailable User Timing or browser quotas affect sync.
 */
export function startSyncPhase(phase: SyncPhase, cause?: TraceCause, attempt?: TraceAttempt | null): (rowCount?: number, outcome?: TraceOutcome) => void {
  try {
    const diagnosticOnly = phase.startsWith('cursor.write-') || ['owner.event-page-offset','owner.event-page-status','owner.event-duplicate','owner.event-missing-id','owner.event-order-inversion','owner.event-invalid-time'].includes(phase) || phase.startsWith('owner.history-') && phase !== 'owner.history-verification' ||
      ['owner.hydration-incomplete', 'owner.verify-required', 'owner.accepted', 'owner.touched', 'owner.lower-repair',
        'owner.revision-write', 'owner.cursor-not-required', 'owner.reconciliation-errors'].includes(phase);
    if (diagnosticOnly && !isLoginTraceActive()) return () => undefined;
    const clock = globalThis.performance;
    if (!clock || typeof clock.measure !== 'function') return () => undefined;
    const start = clock.now();
    const traceFinish = attempt === null ? () => undefined : beginLoginTracePhase(phase, start, cause, attempt);
    let finished = false;
    return (rowCount?: number, outcome?: TraceOutcome) => {
      if (finished) return;
      finished = true;
      try {
        const end = clock.now();
        traceFinish(end, rowCount, outcome);
        if (diagnosticOnly) return;
        const name = PREFIX + phase;
        if (clock.getEntriesByName(name, 'measure').length >= MAX_PER_PHASE) {
          clock.clearMeasures(name);
        }
        const detail = typeof rowCount === 'number' && Number.isSafeInteger(rowCount) && rowCount >= 0
          ? { rowCount } : undefined;
        clock.measure(name, { start, end, detail });
      } catch {
        // Diagnostics must never affect the data path.
      }
    };
  } catch {
    return () => undefined;
  }
}

export type SyncTiming = typeof startSyncPhase;
export function bindSyncTiming(attempt: TraceAttempt | undefined): SyncTiming {
  return (phase, cause) => startSyncPhase(phase, cause, attempt ?? null);
}

// The existing per-attempt guard is a unique capability, not a user identifier.
// Weak keys avoid retaining completed attempts or sharing ambient async state.
const guardTimings = new WeakMap<() => void, SyncTiming>();
export function associateSyncTiming(guard: () => void, timing: SyncTiming): void {
  guardTimings.set(guard, timing);
}
export function timingForSyncGuard(guard: () => void): SyncTiming {
  return guardTimings.get(guard) ?? startSyncPhase;
}
