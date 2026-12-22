// Next replaces public build metadata at compile time. Standalone browser
// fixtures do not have a Node process global; diagnostics must still load.
function readTraceBuildMetadata() {
  try {
    const version = process.env.NEXT_PUBLIC_APP_VERSION?.trim() || 'development';
    const commit = process.env.NEXT_PUBLIC_APP_COMMIT_SHA || '';
    return { versionLabel: commit ? `${version} (${commit})` : version, commitSha: commit };
  } catch {
    return { versionLabel: 'development', commitSha: '' };
  }
}
const APP_METADATA = readTraceBuildMetadata();

export type TraceOutcome = 'finished' | 'success' | 'pending' | 'error' | 'cancelled' | 'network' | 'permission' | 'unexpected';
// Fixed vocabulary only: no identifiers, tokens, URLs or arbitrary strings.
const TRACE_CAUSES = [
  'role.initial', 'role.identity_changed', 'role.app_resumed', 'role.role_invalidated', 'role.manual_retry',
  'capability.provider', 'capability.analytics', 'capability.team', 'capability.settlement', 'capability.unspecified',
] as const;
export type TraceCause = typeof TRACE_CAUSES[number];
const traceCauses = new Set<string>(TRACE_CAUSES);
const LIMIT = 600;
const RESOURCE_LIMIT = 300;
export type TraceAttempt = { readonly capture: object; readonly attempt: number; readonly login: number | null; readonly generation: number };
type Phase = { attempt?: TraceAttempt; login?: number; phase: string; cause?: TraceCause; start: number; end?: number; rows?: number; outcome?: TraceOutcome };
type LongTask = { start: number; duration: number };
type Capture = {
  start: number; end?: number; live: boolean; phases: Phase[]; dropped: number;
  longTasks: LongTask[]; droppedLongTasks: number; observer?: PerformanceObserver;
  longTaskSupported: boolean;
};
let capture: Capture | undefined;
let attemptCounter = 0;
let loginCounter = 0;
let currentLogin: number | null = null;
export function createTraceAttempt(generation: number): TraceAttempt | undefined {
  if (!capture || capture.end !== undefined) return;
  return { capture, attempt: ++attemptCounter, login: currentLogin, generation };
}
const ms = (value: number) => Math.round(value * 10) / 10;
const validCount = (value?: number): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const validOutcomes = new Set<TraceOutcome>(['finished','success','pending','error','cancelled','network','permission','unexpected']);
// Fixed endpoint labels only. Never export a URL, host, path parameter, query, header, body, error message or account identifier.
const restLabels = new Set(['owner_accessible_events','owner_accessible_markets','market_members','staff_relationships','profiles','staff_accessible_markets','staff_accessible_products','staff_accessible_events','events','settings','user_settings','products','markets']);
export function classifyTraceResource(name: string): string {
  try {
    const path = new URL(name).pathname;
    const match = path.match(/\/rest\/v1\/([^/]+)\/?$/);
    if (match && restLabels.has(match[1])) return 'rest.' + match[1];
    if (/\/rest\/v1\/rpc\/read_subscription_data_scope\/?$/.test(path)) return 'rpc.read_subscription_data_scope';
    if (/\/auth\/v1\/token\/?$/.test(path)) return 'auth.token';
    if (/\/auth\/v1\/user\/?$/.test(path)) return 'auth.user';
    if (/\/auth\/v1\/logout\/?$/.test(path)) return 'auth.logout';
    if (/^\/api\/account-capabilities\/?$/.test(path)) return 'app.api.account-capabilities';
    if (/^\/api\/operational-events\/sync\/?$/.test(path)) return 'app.api.operational-events.sync';
    if (/^\/api\/product-cover-photo\/capability\/?$/.test(path)) return 'app.api.product-cover-photo.capability';
    if (/^\/api\/health\/?$/.test(path)) return 'app.api.health';
    if (/\/api\//.test(path)) return 'app.api';
    if (/\.js$/.test(path)) return 'asset.js';
    if (/\.css$/.test(path)) return 'asset.css';
    if (/\.(woff2?|ttf)$/.test(path)) return 'asset.font';
  } catch { /* Unsupported URL is deliberately anonymous. */ }
  return 'other';
}

function collectLongTasks(target: Capture, entries: PerformanceEntry[]) {
  for (const entry of entries) {
    if (entry.startTime < target.start || (target.end !== undefined && entry.startTime + entry.duration > target.end)) continue;
    if (target.longTasks.length >= LIMIT) { target.droppedLongTasks++; continue; }
    target.longTasks.push({ start: entry.startTime, duration: entry.duration });
  }
}

function start(options: { live?: boolean } = {}) {
  capture?.observer?.disconnect();
  const target: Capture = { start: performance.now(), live: options.live === true, phases: [], dropped: 0,
    longTasks: [], droppedLongTasks: 0, longTaskSupported: false };
  capture = target;
  attemptCounter = 0; loginCounter = 0; currentLogin = null;
  try {
    if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
      target.observer = new PerformanceObserver(list => collectLongTasks(target, list.getEntries()));
      target.observer.observe({ entryTypes: ['longtask'] });
      target.longTaskSupported = true;
    }
  } catch { target.observer?.disconnect(); target.observer = undefined; }
  console.info('[MARKIT LOGIN TRACE] started; perform login, then run markitLoginTrace.report()');
}

export function isLoginTraceActive(): boolean {
  return !!capture && capture.end === undefined;
}

