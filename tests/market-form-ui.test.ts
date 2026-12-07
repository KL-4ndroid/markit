import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');
const addForm = readFileSync(join(root, 'components/markets/AddMarketForm.tsx'), 'utf8');
const editForm = readFileSync(join(root, 'components/markets/EditMarketForm.tsx'), 'utf8');
const sharedFields = readFileSync(join(root, 'components/markets/MarketFormFields.tsx'), 'utf8');
const fullScreenForm = readFileSync(join(root, 'components/ui/FullScreenForm.tsx'), 'utf8');
const timePicker = readFileSync(join(root, 'components/ui/TimePicker.tsx'), 'utf8');
const ownerDetail = readFileSync(join(root, 'components/markets/MarketDetailScreen.tsx'), 'utf8');
const staffDetail = readFileSync(join(root, 'components/markets/StaffMarketDetailView.tsx'), 'utf8');

for (const source of [addForm, editForm]) {
  assert.match(source, /<FullScreenForm/);
  assert.match(source, /<MarketBasicFields/);
  assert.match(source, /validateMarketCoreForm\(/);
  assert.match(source, /getFirstMarketCoreError\(/);
  assert.match(source, /\.focus\(\)/);
  assert.match(source, /title="時間軸"/);
  assert.match(source, /title="主辦／場地備註"/);
  assert.doesNotMatch(source, /\b(?:window\.)?alert\s*\(|\bwindow\.confirm\s*\(/);
}

for (const source of [addForm, editForm]) {
  assert.match(source, /title="費用與抽成條件"/);
  assert.match(source, /<MarketCostFields[\s\S]*?registrationTerms/);
  assert.match(source, /<MarketEquipmentFields[\s\S]*?registrationTerms/);
  assert.match(source, /fixedCostTotal = canRecord && !isPlanLoading \?/);
}
assert.match(editForm, /!isManagerMode &&[\s\S]*?title="費用與抽成條件"/);
assert.match(editForm, /changedMarketFeeFields\(market,/);
assert.match(sharedFields, /registrationTerms \|\| canRecord/);
assert.match(sharedFields, /canRecord && fixedCostTotal !== undefined/);
assert.match(sharedFields, /!registrationTerms && !canRecord/);
const freeWorkspace = readFileSync(join(root, 'components/markets/FreeMarketWorkspace.tsx'), 'utf8');
assert.match(freeWorkspace, /主辦抽成比例/);
assert.match(freeWorkspace, /設備準備/);
assert.doesNotMatch(freeWorkspace, /totalRevenue|totalProfit|calculate.*FixedCost/);
assert.match(sharedFields, /min-h-12 w-full min-w-0 max-w-full/);
assert.match(sharedFields, /label="市集名稱"/);
assert.match(sharedFields, /inline-flex min-h-11 min-w-0 max-w-full/);
const paymentFields = readFileSync(join(root, 'components/markets/MarketPaymentDeadlineFields.tsx'), 'utf8');
assert.match(paymentFields, /min-h-12 w-full min-w-0 max-w-full/);
assert.match(paymentFields, /const locked = disabled \|\| !ready/);
assert.match(sharedFields, /label="市集日期（可複選）"/);
assert.match(sharedFields, /mode\?: 'owner' \| 'manager'/);

assert.match(fullScreenForm, /h-\[100dvh\]/);
assert.match(fullScreenForm, /sm:max-w-3xl/);
assert.match(fullScreenForm, /env\(safe-area-inset-bottom\)/);

assert.match(timePicker, /useDateTimePicker/);
const pickerHook = readFileSync(join(root, 'hooks/useDateTimePicker.ts'), 'utf8');
assert.match(pickerHook, /optionsRef\.current\.onChange\(value\)/);
assert.match(pickerHook, /if \(!mounted\) \{ handle\.destroy\(\)/);

assert.match(ownerDetail, /const EditMarketForm = dynamic\(/);
assert.match(ownerDetail, /market && showEditForm &&/);
assert.match(staffDetail, /const EditMarketForm = dynamic\(/);
assert.match(staffDetail, /showEditMarketForm &&/);

console.log('PASS progressive market form UI and lazy-loading guardrails');
