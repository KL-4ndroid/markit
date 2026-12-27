import type { Market } from '@/types/db';
import { resolveMarketOperatingSession, type MarketOperatingSession } from './market-operating-session';
import { isReportDate, resolveMarketDetailReturn, sanitizeWorkspaceTask, type WorkspaceTask } from '@/lib/navigation/market-detail-route';
import { getDefaultOwnerMarketWorkspaceView, getDefaultStaffMarketWorkspaceView } from './market-workspace';
export { WORKSPACE_TASKS, sanitizeWorkspaceTask, type WorkspaceTask } from '@/lib/navigation/market-detail-route';

// Phase 1B (Mist V3): single pure resolver shared by today & markets entries.
// Entry passes only a task; URL never carries transaction/authorization data.
// sessionDate (business day) is decided by the operating session, separate
// from the calendar day being viewed and from actual record timestamps.
export type WorkspaceZone = 'live' | 'overview' | 'manage' | 'records' | 'tasks' | 'arrangement';

export interface WorkspaceInput {
  market: Market;
  now?: Date;
  /** Reuse the clock refreshed by useMarketOperatingSession in mounted views. */
  session?: MarketOperatingSession;
  task?: string | null;
  returnTo?: string | null;
  isStaff?: boolean;
  /** Owner subscription allows recording. Staff rights are judged separately. */
  canRecord?: boolean;
  staffCanRecordDeal?: boolean;
  staffCanReadSales?: boolean;
  canOpenPhotos?: boolean;
  /** Historical day being viewed; must belong to this market, never a trade day. */
  viewDate?: string | null;
}
export interface WorkspaceResolution {
  session: MarketOperatingSession;
  sessionDate: string | null;
  zone: WorkspaceZone;
  task: WorkspaceTask | null;
  taskAllowed: boolean;
  transactionMode?: 'preferred' | 'quick' | 'products';
  disabledReason: string | null;
  safeReturn: { href: string; label: string };
  viewDate: string | null;
}

function marketHasDate(market: Market, date: string): boolean {
  if (!isReportDate(date)) return false;
  if (market.dates?.length) return market.dates.includes(date);
  return market.startDate <= date && market.endDate >= date;
}

export function resolveWorkspace(input: WorkspaceInput): WorkspaceResolution {
  const { market, isStaff = false, canRecord = false } = input;
  const session = input.session ?? resolveMarketOperatingSession(market, input.now ?? new Date());
  const task = sanitizeWorkspaceTask(input.task);
  const viewDate = input.viewDate && marketHasDate(market, input.viewDate) ? input.viewDate : null;
  const live = session.canRecordLiveActivity;
  const mayRecord = isStaff ? input.staffCanRecordDeal === true : canRecord;
  const mayReview = isStaff ? input.staffCanReadSales === true : canRecord;

  let zone: WorkspaceZone;
  if (isStaff) zone = getDefaultStaffMarketWorkspaceView(session.workspacePhase);
  else if (!canRecord) zone = 'arrangement'; // free/unconfirmed: arrangement & journal only
  else zone = getDefaultOwnerMarketWorkspaceView(session.workspacePhase);

  let taskAllowed = true;
  let disabledReason: string | null = null;
  let transactionMode: WorkspaceResolution['transactionMode'];
  if (task === 'quick-checkout' || task === 'products' || task === 'checkout') {
    if (!mayRecord) { taskAllowed = false; disabledReason = '目前身分或方案不開放記帳'; }
    else if (!live) { taskAllowed = false; disabledReason = session.message; }
    else {
      zone = 'live';
      transactionMode = task === 'checkout' ? 'preferred' : task === 'products' ? 'products' : 'quick';
    }
  } else if (task === 'day-review' || task === 'performance' || task === 'costs') {
    if (!mayReview || (task === 'costs' && isStaff)) {
      taskAllowed = false; disabledReason = '目前身分或方案不開放此檢視';
    } else if (task === 'day-review' && !viewDate) {
      taskAllowed = false; disabledReason = '找不到這個營業日，請從場次選擇日期。';
    } else zone = isStaff ? 'records' : 'overview';
  } else if (task === 'registration') {
    if (zone !== 'arrangement') zone = isStaff ? 'tasks' : 'manage';
  } else if (task === 'journal' && !isStaff && canRecord) {
    zone = 'overview';
  } else if (task === 'pending-photos' && !input.canOpenPhotos) {
    taskAllowed = false; disabledReason = '目前身分或方案不開放補照片';
  }
  return {
    session, sessionDate: session.sessionDate, zone, task, taskAllowed, transactionMode,
    disabledReason, safeReturn: resolveMarketDetailReturn(input.returnTo), viewDate,
  };
}
