import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { db } from '@/lib/db';
import { prepareSaleWriter, lookupSale } from '@/lib/sales/live-sale-checks';
import { recordDealWithOptionalSalesPhotoEvidence as record } from '@/lib/sales/photo-evidence-runtime-enqueue';
import { deleteDealEvent } from '@/lib/markets/event-deletion-service';
import type { DealClosedPayload, Event } from '@/types/db';

const day = '2026-12-26';
const owner = '11111111-1111-4111-8111-111111111111';
const marketId = '22222222-2222-4222-8222-222222222222';
const productId = '33333333-3333-4333-8333-333333333333';
const scope = { userId: owner, brandId: owner, marketId, sessionDate: day };
const item = { productId, quantity: 1, price: 800 };
const order = { marketId, dealDate: day, paymentMethod: 'card' as const, items: [item], totalAmount: 800 };

async function audit() {
  assert.equal(typeof window, 'undefined');
  assert.match(indexedDB.constructor.name, /FDBFactory/);
  globalThis.fetch = async () => { throw new Error('Isolated test forbids network'); };
  mock.timers.enable({apis:['Date'], now: new Date(2026, 11, 27, 0, 30).getTime()});
  await db.open();
  assert.equal(await db.events.count(), 0);
  await db.markets.add({id: marketId, owner_id:owner, name:'夜市', location:'測試', status:'paid',
    dates:[day],startDate:day,endDate:day,operatingStartTime:'22:00',operatingEndTime:'02:00',
    registrationFee:0,boothCost:0,createdAt:1,updatedAt:1});
  await db.products.add({id:productId,owner_id:owner,name:'樣品',category:'handmade',price:800,cost:100,
    stock:5,totalSold:0,unlimitedStock:false,isActive:true,createdAt:1,updatedAt:1});

  const state = async () => {
    const market = await db.markets.get(marketId);
    const product = await db.products.get(productId);
    return [market?.totalRevenue,market?.totalDeals,product?.stock,product?.totalSold];
  };
  const quick = prepareSaleWriter(scope, () => true);
  const first = await record({marketId, dealDate:day, items:[], totalAmount:880, isManualEntry:true,
    manualRevenue:880, manualDealCount:1, paymentMethod:'mobile'}, undefined, {
      deps:{recordDeal:quick.writer, isRuntimeEnqueueEnabled:()=>false},
    });
  assert.equal(first.dealEventId,quick.eventId);
  assert.deepEqual(await state(),[880,1,5,0]);

  const cart = prepareSaleWriter(scope, () => true);
  const photoAttempts: string[] = [];
  const second = await record(order, undefined, {
    evidenceContext:{ownerId:owner,marketId,marketRequiresEvidence:true,saleCompletedAt:new Date().toISOString()},
    deps:{recordDeal:cart.writer,isRuntimeEnqueueEnabled:()=>true,
      createPendingEvidence:async draft=>{photoAttempts.push(draft.sale_id);throw new Error('synthetic upload failure');},
      onEvidenceError:()=>{}},
  });
  assert.equal(second.evidence.status,'failed');
  assert.equal(second.dealEventId,cart.eventId);
  assert.notEqual(first.dealEventId,second.dealEventId);
  assert.deepEqual(photoAttempts,[cart.eventId]);
  assert.deepEqual(await state(),[1680,2,4,1]);
  const rows = await db.dailyStats.toArray();
  assert.deepEqual(rows.map(r=>[r.date,r.dealCount]),[[day,2]]);
  assert.equal((await lookupSale(scope,quick.eventId))?.paymentMethod,'mobile');
  assert.equal((await lookupSale(scope,cart.eventId))?.paymentMethod,'card');
  await assert.rejects(lookupSale({...scope, marketId:'other'},cart.eventId));
  const event = await db.events.get(cart.eventId) as Event<DealClosedPayload>;
  assert.equal(event.sync_status,'local_only');
  assert.equal(event.payload.dealDate,day);
  assert.equal(event.payload.isBackfill,false);

  // A repeated service call with the original ID may acknowledge the existing
  // event. It must never create a second projection or debit stock twice.
  assert.equal(await cart.writer(order),cart.eventId);
  await assert.rejects(prepareSaleWriter({...scope,brandId:'other'},()=>true).writer(order));
  await assert.rejects(prepareSaleWriter(scope,()=>false).writer(order));
  await assert.rejects(prepareSaleWriter(scope,()=>true).writer({...order,dealDate:'2026-12-27'}));
  await assert.rejects(prepareSaleWriter(scope,()=>true).writer({...order,items:[{...item,price:750}],totalAmount:750}));
  await assert.rejects(prepareSaleWriter(scope,()=>true).writer({...order,items:[{...item,quantity:6}],totalAmount:4800}));
  assert.equal(await db.events.count(),2);
  assert.deepEqual(await state(),[1680,2,4,1]);
  await assert.rejects(deleteDealEvent(event),/not allowed/);
  await deleteDealEvent(event,{allowDelete:true});
  await assert.rejects(deleteDealEvent(event,{allowDelete:true}));
  assert.deepEqual(await state(),[880,1,5,0]);
  console.log('PASS V3 live sales, midnight, identity, inventory, photo failure, ID recovery and undo');
}
audit().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>{
  db.close();mock.timers.reset();
});
