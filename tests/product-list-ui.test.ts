import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');
const page = readFileSync(join(root, 'app/products/page.tsx'), 'utf8');
const card = readFileSync(join(root, 'components/products/ProductCard.tsx'), 'utf8');

assert.match(page, /useDeferredValue\(searchQuery\)/);
assert.match(page, /filterProductList\(allProducts/);
assert.match(page, /isActive:\s*isStaffMode \? true : undefined/);
assert.match(page, /ariaLabel="商品分類"/);
assert.match(page, /顯示停用商品/);
assert.match(page, /productListStateKey\(actorId, ownerId, userRole.isStaff, userRole.staffRole\)/);
assert.match(page, /<ScopedProductsPage key=\{scope.key\}/);
assert.match(page, /useProductsQuery\(/);
assert.match(page, /if \(productsLoading\) return withForms\(<ProductsLoading \/>\);/);
assert.match(page, /<ResumeList paused=\{pauseList\}>\{content\}<\/ResumeList>[\s\S]*?<AddProductForm/);
assert.match(page, /clampListScroll\(position,/);
assert.match(page, /useListRefreshScroll\(\s*canPersistRef\.current && !openingProductId,\s*pendingScrollRef, openingFromListRef, filteredProducts\.length,/);
assert.match(page, /rememberRestoredScroll\(restored, position\)/);
assert.match(page, /class PhotoNoticeFrame extends Component/);
assert.match(page, /previous\.viewKey !== this\.props\.viewKey/);
assert.match(page, /getSnapshotBeforeUpdate/);
assert.match(page, /return bottom <= 0 \? bottom : null/);
assert.match(page, /getBoundingClientRect\(\)\.bottom - snapshot/);
assert.match(page, /Math\.abs\(delta\) <= 1/);
assert.match(page, /clampListScroll\(window\.scrollY \+ delta,/);
assert.match(page, /canPreservePosition=\{\(\) => canPersistRef\.current && pendingScrollRef\.current === null && !openingFromListRef\.current && !isFormOpen\}/);
const refreshScroll = readFileSync(join(root, 'hooks/useListRefreshScroll.ts'), 'utf8');
assert.match(refreshScroll, /wasReady\.current && !opening\.current && pending\.current === null/);
assert.match(refreshScroll, /pending\.current = lastReadyScroll\.current/);
assert.match(refreshScroll, /!opening\.current && pending\.current === null/);
assert.match(refreshScroll, /removeEventListener\('scroll', remember\)/);
assert.match(refreshScroll, /const cancelPending = \(\) => \{\s*if \(opening\.current\) return;[\s\S]*?clampedRestore\.current = null;\s*pending\.current = null;/);
assert.match(refreshScroll, /requested - position > 3/);
assert.match(refreshScroll, /saved\.viewKey !== viewKey/);
assert.match(refreshScroll, /resultCount === saved\.count/);
assert.match(refreshScroll, /clampedRestore\.current !== saved/);
assert.match(refreshScroll, /Math\.abs\(window\.scrollY - position\) > 1/);
for (const event of ['pointerdown', 'touchstart', 'wheel', 'keydown']) {
  assert.ok(refreshScroll.includes("addEventListener('" + event + "'"));
  assert.ok(refreshScroll.includes("removeEventListener('" + event + "'"));
}
assert.doesNotMatch(refreshScroll, /sessionStorage|localStorage/);
assert.doesNotMatch(page, /}, 80\);/);
assert.match(page, /writeProductListState/);
assert.doesNotMatch(page, /sessionStorage|localStorage/);
assert.match(page, /scrollY: window\.scrollY/);
assert.match(page, /dynamic\(/);
assert.match(page, /isFormOpen &&/);
assert.doesNotMatch(page, /EditProductForm|editingProduct|emoji/);

assert.match(card, /getProductStockState\(product\)/);
assert.match(card, /formatCurrency\(product\.price\)/);
assert.match(card, /查看與編輯/);
assert.match(card, /product\.totalSold \?\? 0/);
assert.doesNotMatch(card, /product\.cost|profitMargin|canViewSensitiveData/);

console.log('PASS focused searchable product list UI');
