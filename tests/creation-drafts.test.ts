import assert from 'node:assert/strict';
import { emptyWeeklyDraft, isProductDraft, isWeeklyDraft } from '../lib/creation-drafts';
import { createEmptyProductFormValues } from '../lib/products/product-form';
import { clearFormData, loadFormData, saveFormData } from '../lib/form-autosave';

const product = { ...createEmptyProductFormValues(), name: '手工耳環', category: 'accessory', cost: 50 };
assert.ok(isProductDraft(product), 'unfinished price can be restored for editing');
for (const bad of [null, [], { ...product, stock: null }, { ...product, price: Infinity },
  { ...product, category: 'invalid' }, { ...product, isActive: false }, { ...product, coverPhoto: 'binary' },
  { ...product, canSubmit: true }, { ...product, name: 1 }]) assert.equal(isProductDraft(bad), false);

const weekly = { ...emptyWeeklyDraft('2026-12-29'), weekdays: [0, 3], regionCode: 'tw-taipei-city' };
assert.ok(isWeeklyDraft(weekly));
assert.ok(isWeeklyDraft(emptyWeeklyDraft('2026-12-29')));
for (const bad of [null, [], product, { ...weekly, weekdays: [1, 1] }, { ...weekly, weekdays: [-1] },
  { ...weekly, weekdays: [7] }, { ...weekly, weekdays: [1.2] }, { ...weekly, weekdays: ['1'] },
  { ...weekly, regionCode: 'invalid' }, { ...weekly, defaults: { ...weekly.defaults, tableFree: 1 } },
  { ...weekly, defaults: { ...weekly.defaults, ownerId: 'other' } },
  { ...weekly, defaults: { ...weekly.defaults, notes: [] } },
  { ...weekly, defaults: { ...weekly.defaults, deposit: NaN } }]) assert.equal(isWeeklyDraft(bad), false);

const data = new Map<string, string>();
const storage = {
  getItem: (key: string) => data.get(key) ?? null,
  setItem: (key: string, value: string) => data.set(key, value),
  removeItem: (key: string) => data.delete(key),
};
Object.defineProperty(globalThis, 'window', { configurable: true, value: { location: { pathname: '/products' } } });
Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage });
try {
  const id = 'add-product:owner-a';
  assert.ok(saveFormData(id, product));
  assert.deepEqual(loadFormData(id)?.data, product);
  assert.equal(loadFormData('add-product:owner-b'), null);
  assert.equal(loadFormData('weekly-schedule:owner-a'), null);
  const [key] = data.keys();
  for (const entry of [
    { formId: id, timestamp: Date.now() - 31 * 60_000 },
    { formId: id, timestamp: Date.now() + 60_000 },
    { formId: id, timestamp: null },
    { formId: 'add-product:owner-b', timestamp: Date.now() },
  ]) {
    data.set(key, JSON.stringify({ ...entry, data: product }));
    assert.equal(loadFormData(id), null);
    assert.equal(data.size, 0);
  }
  assert.ok(saveFormData(id, product));
  clearFormData(id);
  assert.equal(loadFormData(id), null);
} finally {
  Reflect.deleteProperty(globalThis, 'window');
  Reflect.deleteProperty(globalThis, 'sessionStorage');
}
console.log('PASS creation drafts field validation, session isolation, expiry and cleanup');
