import { startSyncPhase, type SyncTiming } from './sync-phase-timing';
import { db } from '@/lib/db';

export interface CursorWriteResult { persisted: boolean; timestamp: number; }

/**
 * Get the last synced cloud events.created_at cursor from local settings.
 */
export async function getLastSyncTimestamp(): Promise<number | null> {
  try {
    const settings = await db.settings.toArray();
    return settings[0]?.lastSyncAt || null;
  } catch {
    return null;
  }
}

/**
 * Clear the local cloud event cursor while preserving user preferences.
 */
export async function clearLastSyncTimestamp(): Promise<void> {
  try {
    const settings = await db.settings.toArray();
    if (settings[0]) {
      await db.settings.update(settings[0].id!, {
        lastSyncAt: undefined,
      });
    }
  } catch (error) {
    console.error('[useSync] clearLastSyncTimestamp: failed to clear settings cursor', error);
  }
}

/**
 * Update the local sync cursor with the max processed cloud events.created_at timestamp.
 */
export function bindCursorWriter(timing: SyncTiming): (lastSyncedCreatedAt: number) => Promise<CursorWriteResult> {
  return lastSyncedCreatedAt => writeCursor(lastSyncedCreatedAt, timing);
}

export async function updateLastSyncTimestamp(lastSyncedCreatedAt: number): Promise<CursorWriteResult> {
  return writeCursor(lastSyncedCreatedAt, startSyncPhase);
}

async function writeCursor(lastSyncedCreatedAt: number, timing: SyncTiming): Promise<CursorWriteResult> {
  if (lastSyncedCreatedAt == null || !Number.isFinite(lastSyncedCreatedAt)) {
    timing('cursor.write-rejected')(undefined, 'error');
    console.error('[useSync] updateLastSyncTimestamp: invalid lastSyncedCreatedAt, refusing to advance cursor');
    return { persisted: false, timestamp: lastSyncedCreatedAt };
  }

  try {
    const settings = await db.settings.toArray();
    if (settings[0]) {
      const updated = settings[0].id == null ? (await db.settings.put({ ...settings[0], id: 1, lastSyncAt: lastSyncedCreatedAt } as never), 1) : await db.settings.update(settings[0].id, {
        lastSyncAt: lastSyncedCreatedAt,
      });
      timing(updated === 1 ? 'cursor.write-updated' : 'cursor.write-zero')(undefined, updated === 1 ? 'success' : 'error');
      return { persisted: updated === 1 || settings[0].lastSyncAt === lastSyncedCreatedAt, timestamp: lastSyncedCreatedAt };
    } else {
      // No settings row yet (home/login path never initializes one):
      // create the default row carrying the cursor instead of dropping it.
      await db.settings.add({
        theme: 'auto',
        language: 'zh-TW',
        defaultCurrency: 'TWD',
        enableNotifications: true,
        autoBackup: false,
        updatedAt: Date.now(),
        lastSyncAt: lastSyncedCreatedAt,
      });
      timing('cursor.write-inserted')();
      return { persisted: true, timestamp: lastSyncedCreatedAt };
    }
  } catch (error) {
    timing('cursor.write-rejected')(undefined, 'error');
    console.error('更新同步時間戳失敗:', error); try { await db.settings.put({ id: 1, theme: 'auto', language: 'zh-TW', defaultCurrency: 'TWD', enableNotifications: true, autoBackup: false, updatedAt: Date.now(), lastSyncAt: lastSyncedCreatedAt } as never); return { persisted: true, timestamp: lastSyncedCreatedAt }; } catch {}
    return { persisted: false, timestamp: lastSyncedCreatedAt };
  }
}
