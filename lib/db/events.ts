/**
 * Féria - 事件溯源核心邏輯
 * 
 * 本檔案實作事件溯源 (Event Sourcing) 的核心功能
 * 所有資料變更都透過事件記錄，確保完整的歷史追蹤
 */

import { db, generateUUID } from './index';
import {
  pickMarketId,
  productCreatedPayloadToLocal,
} from '@/lib/data-mappers';
import {
  checkBackupIntegrity,
  type BackupData,
} from './integrity';
import { assertFreshStaffCapability } from '@/lib/permissions/role-freshness';
import { putPending } from '@/lib/platform/pending-sale';
import { shouldRestoreStock } from '@/lib/sales/submission-controller';
import { assertBackfillSale, assertLiveSale, type SaleWriteGuard } from '@/lib/sales/live-sale-guard';
import {
  getDealClosedManualProjection,
  getDealClosedMode,
  getDealClosedTransactionDate,
  getDealClosedRecordTimestamp,
} from './deal-closed-projection';
import { isBackfillDealEvent } from '@/lib/events/event-read-model';
import { timestampToLocalDateString } from '@/lib/time-utils';
import { readMarketRegion, marketRegionFieldsToLocal } from '@/lib/markets/market-region';
import { assertMarketRegionWriteReady } from '@/lib/markets/market-region-rollout';
import { assertPaymentDeadlineWriteReady, readPaymentDeadline, paymentDeadlineFieldsToLocal } from '@/lib/markets/market-payment-deadline';
import type {
  Event,
  EventType,
  EventPayloadMap,
  EventHandler,
  Market,
  MarketCreatedPayload,
  MarketStatusChangedPayload,
  ProductCreatedPayload,
  ProductUpdatedPayload,
  InteractionRecordedPayload,
  InteractionDeletedPayload,
  DealClosedPayload,
  DealDeletedPayload,
  DailyStats,
  Settings,
  OperationScheduleCreatedPayload,
  OperationScheduleIdPayload,
  OperationScheduleUpdatedPayload,
  VenueCreatedPayload,
  VenueIdPayload,
  VenueUpdatedPayload,
} from '@/types/db';

/**
 * 事件處理器映射表
 * 將事件類型映射到對應的處理函數
 */
export const eventHandlers: Partial<Record<EventType, EventHandler>> = {};

/**
 * 註冊事件處理器
 * 用於擴充新的事件類型處理邏輯
 */
export function registerEventHandler(type: EventType, handler: EventHandler): void {
  eventHandlers[type] = handler;
}

type ProductSoldEntry = DailyStats['productsSold'][number];

type EventPayload = EventPayloadMap[EventType] | Record<string, unknown>;

function finiteNumber(value: unknown, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function nonNegativeNumber(value: unknown, fallback = 0): number {
  return Math.max(0, finiteNumber(value, fallback));
}

function safeProductsSold(value: unknown): ProductSoldEntry[] {
  return Array.isArray(value) ? value : [];
}

function prepareEventForInsert(
  type: EventType,
  payload: EventPayload
): { payload: EventPayload; market_id?: string } {
  if (!payload || typeof payload !== 'object') {
    return { payload };
  }

  const record = payload as Record<string, unknown>;

  if (type === 'market_created') {
    const marketId = pickMarketId(record) || generateUUID();
    return {
      payload: {
        ...record,
        marketId,
      },
      market_id: marketId,
    };
  }

  if (type === 'product_created') {
    const productPayload = productCreatedPayloadToLocal(record as ProductCreatedPayload & Record<string, unknown>);
    const productId = productPayload.productId || generateUUID();
    return {
      payload: {
        ...productPayload,
        productId,
      },
      market_id: pickMarketId(productPayload),
    };
  }

  return {
    payload,
    market_id: pickMarketId(record),
  };
}

function assertRecord(payload: EventPayload, type: EventType): Record<string, unknown> {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(`Invalid ${type} payload: expected an object`);
  }

  return payload as Record<string, unknown>;
}

function assertString(value: unknown, field: string, type: EventType): void {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new Error(`Invalid ${type} payload: missing ${field}`);
  }
}

