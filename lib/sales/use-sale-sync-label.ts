'use client';

import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/lib/db';

export function useSaleSyncLabel(id?: string): string {
  const status = useLiveQuery(async () => {
    if (!id) return null;
    try {
      const event = await db.events.get(id);
      return event?.type === 'deal_closed' ? { id, status: event.sync_status } : null;
    } catch { return null; }
  }, [id]);
  if (!id || status?.id !== id) return '本機已記 · 同步狀態待確認';
  switch (status.status) {
    case 'synced': return '已同步';
    case 'error': case 'conflict': return '本機已記 · 同步需處理';
    case 'pending': case 'local_only': return '本機已記 · 待同步';
    default: return '本機已記 · 同步狀態待確認';
  }
}
