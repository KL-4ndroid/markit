import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (p: string) => readFileSync(p, 'utf8');
let pass = 0; const ok = (n: string, fn: () => void) => { fn(); pass++; console.log('ok -', n); };

ok('mist semantic vars map V3 palette, components use vars not hex', () => {
  const css = read('app/globals.css');
  for (const v of ['--mist-primary: 76 105 114', '--mist-soft: 231 239 241', '--mist-canvas: 250 250 248', '--mist-ink: 37 62 67'])
    assert.ok(css.includes(v), v);
  const tw = read('tailwind.config.ts');
  assert.ok(tw.includes("'mist-primary': \"rgb(var(--mist-primary)"));
  for (const f of ['components/home/TodayMarketCard.tsx', 'components/sales/TransactionWorkspace.tsx', 'components/markets/MarketSaleReceipt.tsx'])
    assert.ok(!/#4C6972|#E7EFF1|#253E43/i.test(read(f)), f);
});
ok('today card: no money, 記一筆 entry, permission gate kept', () => {
  const s = read('components/home/TodayMarketCard.tsx');
  assert.ok(!/NT\$|formatCurrency|totalRevenue|營收|收入/.test(s));
  assert.ok(s.includes('記一筆') && s.includes('allowCheckout && onQuickCheckout'));
  assert.ok(s.includes('allowInteraction && item.market.id'));
  assert.ok(s.includes('isStaff ? staffCanRecordDeal : canRecord'));
  assert.ok(s.includes('isStaff ? staffCanRecordInteraction : canRecord'));
  assert.doesNotMatch(s, /isStaff\s*\|\|\s*canRecord/);
});
ok('markets page mist canvas; workspace dual modes + controller wiring', () => {
  assert.ok(read('app/markets/page.tsx').includes('bg-mist-canvas'));
  const w = read('components/sales/TransactionWorkspace.tsx');
  for (const t of ['快速記帳', '商品點單', 'useSaleSyncLabel', 'useLiveSale(props)', 'aria-busy'])
    assert.ok(w.includes(t), t);
  const live = read('components/sales/useLiveSale.ts');
  assert.match(live, /sharedSubmissionController as controller/);
  assert.match(live, /await controller\.submit\(/);
  assert.match(live, /await controller\.verify\(/);
  assert.match(live, /controller\.isLocked/);
  assert.match(live, /dealDate: scope\.sessionDate/);
  assert.ok(w.includes('hidden={selectedMode')); // drafts not unmounted
});
ok('receipt + photo pending: mist surface, sync label distinct', () => {
  const r = read('components/markets/MarketSaleReceipt.tsx');
  assert.ok(r.includes('bg-mist-soft') && r.includes('useSaleSyncLabel(dealEventId)'));
  const sync = read('lib/sales/use-sale-sync-label.ts');
  assert.ok(sync.includes('本機已記 · 待同步') && sync.includes('已同步'));
  assert.ok(sync.includes('event.sync_status') && sync.includes('同步需處理'));
  assert.ok(read('components/markets/SalesPhotoEvidencePendingTaskCard.tsx').includes('border-mist-line'));
});
ok('touch targets >=44px on core tabs/actions', () => {
  const w = read('components/sales/TransactionWorkspace.tsx');
  assert.ok((w.match(/min-h-11/g) ?? []).length >= 4);
  assert.ok(read('components/home/TodayMarketCard.tsx').includes('min-h-12'));
});
console.log(`phase3a ${pass} pass`);
