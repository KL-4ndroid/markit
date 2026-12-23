import { CheckCircle2, CloudOff, Loader2, AlertCircle } from 'lucide-react';
import { getInitialSyncPresentation, type InitialSyncPresentationInput } from '@/lib/sync/initial-sync-presentation';

import type { SyncFailureDetails } from '@/lib/sync/sync-runtime-state';

export function InitialSyncContent({ input, error, failureDetails }: { input: InitialSyncPresentationInput; error?: string | null; failureDetails?: SyncFailureDetails }) {
  const view = getInitialSyncPresentation(input);
  const Icon = view.succeeded ? CheckCircle2 : view.offline ? CloudOff : view.failed ? AlertCircle : Loader2;
  return <div className="min-w-0 space-y-4 text-sm leading-6 [overflow-wrap:anywhere]">
    <div role="status" aria-live="polite" aria-atomic="true" className="flex items-start gap-3">
      <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${view.failed ? 'text-danger' : 'text-primary'} ${!view.failed && !view.offline && !view.succeeded ? 'animate-spin' : ''}`} aria-hidden="true" />
      <p className="min-w-0">{view.description}</p>
    </div>
    {view.progress && <div>
      <div role="progressbar" aria-label="目前同步步驟" aria-valuemin={0} aria-valuemax={view.progress.total} aria-valuenow={view.progress.current}
        className="h-2 overflow-hidden rounded-full bg-muted">
        <div className="h-full bg-primary transition-all" style={{width:`${view.progress.percentage}%`}} />
      </div>
      <p className="mt-2 text-xs text-muted-foreground">目前步驟：{view.progress.current} / {view.progress.total}</p>
    </div>}
    {error && view.failed && <p role="alert" className="rounded-xl bg-status-danger-bg p-3 text-danger">{error}</p>}
    {failureDetails && (view.failed || view.offline) && <div className="rounded-xl border p-3 text-xs" role="status">
      <p>安全錯誤碼：{failureDetails.code}</p>
      <p>最後成功階段：{failureDetails.lastCompletedPhase ?? '尚無'}</p>
      <p>失敗階段：{failureDetails.failedPhase ?? '未知'}</p>
      <details open><summary>診斷計數（依執行順序，非耗時）</summary>
        {Object.keys(failureDetails.phaseCounts ?? {}).length === 0 && <p>未取得計數</p>}
        {Object.entries(failureDetails.phaseCounts ?? {}).map(([phase, counts]) => <p key={phase}>{phase}: {counts.join(', ')}</p>)}
      </details>
      <details open><summary>失敗子階段</summary>
        {failureDetails.failedSubphases?.length ? failureDetails.failedSubphases.map(phase => <p key={phase}>{phase}</p>) : <p>未取得子階段</p>}
      </details>
      <details><summary>各階段耗時（毫秒，含巢狀階段）</summary>
        {Object.entries(failureDetails.phaseMs ?? {}).filter(([phase]) => !phase.startsWith('owner.history-field-') && !['owner.history-expected','owner.history-local','owner.history-missing','owner.history-extra','owner.history-unsynced','owner.history-mismatch','owner.history-invariant','owner.history-cloud-id','owner.history-cloud-duplicate','owner.history-cloud-status','owner.history-cloud-empty','owner.history-owner','owner.event-page-offset','owner.event-page-status','owner.event-duplicate','owner.event-missing-id','owner.event-order-inversion','owner.event-invalid-time','owner.accepted','owner.touched'].includes(phase)).map(([phase, ms]) => <p key={phase}>{phase}: {Math.round(ms)} ms</p>)}
      </details>
    </div>}
    {view.hint && <p className="text-xs text-muted-foreground">{view.hint}</p>}
  </div>;
}
