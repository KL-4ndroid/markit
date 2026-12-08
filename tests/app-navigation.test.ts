import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { navigationStore, hideNavigation, showNavigation } from '../lib/navigation-store';

import {
  getActiveAppNavigationItemId,
  getAppNavigationItems,
  isAppNavigationItemActive,
} from '../lib/navigation/app-navigation';

const ownerItems = getAppNavigationItems({ isStaff: false, roleReady: true });
assert.deepEqual(
  ownerItems.map(item => [item.id, item.label]),
  [
    ['today', '今日'],
    ['markets', '市集'],
    ['products', '商品'],
    ['analytics', '分析'],
    ['more', '更多'],
  ],
);

const staffItems = getAppNavigationItems({ isStaff: true, roleReady: true });
assert.deepEqual(staffItems.map(item => item.id), ['today', 'markets', 'products', 'more']);
assert.equal(staffItems.some(item => item.id === 'analytics'), false);

const unresolvedItems = getAppNavigationItems({ isStaff: false, roleReady: false });
assert.deepEqual(unresolvedItems.map(item => item.id), ['today', 'markets', 'products', 'more']);

const byId = new Map(ownerItems.map(item => [item.id, item]));
assert.equal(isAppNavigationItemActive('/', byId.get('today')!), true);
assert.equal(isAppNavigationItemActive('/markets/market-1', byId.get('markets')!), true);
assert.equal(isAppNavigationItemActive('/products/product-1', byId.get('products')!), true);
assert.equal(isAppNavigationItemActive('/reports/settlement', byId.get('analytics')!), true);
assert.equal(isAppNavigationItemActive('/recovery', byId.get('more')!), true);
assert.equal(isAppNavigationItemActive('/subscription', byId.get('more')!), true);
assert.equal(isAppNavigationItemActive('/markets', byId.get('today')!), false);
assert.equal(isAppNavigationItemActive('/analytics', byId.get('more')!), false);
assert.equal(getActiveAppNavigationItemId('/products/detail', ownerItems), 'products');
assert.equal(getActiveAppNavigationItemId('/reports/settlement', ownerItems), 'analytics');
assert.equal(getActiveAppNavigationItemId('/analytics', unresolvedItems), 'today');

console.log('PASS role-aware app navigation');

// MUX-05b-1 baseline: the existing store already supports independent named
// reasons. Prove this contract before changing how React surfaces own them.
const visibilityEvents: boolean[] = [];
const unsubscribe = navigationStore.subscribe(visible => visibilityEvents.push(visible));
try {
  assert.equal(navigationStore.getVisible(), true);
  hideNavigation('fixture-market-form');
  assert.equal(navigationStore.getVisible(), false);
  hideNavigation('fixture-market-form');
  hideNavigation('fixture-revenue-dialog');
  assert.deepEqual(visibilityEvents, [false], 'duplicate hide and additional reason must not emit another transition');
  showNavigation('fixture-market-form');
  assert.equal(navigationStore.getVisible(), false, 'closing one surface cannot reveal navigation under another');
  showNavigation('fixture-market-form');
  showNavigation('unrelated-fixture');
  assert.deepEqual(visibilityEvents, [false]);
  hideNavigation();
  showNavigation('fixture-revenue-dialog');
  assert.equal(navigationStore.getVisible(), false, 'legacy reason cannot be released by another owner');
  showNavigation();
  assert.equal(navigationStore.getVisible(), true);
  assert.deepEqual(visibilityEvents, [false, true], 'emit only on actual visibility transitions');
} finally {
  unsubscribe();
  showNavigation('fixture-market-form');
  showNavigation('fixture-revenue-dialog');
  showNavigation();
}
hideNavigation('fixture-unsubscribed');
showNavigation('fixture-unsubscribed');
assert.deepEqual(visibilityEvents, [false, true], 'unsubscribed listener must not receive updates');
assert.equal(navigationStore.getVisible(), true);
console.log('PASS independent navigation hide reasons, idempotent transitions and subscriber cleanup');

const releaseFirst = navigationStore.acquireHideLease();
const releaseSecond = navigationStore.acquireHideLease();
try {
  assert.equal(navigationStore.getVisible(), false);
  releaseFirst();
  releaseFirst();
  assert.equal(navigationStore.getVisible(), false, 'duplicate cleanup cannot release another lease');
  hideNavigation();
  releaseSecond();
  assert.equal(navigationStore.getVisible(), false, 'leases cannot clear legacy reason');
  showNavigation();
  assert.equal(navigationStore.getVisible(), true);
} finally {
  releaseFirst();
  releaseSecond();
  showNavigation();
}
const read = (path: string) => readFileSync(resolve(process.cwd(), path), 'utf8');
for (const [path, wiring] of [
  ['app/markets/page.tsx', /<NavigationVisibilityLease active=\{isFormOpen \|\| isAddChoiceOpen \|\| isFixedFormOpen\} \/>/],
  ['app/products/page.tsx', /<NavigationVisibilityLease active=\{isFormOpen\} \/>/],
  ['components/markets/MarketDetailScreen.tsx', /<NavigationVisibilityLease active=\{Boolean\(market && showEditForm\)\} \/>/],
  ['components/products/ProductDetailScreen.tsx', /<NavigationVisibilityLease active=\{Boolean\(product && showEditForm && canEditProductActions\)\} \/>/],
  ['components/markets/AddRevenueDialog.tsx', /useNavigationVisibilityLease\(isOpen\)/],
] as const) {
  const source = read(path);
  assert.match(source, wiring, path);
  assert.doesNotMatch(source, /\b(?:hideNavigation|showNavigation)\(/, path);
}
assert.match(read('components/navigation/NavigationVisibilityLease.tsx'), /return navigationStore\.acquireHideLease\(\);/);
console.log('PASS independent scoped navigation leases and five surface wiring contracts');