export function beginLoginTracePhase(phase: string, at: number, cause?: TraceCause, attempt?: TraceAttempt): (end: number, rows?: number, outcome?: TraceOutcome) => void {
  const target = capture;
  if (!target || target.end !== undefined || (attempt && attempt.capture !== target)) return () => undefined;
  if (target.phases.length >= LIMIT) { target.dropped++; return () => undefined; }
  if (phase === 'auth.submit') currentLogin = ++loginCounter;
  const record: Phase = { phase, start: at, ...(attempt ? { attempt } : {}), ...(phase === 'auth.submit' ? { login: currentLogin! } : {}), ...(cause && traceCauses.has(cause) ? { cause } : {}) };
  target.phases.push(record);
  if (target.live) console.info('[MARKIT LOGIN TRACE] start', phase, ms(at - target.start));
  return (end, rows, outcome) => {
    if (capture !== target || target.end !== undefined || record.end !== undefined) return;
    record.end = end;
    if (validCount(rows)) record.rows = rows;
    record.outcome = outcome && validOutcomes.has(outcome) ? outcome : 'finished';
    if (target.live) console.info('[MARKIT LOGIN TRACE] end', phase, ms(end - at), record.outcome, record.rows ?? '');
  };
}

function snapshot() {
  const target = capture;
  if (!target) return { schema: 'markit-login-trace-v1', error: 'not_started', version: APP_METADATA.versionLabel };
  const end = target.end ?? performance.now();
  if (target.observer) collectLongTasks(target, target.observer.takeRecords());
  const allResources = (performance.getEntriesByType('resource') as PerformanceResourceTiming[])
    .filter(e => e.startTime >= target.start && e.responseEnd <= end)
    .sort((a,b) => a.startTime - b.startTime);
  const resources = allResources.slice(0, RESOURCE_LIMIT).map(e => ({
    endpoint: classifyTraceResource(e.name), startMs: ms(e.startTime - target.start), durationMs: ms(e.duration),
    ttfbMs: e.requestStart > 0 && e.responseStart >= e.requestStart ? ms(e.responseStart - e.requestStart) : null,
    transferBytes: e.transferSize > 0 ? e.transferSize : null,
    encodedBytes: e.encodedBodySize > 0 ? e.encodedBodySize : null,
    decodedBytes: e.decodedBodySize > 0 ? e.decodedBodySize : null,
    status: e.responseStatus > 0 ? e.responseStatus : null,
  }));
  const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
  const phases = target.phases.map((p, index) => ({
    sequence: index + 1, phase: p.phase, ...(p.attempt ? { attempt: p.attempt.attempt, login: p.attempt.login, generation: p.attempt.generation } : p.login !== undefined ? { login: p.login } : {}), ...(p.cause ? { cause: p.cause } : {}), startMs: ms(p.start - target.start),
    endMs: p.end === undefined ? null : ms(p.end - target.start),
    durationMs: ms((p.end ?? end) - p.start),
    outcome: p.end === undefined ? 'unfinished' : p.outcome,
    ...(p.rows === undefined ? {} : { rowCount: p.rows }),
  }));
  const attemptSummaries = [...new Set(phases.flatMap(p => 'attempt' in p ? [p.attempt] : []))].map(attempt => {
    const entries = phases.filter(p => 'attempt' in p && p.attempt === attempt);
    const completed = entries.filter(p => p.endMs !== null).sort((a,b) => (a.endMs ?? 0) - (b.endMs ?? 0));
    const successes = completed.filter(p => p.outcome === 'success' || p.outcome === 'finished');
    const failures = completed.filter(p => p.outcome === 'error' || p.outcome === 'unexpected' || p.outcome === 'network' || p.outcome === 'permission');
    return { attempt, lastCompletedPhase: successes[successes.length - 1]?.phase ?? null,
      failedPhases: failures.map(p => p.phase), errorCode: failures.find(p => p.phase.startsWith('sync.failure.'))?.phase ?? null };
  });
  return {
    attemptSummaries,
    schema: 'markit-login-trace-v1', version: APP_METADATA.versionLabel, commit: APP_METADATA.commitSha || null,
    capture: target.end === undefined ? 'running' : 'stopped', durationMs: ms(end - target.start),
    pageNavigation: nav ? { type: nav.type, responseStartMs: ms(nav.responseStart), domContentLoadedMs: ms(nav.domContentLoadedEventEnd), loadMs: ms(nav.loadEventEnd) } : null,
    phases, droppedPhases: target.dropped, resources, droppedResources: Math.max(0, allResources.length - RESOURCE_LIMIT),
    longTaskSupported: target.longTaskSupported,
    longTasks: target.longTasks.map(e => ({ startMs: ms(e.start - target.start), durationMs: ms(e.duration) })),
    droppedLongTasks: target.droppedLongTasks,
    limitations: ['UI milestones are React effect timestamps, not paint or verified input latency.',
      'Overlapping phase durations must not be summed. finished means returned, not necessarily success.',
      'Resource timing excludes requests started before capture and requests not yet completed; browser buffer limits may omit entries.',
      'Null resource sizes/status/TTFB may reflect cross-origin restrictions or cache; not proof of zero.',
      'Only the current document is captured; reload discards the trace. No raw URLs, credentials, account IDs, payloads or error text are exported.'],
  };
}
function report() {
  const json = JSON.stringify(snapshot(), null, 2);
  console.log('[MARKIT LOGIN TRACE REPORT]\n' + json);
  return json;
}
function stop() {
  if (capture && capture.end === undefined) {
    capture.end = performance.now();
    if (capture.observer) collectLongTasks(capture, capture.observer.takeRecords());
    capture.observer?.disconnect();
  }
  return report();
}
export const loginConsoleTrace = { start, snapshot, report, stop };
export function installLoginConsoleTrace() {
  if (typeof window === 'undefined') return;
  try {
    (window as Window & { markitLoginTrace?: typeof loginConsoleTrace }).markitLoginTrace = loginConsoleTrace;
  } catch { /* Optional diagnostics must not affect authentication. */ }
}
