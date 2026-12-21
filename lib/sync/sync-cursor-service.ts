import { startSyncPhase, type SyncTiming } from './sync-phase-timing';
import { db } from '@/lib/db';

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
export function bindCursorWriter(timing: SyncTiming): (lastSyncedCreatedAt: number) => Promise<void> {
  return lastSyncedCreatedAt => writeCursor(lastSyncedCreatedAt, timing);
}

export async function updateLastSyncTimestamp(lastSyncedCreatedAt: number): Promise<void> {
  return writeCursor(lastSyncedCreatedAt, startSyncPhase);
}

async function writeCursor(lastSyncedCreatedAt: number, timing: SyncTiming): Promise<void> {
  if (lastSyncedCreatedAt == null || !Number.isFinite(lastSyncedCreatedAt)) {
    timing('cursor.write-rejected')(undefined, 'error');
    console.error('[useSync] updateLastSyncTimestamp: invalid lastSyncedCreatedAt, refusing to advance cursor');
    return;
  }

  try {
    const settings = await db.settings.toArray();
    if (settings[0]) {
      const updated = await db.settings.update(settings[0].id!, {
        lastSyncAt: lastSyncedCreatedAt,
      });
      timing(updated === 1 ? 'cursor.write-updated' : 'cursor.write-zero')(undefined, updated === 1 ? 'success' : 'error');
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
    }
  } catch (error) {
    timing('cursor.write-rejected')(undefined, 'error');
    console.error('更新同步時間戳失敗:', error);
  }
}
