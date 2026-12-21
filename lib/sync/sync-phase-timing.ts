import { beginLoginTracePhase, type TraceOutcome, type TraceCause } from './login-console-trace';
/** Local User Timing only; never sends data, URLs, IDs, tokens, or event payloads. */
const PREFIX = 'markit.sync.';
const MAX_PER_PHASE = 64;
type SyncPhase = 'sync.attempt' | 'sync.push' | 'sync.pull'
  | 'owner.local-settings' | 'owner.read-scope' | 'owner.market-access'
  | 'owner.local-markets' | 'owner.member-page' | 'owner.owned-market-page'
  | 'owner.event-download' | 'owner.event-page' | 'owner.hydration'
  | 'owner.hydration-local' | 'owner.hydration-page' | 'owner.hydration-write'
  | 'owner.replay' | 'owner.history-verification' | 'owner.reconciliation'
  | 'owner.cursor-read' | 'owner.cursor-write' | 'owner.canonicalize' | 'owner.full-restore' | 'owner.incremental'
  | 'sync.pending-before' | 'sync.pending-after'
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
export function startSyncPhase(phase: SyncPhase, cause?: TraceCause): (rowCount?: number, outcome?: TraceOutcome) => void {
  try {
    const clock = globalThis.performance;
    if (!clock || typeof clock.measure !== 'function') return () => undefined;
    const start = clock.now();
    const traceFinish = beginLoginTracePhase(phase, start, cause);
    let finished = false;
    return (rowCount?: number, outcome?: TraceOutcome) => {
      if (finished) return;
      finished = true;
      try {
        const end = clock.now();
        traceFinish(end, rowCount, outcome);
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