function assertNumber(value: unknown, field: string, type: EventType): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Invalid ${type} payload: ${field} must be a finite number`);
  }
}

function assertMarketId(record: Record<string, unknown>, type: EventType): void {
  if (!pickMarketId(record)) {
    throw new Error(`Invalid ${type} payload: missing market_id`);
  }
}

function validateEventPayload(type: EventType, payload: EventPayload): void {
  const record = assertRecord(payload, type);

  switch (type) {
    case 'market_created':
      assertString(record.name, 'name', type);
      assertString(record.location, 'location', type);
      assertString(record.startDate ?? record.start_date, 'startDate', type);
      assertString(record.endDate ?? record.end_date, 'endDate', type);
      assertNumber(record.registrationFee ?? record.registration_fee, 'registrationFee', type);
      assertNumber(record.boothCost ?? record.booth_cost, 'boothCost', type);
      return;

    case 'venue_created':
      assertString(record.venueId, 'venueId', type);
      assertString(record.name, 'name', type);
      assertString(record.status, 'status', type);
      return;

    case 'venue_updated':
      assertString(record.venueId, 'venueId', type);
      if (!record.updates || typeof record.updates !== 'object' || Array.isArray(record.updates)) {
        throw new Error(`Invalid ${type} payload: updates must be an object`);
      }
      return;

    case 'venue_archived':
      assertString(record.venueId, 'venueId', type);
      return;

    case 'operation_schedule_created':
      assertString(record.scheduleId, 'scheduleId', type);
      assertString(record.venueId, 'venueId', type);
      assertString(record.timezone, 'timezone', type);
      assertString(record.status, 'status', type);
      assertNumber(record.revision, 'revision', type);
      if (!record.recurrence || typeof record.recurrence !== 'object' || Array.isArray(record.recurrence)) {
        throw new Error(`Invalid ${type} payload: recurrence must be an object`);
      }
      if (!record.defaults || typeof record.defaults !== 'object' || Array.isArray(record.defaults)) {
        throw new Error(`Invalid ${type} payload: defaults must be an object`);
      }
      return;

    case 'operation_schedule_updated':
      assertString(record.scheduleId, 'scheduleId', type);
      if (!record.updates || typeof record.updates !== 'object' || Array.isArray(record.updates)) {
        throw new Error(`Invalid ${type} payload: updates must be an object`);
      }
      return;

    case 'operation_schedule_paused':
    case 'operation_schedule_resumed':
    case 'operation_schedule_archived':
      assertString(record.scheduleId, 'scheduleId', type);
      return;

    case 'market_updated':
      assertMarketId(record, type);
      if (!record.updates || typeof record.updates !== 'object' || Array.isArray(record.updates)) {
        throw new Error(`Invalid ${type} payload: updates must be an object`);
      }
      return;

    case 'market_status_changed':
      assertMarketId(record, type);
      assertString(record.oldStatus, 'oldStatus', type);
      assertString(record.newStatus, 'newStatus', type);
      return;

    case 'market_started':
    case 'market_ended':
    case 'market_deleted':
      assertMarketId(record, type);
      return;

    case 'product_created':
      assertString(record.name, 'name', type);
      assertString(record.category, 'category', type);
      assertNumber(record.price, 'price', type);
      return;

    case 'product_updated':
      assertString(record.productId, 'productId', type);
      if (!record.updates || typeof record.updates !== 'object' || Array.isArray(record.updates)) {
        throw new Error(`Invalid ${type} payload: updates must be an object`);
      }
      return;

    case 'product_deleted':
      assertString(record.productId, 'productId', type);
      return;

    case 'interaction_recorded':
      assertMarketId(record, type);
      assertString(record.type, 'type', type);
      return;

    case 'interaction_deleted':
      assertString(record.eventId, 'eventId', type);
      assertMarketId(record, type);
      return;

    case 'deal_closed':
      assertMarketId(record, type);
      assertNumber(record.totalAmount, 'totalAmount', type);
      if (record.isManualEntry === true) return;
      if (!Array.isArray(record.items)) {
        throw new Error(`Invalid ${type} payload: items must be an array`);
      }
      for (const [index, item] of record.items.entries()) {
        const saleItem = item as Record<string, unknown>;
        assertString(saleItem.productId, `items[${index}].productId`, type);
        assertNumber(saleItem.quantity, `items[${index}].quantity`, type);
        assertNumber(saleItem.price, `items[${index}].price`, type);
        if ((saleItem.quantity as number) <= 0) {
          throw new Error(`Invalid ${type} payload: items[${index}].quantity must be greater than zero`);
        }
      }
      return;

    case 'deal_deleted':
      assertString(record.eventId, 'eventId', type);
      assertMarketId(record, type);
      assertString(record.dealDate, 'dealDate', type);
      assertNumber(record.totalAmount, 'totalAmount', type);
      assertNumber(record.totalCost, 'totalCost', type);
      assertNumber(record.dealCount, 'dealCount', type);
      return;

    case 'field_note_created':
    case 'field_note_updated':
      assertMarketId(record, type);
      assertString(record.noteId, 'noteId', type);
      assertString(record.text, 'text', type);
      return;

    case 'field_note_deleted':
      assertMarketId(record, type);
      assertString(record.noteId, 'noteId', type);
      return;

    case 'checklist_item_created':
      assertMarketId(record, type);
      assertString(record.itemId, 'itemId', type);
      assertString(record.text, 'text', type);
      if (record.completed !== undefined && typeof record.completed !== 'boolean') {
        throw new Error(`Invalid ${type} payload: completed must be a boolean`);
      }
      return;

    case 'checklist_item_updated':
      assertMarketId(record, type);
      assertString(record.itemId, 'itemId', type);
      if (record.text !== undefined) assertString(record.text, 'text', type);
      if (record.completed !== undefined && typeof record.completed !== 'boolean') {
        throw new Error(`Invalid ${type} payload: completed must be a boolean`);
      }
      if (record.text === undefined && record.completed === undefined) {
        throw new Error(`Invalid ${type} payload: text or completed is required`);
      }
      return;

    case 'checklist_item_deleted':
      assertMarketId(record, type);
      assertString(record.itemId, 'itemId', type);
      return;

    case 'settings_updated':
      return;
  }
}

export function mergeProductsSold(
  existing: ProductSoldEntry[] = [],
  additions: ProductSoldEntry[] = []
): ProductSoldEntry[] {
  const merged = new Map<string, ProductSoldEntry>();

  for (const item of existing) {
    merged.set(item.productId, { ...item });
  }

  for (const item of additions) {
    const current = merged.get(item.productId);
    merged.set(item.productId, {
      productId: item.productId,
      quantity: (current?.quantity || 0) + item.quantity,
      revenue: (current?.revenue || 0) + item.revenue,
    });
  }

  return [...merged.values()];
}

export function subtractProductsSold(
  existing: ProductSoldEntry[] = [],
  removals: ProductSoldEntry[] = []
): ProductSoldEntry[] {
  const merged = new Map<string, ProductSoldEntry>();

  for (const item of existing) {
    merged.set(item.productId, { ...item });
  }

  for (const item of removals) {
    const current = merged.get(item.productId);
    if (!current) continue;

    const quantity = Math.max(0, current.quantity - item.quantity);
    const revenue = Math.max(0, current.revenue - item.revenue);

    if (quantity > 0 || revenue > 0) {
      merged.set(item.productId, {
        productId: item.productId,
        quantity,
        revenue,
      });
    } else {
      merged.delete(item.productId);
    }
  }

  return [...merged.values()];
}

/**
 * 核心函數：記錄事件（UUID 版本）- 優化版本
 * 
 * 這是整個事件溯源系統的核心函數
 * 流程：
 * 1. 接收一個事件
 * 2. 生成 UUID（如果沒有提供）
 * 3. 寫入 events 表（不可變記錄）
 * 4. 根據事件類型調用對應的處理器更新快照表
 * 5. 使用 transaction 確保原子性操作
 * 
 * @param type - 事件類型
 * @param payload - 事件資料
 * @param eventId - 可選的事件 ID（用於同步）
 * @returns 事件 ID（UUID）
 */
export async function recordEvent(type: 'deal_closed', payload: DealClosedPayload, eventId: string, guard: SaleWriteGuard): Promise<string>;
export async function recordEvent<T extends EventType>(
  type: T,
  payload: EventPayloadMap[T],
  eventId?: string
): Promise<string>;
export async function recordEvent(
  type: EventType,
  payload: Record<string, unknown>,
  eventId?: string
): Promise<string>;
export async function recordEvent(
  type: EventType,
  payload: EventPayload,
  eventId?: string,
  guard?: SaleWriteGuard
): Promise<string> {
  try {
    // 確保資料庫已開啟
    if (!db.isOpen()) {
      await db.open();
    }

    // 生成或使用提供的 UUID
    const id = eventId || generateUUID();

    // ✅ 獲取真實的用戶 ID（用於同步）
    let actor_id = 'local'; // 預設值
    let authenticatedUserId: string | null = null;
    if (typeof window !== 'undefined') {
      let offline = false;
      try {
        const { supabase } = await import('@/lib/supabase/client');
        const { data: { user }, error } = await supabase.auth.getUser();
        offline = error?.name === 'AuthRetryableFetchError';
        if (user) {
          actor_id = user.id;
          authenticatedUserId = user.id;
        }
      } catch (error) {
        offline = error instanceof TypeError || (error instanceof Error && error.name === 'AuthRetryableFetchError');
        console.warn('⚠️ 暫時無法連線核對用戶 ID');
      }
      // A rejected or missing session is different from an unreachable server.
      if (guard && !authenticatedUserId && !offline) throw new Error('sale-context-changed');
    }

    // A guarded sale comes from a signed-in workspace. Never leave it for the
    // next account on this device to claim when connectivity returns.
    if (guard) {
      if (type !== 'deal_closed' || id !== guard.eventId || !guard.stillAuthorized() ||
          (authenticatedUserId && authenticatedUserId !== guard.scope.userId)) throw new Error('sale-context-changed');
      actor_id = authenticatedUserId = guard.scope.userId;
    }

    // 補登保留交易日期；當天補登不得晚於真正記錄時間。
    if (authenticatedUserId) {
      assertFreshStaffCapability({
        userId: authenticatedUserId,
        eventType: type,
        payload,
      });
    }

    validateEventPayload(type, payload);
    assertMarketRegionWriteReady(type, payload as Record<string, unknown>);
    assertPaymentDeadlineWriteReady(type, payload as Record<string, unknown>);
    if (type === 'market_updated') {
      const updatePayload = payload as { market_id: string; updates: Record<string, unknown> };
      if (readPaymentDeadline(updatePayload.updates)) {
        const target = await db.markets.get(updatePayload.market_id);
        if (target?.sessionOrigin === 'schedule') throw new Error('固定營業不設定報名繳費期限');
      }
    }

    let timestamp = Date.now();
    
    if (type === 'deal_closed' && payload && typeof payload === 'object') {
      const dealPayload = payload as unknown as DealClosedPayload;
      
      timestamp = getDealClosedRecordTimestamp(dealPayload, timestamp);
    }

    // A server-created checklist snapshot may be slightly ahead of this device's
    // clock. Preserve causal ordering so an immediate edit/toggle/delete is not
    // replayed before the item it changes. Historical events stay untouched.
    if (type === 'checklist_item_updated' || type === 'checklist_item_deleted') {
      const checklistPayload = payload as Record<string, unknown>;
      const marketId = pickMarketId(checklistPayload);
      const itemId = checklistPayload.itemId;
      if (marketId && typeof itemId === 'string') {
        const prior = await db.events.where('market_id').equals(marketId)
          .filter(event => event.type.startsWith('checklist_item_')
            && event.payload?.itemId === itemId).toArray();
        for (const event of prior) {
          if (Number.isFinite(event.timestamp)) timestamp = Math.max(timestamp, event.timestamp + 1);
        }
      }
    }

    const preparedEvent = prepareEventForInsert(type, payload);

    // 建立事件物件
    const event: Event<EventPayload> = {
      id,
      type,
      payload: preparedEvent.payload,
      timestamp,
      actor_id, // ✅ 使用真實的用戶 ID
      sync_status: 'local_only',
      metadata: {
        version: '1.0.0',
      },
    };

    // ✅ 優化：使用 transaction 確保原子性，並減少不必要的等待
    event.market_id = preparedEvent.market_id ?? pickMarketId(preparedEvent.payload);

    await db.transaction(
      'rw',
      [db.events, db.markets, db.products, db.dailyStats, db.venues, db.operationSchedules],
      async () => {
        // A second tab, role refresh or clock change can invalidate a sale after the form check.
        // Validate against the same snapshot used for the stock and event writes.
        if (guard?.kind === 'backfill') {
          await assertBackfillSale(guard, payload as DealClosedPayload, authenticatedUserId, db);
        } else if (guard) {
          await assertLiveSale(guard, payload as DealClosedPayload, authenticatedUserId, db);
        }
        // 步驟 1：寫入事件到 events 表
        await db.events.add(event);

        // 步驟 2：查找並執行對應的事件處理器
        const handler = eventHandlers[type];
        if (handler) {
          await handler(event, db);
        } else if (guard) {
          throw new Error('sale-handler-missing');
        } else {
          console.warn(`⚠️ 未找到事件類型 "${type}" 的處理器`);
        }
        if (guard?.kind === 'backfill') {
          if (!guard.stillAuthorized()) throw new Error('sale-context-changed');
          assertFreshStaffCapability({ userId: guard.scope.userId, liveBrandId: guard.scope.brandId, eventType: type, payload });
        } else if (guard?.recoveryMode) {
          // The marker must advance before IDB can commit. A late or cancelled
          // writer fails this compare and aborts the event AND its projections.
          if (!guard.stillAuthorized()) throw new Error('sale-context-changed');
          putPending(guard.scope, id, guard.recoveryMode, 'committing');
        }
      }
    );

    console.log(`✅ 事件已記錄：${type} (ID: ${id.substring(0, 8)}...)`);
    
    // ✅ 優化：使用 queueMicrotask 非阻塞觸發同步
    if (typeof window !== 'undefined') {
      queueMicrotask(() => {
        window.dispatchEvent(new CustomEvent('trigger-sync', {
          detail: { eventType: type, eventId: id }
        }));
      });
    }
    
    return id;
  } catch (error) {
    const err = error as Error;
    console.error(`❌ 記錄事件失敗：${type}`, error);
    console.error('錯誤詳情:', {
      name: err.name,
      message: err.message,
      stack: err.stack,
    });
    throw error;
  }
}

// ==================== 市集相關事件處理器 ====================

registerEventHandler('venue_created', async (event: Event<VenueCreatedPayload>, db) => {
  const { venueId, ...payload } = event.payload;
  await db.venues.add({
    ...payload,
    regionCode: readMarketRegion(payload as Record<string, unknown>),
    id: venueId,
    owner_id: event.actor_id || 'local',
    sync_status: 'local_only',
    createdAt: event.timestamp,
    updatedAt: event.timestamp,
  });
});

registerEventHandler('venue_updated', async (event: Event<VenueUpdatedPayload>, db) => {
  const updated = await db.venues.update(event.payload.venueId, {
    ...marketRegionFieldsToLocal(event.payload.updates),
    updatedAt: event.timestamp,
  });
  if (updated !== 1) throw new Error(`Venue not found: ${event.payload.venueId}`);
});

registerEventHandler('venue_archived', async (event: Event<VenueIdPayload>, db) => {
  const updated = await db.venues.update(event.payload.venueId, {
    status: 'archived',
    updatedAt: event.timestamp,
  });
  if (updated !== 1) throw new Error(`Venue not found: ${event.payload.venueId}`);
});

registerEventHandler('operation_schedule_created', async (event: Event<OperationScheduleCreatedPayload>, db) => {
  const { scheduleId, ...payload } = event.payload;
  await db.operationSchedules.add({
    ...payload,
    id: scheduleId,
    owner_id: event.actor_id || 'local',
    sync_status: 'local_only',
    createdAt: event.timestamp,
    updatedAt: event.timestamp,
  });
});

registerEventHandler('operation_schedule_updated', async (event: Event<OperationScheduleUpdatedPayload>, db) => {
  const updated = await db.operationSchedules.update(event.payload.scheduleId, {
    ...event.payload.updates,
    updatedAt: event.timestamp,
  });
  if (updated !== 1) throw new Error(`Operation schedule not found: ${event.payload.scheduleId}`);
});

async function updateOperationScheduleStatus(
  event: Event<OperationScheduleIdPayload>,
  db: typeof import('./index').db,
  status: 'active' | 'paused' | 'archived'
): Promise<void> {
  const updated = await db.operationSchedules.update(event.payload.scheduleId, {
    status,
    updatedAt: event.timestamp,
  });
  if (updated !== 1) throw new Error(`Operation schedule not found: ${event.payload.scheduleId}`);
}

registerEventHandler('operation_schedule_paused', (event, db) =>
  updateOperationScheduleStatus(event as Event<OperationScheduleIdPayload>, db, 'paused')
);
registerEventHandler('operation_schedule_resumed', (event, db) =>
  updateOperationScheduleStatus(event as Event<OperationScheduleIdPayload>, db, 'active')
);
registerEventHandler('operation_schedule_archived', (event, db) =>
  updateOperationScheduleStatus(event as Event<OperationScheduleIdPayload>, db, 'archived')
);

/**
 * 處理「市集建立」事件（UUID 版本）
 * 
 * 當 market_created 事件發生時：
 * 1. 在 markets 表中新增一筆記錄
 * 2. 初始狀態設為 'registered'（已報名）
 * 3. ✅ 支持多選日期（dates 陣列）
 */
registerEventHandler('market_created', async (event: Event<MarketCreatedPayload>, db) => {
  const { payload } = event;
  
  // ✅ 統一使用 market_id（底線式）
  // 生成市集 UUID（如果 payload 中已有則使用，否則生成新的）
  const payloadWithId = payload as MarketCreatedPayload & { market_id?: string; marketId?: string };
  const market_id = payloadWithId.market_id || payloadWithId.marketId || generateUUID();
  
  // ✅ 處理日期：優先使用 dates 陣列，否則使用 startDate/endDate
  let dates: string[] = [];
  if (payload.dates && payload.dates.length > 0) {
    // 使用提供的日期陣列
    dates = [...payload.dates].sort();
  } else {
    // 降級：從 startDate 和 endDate 生成連續日期
    const { generateDateRange } = await import('@/lib/utils');
    dates = generateDateRange(payload.startDate, payload.endDate);
  }
  
  // ✅ 自動計算 startDate 和 endDate（取最早和最晚）
  const startDate = dates[0];
  const endDate = dates[dates.length - 1];
  
  // 建立市集快照
  const market: Market & { salesPhotoEvidenceRequired?: boolean } = {
    id: market_id,
    name: payload.name,
    location: payload.location,
    regionCode: readMarketRegion(payload as unknown as Record<string, unknown>),
    paymentDeadline: readPaymentDeadline(payload as unknown as Record<string, unknown>),
    dates,                       // ✅ 新增：日期陣列
    startDate,                   // ✅ 自動計算：最早日期
    endDate,                     // ✅ 自動計算：最晚日期
    startTime: payload.startTime,
    endTime: payload.endTime,
    status: 'registered', // 初始狀態：已報名
    
    // 多人協作欄位
    owner_id: event.actor_id || 'local',
    is_collaborative: false,
    sync_status: 'local_only',
    
    // 時間軸資訊
    earlyEntryEnabled: payload.earlyEntryEnabled,
    earlyEntryTime: payload.earlyEntryTime,
    checkInTime: payload.checkInTime,
    operatingStartTime: payload.operatingStartTime,
    operatingEndTime: payload.operatingEndTime,
    
    // 財務資訊
    registrationFee: payload.registrationFee,
    boothCost: payload.boothCost,
    deposit: payload.deposit,
    tableRental: payload.tableRental,
    chairRental: payload.chairRental,
    umbrellaRental: payload.umbrellaRental,
    tableclothRental: payload.tableclothRental,
    commissionRate: payload.commissionRate,
    registrationConditions: payload.registrationConditions,
    
    // 免費提供標記
    tableFree: payload.tableFree,
    chairFree: payload.chairFree,
    umbrellaFree: payload.umbrellaFree,
    tableclothFree: payload.tableclothFree,
    salesPhotoEvidenceRequired: payload.salesPhotoEvidenceRequired ?? false,
    venueId: payload.venueId,
    scheduleId: payload.scheduleId,
    sessionOrigin: payload.sessionOrigin,
    scheduleOccurrenceKey: payload.scheduleOccurrenceKey,
    scheduleRevision: payload.scheduleRevision,
    scheduleOccurrenceState: payload.scheduleOccurrenceState,
    isScheduleOverride: payload.isScheduleOverride,
    
    notes: payload.notes,
    
    // 初始化統計資訊
    totalRevenue: 0,
    totalProfit: 0,
    totalInteractions: 0,
    totalDeals: 0,
    
    // 時間戳
    createdAt: event.timestamp,
    updatedAt: event.timestamp,
  };
  
  // 寫入 markets 表
  await db.markets.add(market);
  
  console.log(`📅 市集已建立：${market.name} (ID: ${market_id.substring(0, 8)}..., ${dates.length} 天)`);
});

/**
 * 處理「市集更新」事件
 * 
 * 當 market_updated 事件發生時：
 * 更新 markets 表中對應市集的資料
 */
registerEventHandler('market_updated', async (event: Event<{ market_id: string; updates: Partial<Market> }>, db) => {
  const { market_id, updates } = event.payload;
  
  const conditions = updates.registrationConditions;
  const existingConditions = conditions ? (await db.markets.get(market_id))?.registrationConditions : undefined;
  // 更新市集資料
  const updated = await db.markets.update(market_id, {
    ...paymentDeadlineFieldsToLocal(marketRegionFieldsToLocal(updates)),
    ...(conditions ? { registrationConditions: { ...existingConditions, ...conditions } } : {}),
    updatedAt: event.timestamp,
  });
  
  if (updated === 0) throw new Error(`Market not found for ${event.type}: ${market_id}`);
  console.log(`📅 市集已更新：ID ${market_id.substring(0, 8)}...`);
});

/**
 * 處理「市集狀態變更」事件
 * 
 * 當 market_status_changed 事件發生時：
 * 更新 markets 表中對應市集的狀態
 */
registerEventHandler('market_status_changed', async (event: Event<MarketStatusChangedPayload>, db) => {
  const market_id = pickMarketId(event.payload)!;
  const { newStatus } = event.payload;
  
  // 更新市集狀態
  const updated = await db.markets.update(market_id, {
    status: newStatus,
    updatedAt: event.timestamp,
  });
  if (updated === 0) {
    throw new Error(`Market not found for ${event.type}: ${market_id}`);
  }
  
  console.log(`📅 市集狀態已更新：ID ${market_id} -> ${newStatus}`);
});

/**
 * 處理「市集開始營業」事件
 * 
 * 當 market_started 事件發生時：
 * 1. 更新市集狀態為 'ongoing'
 * 2. 設定營業階段為 'operating'
 */
registerEventHandler('market_started', async (event: Event<{ market_id: string }>, db) => {
  const { market_id } = event.payload;
  
  const updated = await db.markets.update(market_id, {
    status: 'ongoing',
    operationPhase: 'operating',
    updatedAt: event.timestamp,
  });
  if (updated === 0) {
    throw new Error(`Market not found for ${event.type}: ${market_id}`);
  }
  
  console.log(`🎪 市集開始營業：ID ${market_id}`);
});

/**
 * 處理「市集結束營業」事件
 * 
 * 當 market_ended 事件發生時：
 * 1. 更新市集狀態為 'completed'
 * 2. 清除營業階段
 */
registerEventHandler('market_ended', async (event: Event<{ market_id: string }>, db) => {
  const { market_id } = event.payload;
  
  const updated = await db.markets.update(market_id, {
    status: 'completed',
    operationPhase: undefined,
    updatedAt: event.timestamp,
  });
  if (updated === 0) {
    throw new Error(`Market not found for ${event.type}: ${market_id}`);
  }
  
  console.log(`✅ 市集已結束：ID ${market_id}`);
});

/**
 * 處理「市集刪除」事件（軟刪除）
 * 
 * 當 market_deleted 事件發生時：
 * 1. 標記市集為已刪除（isDeleted = true）
 * 2. 不會真正刪除資料，只是不顯示在列表中
 * 
 * 注意：這與「已取消」狀態不同
 * - 已取消（cancelled）：市集狀態，仍顯示在列表中
 * - 已刪除（isDeleted）：軟刪除標記，不顯示在列表中
 */
registerEventHandler('market_deleted', async (event: Event<{ marketId?: string; market_id?: string; reason?: string }>, db) => {
  const marketId = pickMarketId(event.payload)!;
  
  const updated = await db.markets.update(marketId, {
    isDeleted: true,
    updatedAt: event.timestamp,
  });
  if (updated === 0) {
    throw new Error(`Market not found for ${event.type}: ${marketId}`);
  }
  
  console.log(`🗑️ 市集已刪除（軟刪除）：ID ${marketId.substring(0, 8)}...`);
});

// ==================== 商品相關事件處理器 ====================

/**
 * 處理「商品建立」事件（UUID 版本）
 */
registerEventHandler('product_created', async (event: Event<ProductCreatedPayload>, db, context) => {
  if (context?.productSnapshot) return;
  const { payload } = event;
  
  // 生成商品 UUID（如果 payload 中已有則使用，否則生成新的）
  const payloadWithId = productCreatedPayloadToLocal(payload as ProductCreatedPayload & Record<string, unknown>);
  const productId = payloadWithId.productId || generateUUID();
  
  await db.products.add({
    id: productId,
    owner_id: event.actor_id || 'local',  // ✅ 商品所有者
    market_id: event.market_id,           // ✅ 可選：首次創建的市集
    name: payload.name,
    category: payload.category,
    price: payload.price,
    cost: payload.cost,
    iconName: payload.iconName,
    colorCode: payload.colorCode,
    stock: payload.unlimitedStock ? 0 : (payload.stock || 0),
    unlimitedStock: payload.unlimitedStock || false,
    description: payload.description,
    isActive: true,
    isShared: payloadWithId.isShared || false,  // ✅ 是否共享
    totalSold: 0,
    createdAt: event.timestamp,
    updatedAt: event.timestamp,
  });
  
  console.log(`📦 商品已建立：${payload.name}${payload.unlimitedStock ? ' (不限庫存)' : ''} (ID: ${productId.substring(0, 8)}...)`);
});

/**
 * 處理「商品更新」事件
 */
registerEventHandler('product_updated', async (event: Event<ProductUpdatedPayload>, db, context) => {
  if (context?.productSnapshot) return;
  const { productId, updates } = event.payload;
  
  const updated = await db.products.update(productId, {
    ...updates,
    updatedAt: event.timestamp,
  });
  if (updated === 0) {
    throw new Error(`Product not found for ${event.type}: ${productId}`);
  }
  
  console.log(`📦 商品已更新：ID ${productId}`);
});

/**
 * 處理「商品刪除」事件
 * 注意：我們不真正刪除商品，只是標記為不啟用
 */
registerEventHandler('product_deleted', async (event: Event<{ productId: string }>, db, context) => {
  if (context?.productSnapshot) return;
  const { productId } = event.payload;
  
  const updated = await db.products.update(productId, {
    isActive: false,
    updatedAt: event.timestamp,
  });
  if (updated === 0) {
    console.warn(`[events] Product not found for ${event.type}, treating as idempotent tombstone: ${productId}`);
    return;
  }
  
  console.log(`📦 商品已停用：ID ${productId}`);
});

// ==================== 互動相關事件處理器 ====================

/**
 * 處理「互動記錄」事件
 *
 * 當記錄互動時：
 * 1. 更新市集的互動統計
 * 2. 更新每日統計（支持自定義按鈕）
 */
registerEventHandler('interaction_recorded', async (event: Event<InteractionRecordedPayload>, db, context) => {
  const market_id = pickMarketId(event.payload)!;
  const { type } = event.payload;

  // 更新市集統計
  const market = await db.markets.get(market_id);
  if (market) {
    await db.markets.update(market_id, {
      totalInteractions: (market.totalInteractions || 0) + 1,
      updatedAt: event.timestamp,
    });
  }

  // 更新每日統計（使用複合索引查詢）
  // ✅ 使用本地日期，避免時區問題
  const eventDate = new Date(event.timestamp);
  const date = `${eventDate.getFullYear()}-${String(eventDate.getMonth() + 1).padStart(2, '0')}-${String(eventDate.getDate()).padStart(2, '0')}`;
  const dailyStat = await db.dailyStats
    .where('[date+marketId]')
    .equals([date, market_id])
    .first();

  if (dailyStat) {
    // ✅ 構建更新對象（支持自定義按鈕）
    const updates: { updatedAt: number; touchCount?: number; inquiryCount?: number; extraInteractions?: Record<string, number> } = { updatedAt: event.timestamp };

    // 預設類型
    if (type === 'touch') updates.touchCount = (dailyStat.touchCount || 0) + 1;
    if (type === 'inquiry') updates.inquiryCount = (dailyStat.inquiryCount || 0) + 1;

    // ✅ 自定義按鈕：使用 extraInteractions 記錄
    if (type !== 'touch' && type !== 'inquiry') {
      const currentExtra = dailyStat.extraInteractions || {};
      updates.extraInteractions = {
        ...currentExtra,
        [type]: (currentExtra[type] || 0) + 1,
      };
    }

    await db.dailyStats.update(dailyStat.id!, updates);
  } else {
    // ✅ 建立新的每日統計（支持自定義按鈕）
    const extraInteractions: Record<string, number> = {};

    // 自定義按鈕計入 extraInteractions
    if (type !== 'touch' && type !== 'inquiry') {
      extraInteractions[type] = 1;
    }

    await db.dailyStats.add({
      date,
      marketId: market_id,
      touchCount: type === 'touch' ? 1 : 0,
      inquiryCount: type === 'inquiry' ? 1 : 0,
      dealCount: 0,
      revenue: 0,
      cost: 0,
      profit: 0,
      productsSold: [],
      extraInteractions: Object.keys(extraInteractions).length > 0 ? extraInteractions : undefined,
      updatedAt: event.timestamp,
    });
  }

  if (!context?.quiet) console.log(`👋 互動已記錄：${type} (市集 ID: ${market_id})`);
});

registerEventHandler('field_note_created', async () => {});
registerEventHandler('field_note_updated', async () => {});
registerEventHandler('field_note_deleted', async () => {});
registerEventHandler('checklist_item_created', async () => {});
registerEventHandler('checklist_item_updated', async () => {});
registerEventHandler('checklist_item_deleted', async () => {});

/**
 * 處理「成交」事件（UUID 版本 + 交易快照 + 每日收入記錄 + 補登支持）
 * 
 * 當成交發生時：
 * 1. 更新市集的收入和成交統計
 * 2. 更新商品的銷售統計和庫存（若為有限庫存且非補登）
 * 3. ✅ 更新每日統計（支持多天市集的每日收入記錄）
 * 4. 儲存交易時的價格快照（防止歷史數據錯誤）
 * 5. ✅ 支持簡化補登（手動輸入金額）和完整補登（選擇商品）
 */
registerEventHandler('deal_closed', async (event: Event<DealClosedPayload>, db, context) => {
  const market_id = pickMarketId(event.payload)!;
  const dealMode = getDealClosedMode(event);
  const isBackfill = dealMode === 'backfill';
  const isManualEntry = dealMode === 'manual';
  
  // ✅ 使用指定的交易日期，如果沒有則使用本地日期
  const transactionDate = getDealClosedTransactionDate(event);
  
  let totalAmount = event.payload.totalAmount;
  let totalCost = 0;
  let dealCount = 1;
  const productsSold: ProductSoldEntry[] = [];
  
  // ========== 簡化模式：手動輸入 ==========
  if (isManualEntry) {
    const manualProjection = getDealClosedManualProjection(event);
    totalAmount = manualProjection.revenue;
    totalCost = manualProjection.cost;
    dealCount = manualProjection.dealCount;
    
    if (!context?.quiet) console.log(`📝 簡化補登：收入 NT$${totalAmount}，成本 NT$${totalCost}，成交 ${dealCount} 筆`);
  }
  // ========== 完整模式：選擇商品 ==========
  else {
    const { items } = event.payload;
    
    // 計算總成本並更新商品
    for (const item of items) {
      const product = await db.products.get(item.productId);
      
      if (product) {
        // 儲存交易時的價格快照
        item.price_at_time_of_sale = item.price || product.price;
        item.cost_at_time_of_sale = product.cost;
        item.product_name = product.name;
        productsSold.push({
          productId: item.productId,
          quantity: item.quantity,
          revenue: (item.price || product.price) * item.quantity,
        });
        
        if (product.cost) {
          totalCost += product.cost * item.quantity;
        }
        
        // 更新商品銷售統計
        const updates: { totalSold: number; updatedAt: number; stock?: number } = {
          totalSold: (product.totalSold || 0) + item.quantity,
          updatedAt: event.timestamp,
        };
        
        // ✅ 正常交易不得超賣；補登不扣庫存
        if (!context?.productSnapshot && !isBackfill && !product.unlimitedStock) {
          const currentStock = product.stock ?? 0;
          if (currentStock < item.quantity) {
            throw new Error(
              `${product.name} 庫存不足！目前庫存：${currentStock}，需要：${item.quantity}`
            );
          }

          updates.stock = currentStock - item.quantity;
        }
        
        if (!context?.productSnapshot) await db.products.update(item.productId, updates);
      }
    }
  }
  
  // ========== 更新市集統計 ==========
  const market = await db.markets.get(market_id);
  if (market) {
    const newTotalRevenue = (market.totalRevenue || 0) + totalAmount;
    const newTotalProfit = (market.totalProfit || 0) + (totalAmount - totalCost);
    const newTotalDeals = (market.totalDeals || 0) + dealCount;
    const newTotalInteractions = market.totalInteractions || 0;
    
    // 計算轉換率（防呆：分母為 0 時回傳 0）
    const conversionRate = newTotalInteractions > 0 
      ? (newTotalDeals / newTotalInteractions) * 100 
      : 0;
    
    // 計算客單價（防呆：分母為 0 時回傳 0）
    const averageOrderValue = newTotalDeals > 0 
      ? newTotalRevenue / newTotalDeals 
      : 0;
    
    await db.markets.update(market_id, {
      totalRevenue: newTotalRevenue,
      totalProfit: newTotalProfit,
      totalDeals: newTotalDeals,
      updatedAt: event.timestamp,
    });
    
    if (!context?.quiet) console.log(`📊 市集統計更新：轉換率 ${conversionRate.toFixed(1)}%，客單價 NT$${averageOrderValue.toFixed(0)}`);
  }
  
  // ========== 更新每日統計 ==========
  // ✅ 使用複合索引查詢（而不是複合主鍵）
  const dailyStat = await db.dailyStats
    .where('[date+marketId]')
    .equals([transactionDate, market_id])
    .first();
  
  if (dailyStat) {
    const currentDealCount = nonNegativeNumber(dailyStat.dealCount);
    const currentRevenue = nonNegativeNumber(dailyStat.revenue);
    const currentCost = nonNegativeNumber(dailyStat.cost);
    const currentProfit = finiteNumber(dailyStat.profit);
    await db.dailyStats.update(dailyStat.id!, {
      dealCount: currentDealCount + dealCount,
      revenue: currentRevenue + totalAmount,
      cost: currentCost + totalCost,
      profit: currentProfit + (totalAmount - totalCost),
      productsSold: mergeProductsSold(safeProductsSold(dailyStat.productsSold), productsSold),
      updatedAt: event.timestamp,
    });
  } else {
    await db.dailyStats.add({
      date: transactionDate,
      marketId: market_id,
      touchCount: 0,
      inquiryCount: 0,
      dealCount: dealCount,
      revenue: totalAmount,
      cost: totalCost,
      profit: totalAmount - totalCost,
      productsSold,
      updatedAt: event.timestamp,
    });
  }
  
  const modeText = isManualEntry ? '簡化補登' : isBackfill ? '完整補登' : '正常交易';
  if (!context?.quiet) console.log(`💰 ${modeText}已記錄：NT$${totalAmount} (日期: ${transactionDate}, 市集 ID: ${market_id.substring(0, 8)}...)`);
});

/**
 * 處理「刪除互動記錄」事件
 *
 * 當刪除互動記錄時：
 * 1. 保留原始事件，由 interaction_deleted 作為 tombstone
 * 2. 更新市集統計（扣除互動次數）
 * 3. 更新每日統計（扣除互動次數，支持自定義按鈕）
 */
registerEventHandler('interaction_deleted', async (event: Event<InteractionDeletedPayload>, db) => {
  const { eventId, market_id } = event.payload;
  const original = await db.events.get(eventId);
  if (!original || original.type !== 'interaction_recorded' ||
      (original.market_id ?? pickMarketId(original.payload)) !== market_id ||
      !Number.isFinite(original.timestamp)) throw new Error('interaction-origin-unverified');
  const interactionType = (original.payload as InteractionRecordedPayload).type;

  // 2. 更新市集統計
  const market = await db.markets.get(market_id);
  if (market) {
    await db.markets.update(market_id, {
      totalInteractions: Math.max(0, (market.totalInteractions || 0) - 1),
      updatedAt: event.timestamp,
    });
  }

  // ✅ 更新每日統計（支持自定義按鈕）
  const eventDate = new Date(original.timestamp);
  const date = `${eventDate.getFullYear()}-${String(eventDate.getMonth() + 1).padStart(2, '0')}-${String(eventDate.getDate()).padStart(2, '0')}`;
  const dailyStat = await db.dailyStats
    .where('[date+marketId]')
    .equals([date, market_id])
    .first();

  if (dailyStat) {
    const updates: { updatedAt: number; touchCount?: number; inquiryCount?: number; extraInteractions?: Record<string, number> } = { updatedAt: event.timestamp };

    // 預設類型
    if (interactionType === 'touch') updates.touchCount = Math.max(0, (dailyStat.touchCount || 0) - 1);
    if (interactionType === 'inquiry') updates.inquiryCount = Math.max(0, (dailyStat.inquiryCount || 0) - 1);

    // ✅ 自定義按鈕：從 extraInteractions 扣除
    if (interactionType && interactionType !== 'touch' && interactionType !== 'inquiry') {
      const currentExtra = dailyStat.extraInteractions || {};
      const currentCount = currentExtra[interactionType] || 0;
      const newExtra = { ...currentExtra };
      if (currentCount > 0) {
        newExtra[interactionType] = currentCount - 1;
        if (newExtra[interactionType] === 0) delete newExtra[interactionType];
      }
      updates.extraInteractions = newExtra;
    }

    await db.dailyStats.update(dailyStat.id!, updates);
  }

  console.log(`🗑️ 互動記錄已刪除：ID ${eventId.substring(0, 8)}...`);
});

/**
 * 處理「刪除成交記錄」事件
 *
 * 當刪除成交記錄時：
 * 1. 保留原始事件，由 deal_deleted 作為 tombstone
 * 2. 查回原始 deal_closed event，推斷是否為完整補登
 * 3. 根據原始類型，安全恢復或扣回商品狀態
 * 4. 更新市集統計（扣除金額）
 * 5. 更新每日統計（扣除金額）
 *
 * 刪除對稱性：
 * - 一般成交刪除：扣回 totalSold + 恢復 stock
 * - 完整補登刪除：扣回 totalSold，不恢復 stock
 * - Unlimited 商品刪除：扣回 totalSold，不修改 stock
 * - 簡易補登刪除：無商品異動
 * - Legacy 非法 quantity：跳過商品異動
 */
registerEventHandler('deal_deleted', async (event: Event<DealDeletedPayload>, db, context) => {
  const { eventId, dealDate, totalAmount, totalCost = 0, dealCount, productsSold = [] } = event.payload;
  const market_id = pickMarketId(event.payload) ?? event.market_id;

  if (!market_id) {
    throw new Error(`deal_deleted is missing market_id: ${event.id ?? eventId}`);
  }

  const totalProfit = totalAmount - totalCost;

  // ==========================================================
  // Step 0: 查回原始 deal_closed event，推斷補登狀態（tri-state 安全）
  // ==========================================================
  let originalWasBackfill = false;
  let canDetermineBackfillStatus = false;

  if (eventId) {
    const originalDealEvent = await db.events.get(eventId);
    if (originalDealEvent && originalDealEvent.type === 'deal_closed') {
      const payload = originalDealEvent.payload as Record<string, unknown>;
      const hasExplicitBackfillFlag =
        typeof payload.isBackfill === 'boolean' ||
        typeof payload.is_backfill === 'boolean';

      if (hasExplicitBackfillFlag) {
        canDetermineBackfillStatus = true;
        originalWasBackfill = isBackfillDealEvent(originalDealEvent);
      }
      // 若無明確欄位，canDetermineBackfillStatus 保持 false → 保守不恢復 stock
    }
  }

  // ==========================================================
  // Step 1: 恢復商品狀態（stock + totalSold）
  // ==========================================================
  for (const soldItem of context?.productSnapshot ? [] : productsSold) {
    const product = await db.products.get(soldItem.productId);
    if (!product) continue;

    const quantity = soldItem.quantity;

    // ==========================================================
    // Step 1a: Legacy 非法 quantity — 跳過，避免污染
    // ==========================================================
    if (
      typeof quantity !== 'number' ||
      !Number.isFinite(quantity) ||
      quantity <= 0
    ) {
      console.warn(
        `[deal_deleted] skip product mutation for non-positive quantity: ` +
        `${soldItem.productId} qty=${quantity}`
      );
      continue;
    }

    const updates: { stock?: number; totalSold: number; updatedAt: number } = {
      totalSold: Math.max(0, (product.totalSold || 0) - quantity),
      updatedAt: event.timestamp,
    };

    // ==========================================================
    // Step 1b: stock 恢復 — 只有非補登的一般成交才執行
    // ==========================================================
    if (shouldRestoreStock({ canDetermineBackfill: canDetermineBackfillStatus, wasBackfill: originalWasBackfill, unlimitedStock: product.unlimitedStock, stock: product.stock })) {
      // 一般成交：可以恢復 stock
      if (!product.unlimitedStock && product.stock !== undefined) {
        updates.stock = (product.stock ?? 0) + quantity;
        console.log(
          `📦 已恢復庫存：${product.name} x${quantity}（市集 ID: ${market_id.substring(0, 8)}...）`
        );
      }
    } else if (!canDetermineBackfillStatus) {
      // 無法確認原始事件，保守策略：不上漲 stock
      console.warn(
        `[deal_deleted] cannot determine backfill status for eventId=${eventId}; ` +
        `skipping stock restoration to avoid corruption`
      );
    }
    // 若為補登：完全不恢復 stock（無論如何都不增加）

    await db.products.update(soldItem.productId, updates);
  }

  // ==========================================================
  // Step 2: 更新市集統計（扣除金額）
  // ==========================================================
  const market = await db.markets.get(market_id);
  if (market) {
    await db.markets.update(market_id, {
      totalRevenue: Math.max(0, (market.totalRevenue || 0) - totalAmount),
      totalProfit: (market.totalProfit || 0) - totalProfit,
      totalDeals: Math.max(0, (market.totalDeals || 0) - dealCount),
      updatedAt: event.timestamp,
    });
  }

  // ==========================================================
  // Step 3: 更新每日統計（扣除金額）
  // ==========================================================
  const dailyStat = await db.dailyStats
    .where('[date+marketId]')
    .equals([dealDate, market_id])
    .first();

  if (dailyStat) {
    const newDealCount = Math.max(0, nonNegativeNumber(dailyStat.dealCount) - dealCount);
    const newRevenue = Math.max(0, nonNegativeNumber(dailyStat.revenue) - totalAmount);
    const newCost = Math.max(0, nonNegativeNumber(dailyStat.cost) - totalCost);
    const newProfit = finiteNumber(dailyStat.profit) - totalProfit;
    const newProductsSold = subtractProductsSold(safeProductsSold(dailyStat.productsSold), productsSold);

    if (newDealCount === 0 && newRevenue === 0) {
      await db.dailyStats.delete(dailyStat.id!);
    } else {
      await db.dailyStats.update(dailyStat.id!, {
        dealCount: newDealCount,
        revenue: newRevenue,
        cost: newCost,
        profit: newProfit,
        productsSold: newProductsSold,
        updatedAt: event.timestamp,
      });
    }
  }

  console.log(`🗑️ 成交記錄已刪除：NT$${totalAmount} (日期: ${dealDate}, 市集 ID: ${market_id.substring(0, 8)}...)`);
});

// ==================== 設定相關事件處理器 ====================

/**
 * 處理「設定更新」事件
 */
registerEventHandler('settings_updated', async (event: Event<Partial<Settings>>, db) => {
  const updates = event.payload;
  
  // 設定表只有一筆記錄（ID = 1）
  await db.settings.update(1, {
    ...updates,
    updatedAt: event.timestamp,
  });
  
  console.log('⚙️ 設定已更新');
});

// ==================== 輔助函數 ====================

/**
 * 查詢事件歷史
 * 
 * @param options - 查詢選項
 * @returns 事件列表
 */
export async function queryEvents(options: {
  type?: EventType;
  startTime?: number;
  endTime?: number;
  limit?: number;
}): Promise<Event[]> {
  let query = db.events.orderBy('timestamp').reverse();
  
  if (options.type) {
    query = db.events.where('type').equals(options.type).reverse();
  }
  
  if (options.startTime || options.endTime) {
    query = query.filter((event) => {
      if (options.startTime && event.timestamp < options.startTime) return false;
      if (options.endTime && event.timestamp > options.endTime) return false;
      return true;
    });
  }
  
  if (options.limit) {
    query = query.limit(options.limit);
  }
  
  return await query.toArray();
}

/**
 * 重建快照（從事件歷史重建所有快照表）
 * 
 * ⚠️ 這是一個高級功能，通常不需要使用
 * 只在資料不一致時才需要重建
 */
async function collectIntegritySnapshot(): Promise<BackupData> {
  return {
    version: 2,
    exportedAt: Date.now(),
    events: await db.events.toArray(),
    markets: await db.markets.toArray(),
    products: await db.products.toArray(),
    dailyStats: await db.dailyStats.toArray(),
    settings: await db.settings.toArray(),
    venues: await db.venues.toArray(),
    operationSchedules: await db.operationSchedules.toArray(),
  };
}

export async function rebuildSnapshots(): Promise<void> {
  console.log('🔄 開始重建快照...');
  
  try {
    // 清空所有快照表
    await db.transaction('rw', [db.markets, db.products, db.dailyStats, db.venues, db.operationSchedules], async () => {
      await db.markets.clear();
      await db.products.clear();
      await db.dailyStats.clear();
      await db.venues.clear();
      await db.operationSchedules.clear();
    });
    
    // 按時間順序重放所有事件
    const events = await db.events.orderBy('timestamp').toArray();
    
    for (const event of events) {
      const handler = eventHandlers[event.type];
      if (handler) {
        await handler(event, db);
      }
    }

    const integrity = checkBackupIntegrity(await collectIntegritySnapshot());
    if (!integrity.ok) {
      throw new Error(`Snapshot rebuild produced inconsistent data:\n${integrity.errors.join('\n')}`);
    }

    if (integrity.warnings.length > 0) {
      console.warn('Snapshot rebuild completed with integrity warnings:', integrity.warnings);
    }
    
    console.log(`✅ 快照重建完成：處理了 ${events.length} 個事件`);
  } catch (error) {
    console.error('❌ 重建快照失敗：', error);
    throw error;
  }
}
