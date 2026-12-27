import type { Market } from '@/types/db';
import { resolveMarketOperatingSession, type MarketOperatingSession } from './market-operating-session';
import { resolveMarketDetailReturn } from '@/lib/navigation/market-detail-route';

// Phase 1B (Mist V3): single pure resolver shared by today & markets entries.
// Entry passes only a task; URL never carries transaction/authorization data.
// sessionDate (business day) is decided by the operating session, separate
// from the calendar day being viewed and from actual record timestamps.
export const WORKSPACE_TASKS = ['quick-checkout', 'products', 'journal', 'registration', 'performance', 'costs'] as const;
export type WorkspaceTask = typeof WORKSPACE_TASKS[number];
export type WorkspaceZone = 'live' | 'overview' | 'manage' | 'records' | 'tasks' | 'arrangement';

export interface WorkspaceInput {
  market: Market;
  now?: Date;
  task?: string | null;
  returnTo?: string | null;
  isStaff?: boolean;
  /** Owner subscription allows recording. Staff rights are judged separately. */
  canRecord?: boolean;
  /** Historical day being viewed; must belong to this market, never a trade day. */
  viewDate?: string | null;
}
export interface WorkspaceResolution {
  session: MarketOperatingSession;
  sessionDate: string | null;
  zone: WorkspaceZone;
  task: WorkspaceTask | null;
  taskAllowed: boolean;
  disabledReason: string | null;
  safeReturn: { href: string; label: string };
  viewDate: string | null;
}

export function sanitizeWorkspaceTask(task?: string | null): WorkspaceTask | null {
  return task && (WORKSPACE_TASKS as readonly string[]).includes(task) ? task as WorkspaceTask : null;
}

function marketHasDate(market: Market, date: string): boolean {
  if (market.dates?.length) return market.dates.includes(date);
  return market.startDate <= date && market.endDate >= date;
}

export function resolveWorkspace(input: WorkspaceInput): WorkspaceResolution {
  const { market, isStaff = false, canRecord = false } = input;
  const session = resolveMarketOperatingSession(market, input.now ?? new Date());
  const task = sanitizeWorkspaceTask(input.task);
  const viewDate = input.viewDate && marketHasDate(market, input.viewDate) ? input.viewDate : null;
  const live = session.canRecordLiveActivity;
  const mayRecord = isStaff || canRecord;

  let zone: WorkspaceZone;
  if (isStaff) zone = live ? 'live' : session.workspacePhase === 'ended' ? 'records' : 'tasks';
  else if (!canRecord) zone = 'arrangement'; // free/unconfirmed: arrangement & journal only
  else zone = live ? 'live' : session.workspacePhase === 'ended' ? 'overview' : 'manage';

  let taskAllowed = true;
  let disabledReason: string | null = null;
  if (task === 'quick-checkout' || task === 'products') {
    if (!mayRecord) { taskAllowed = false; disabledReason = '目前身分或方案不開放記帳'; }
    else if (!live) { taskAllowed = false; disabledReason = session.message; }
  }
  if ((task === 'performance' || task === 'costs') && !canRecord && !isStaff) {
    taskAllowed = false; disabledReason = '目前方案不開放此檢視';
  }
  return {
    session, sessionDate: session.sessionDate, zone, task, taskAllowed,
    disabledReason, safeReturn: resolveMarketDetailReturn(input.returnTo), viewDate,
  };
}
