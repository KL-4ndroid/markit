import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(__dirname, '..');
const addForm = readFileSync(join(root, 'components/markets/AddMarketForm.tsx'), 'utf8');
const marketFields = readFileSync(join(root, 'components/markets/MarketFormFields.tsx'), 'utf8');
const panel = readFileSync(join(root, 'components/markets/MarketTextImportPanel.tsx'), 'utf8');
const merge = readFileSync(join(root, 'lib/market-text-import/merge.ts'), 'utf8');

assert.match(addForm, /<MarketTextImportPanel/);
assert.match(addForm, /showMarketTextImportDialog/);
assert.match(addForm, /title="從市集資訊帶入"/);
assert.match(addForm, /onImportFromMarketText=\{MARKET_TEXT_IMPORT_ENABLED/);
assert.match(addForm, /marketTextImportInput/);
assert.match(addForm, /hasImportText/);
assert.match(addForm, /onApply=\{handleImportApply\}/);
assert.match(marketFields, /從市集資訊帶入/);
assert.match(marketFields, /type="button"[\s\S]*onClick=\{onImportFromMarketText\}/);
assert.match(marketFields, /onImportFromMarketText/);
assert.doesNotMatch(
  addForm.slice(addForm.indexOf('const handleImportApply'), addForm.indexOf('const focusFirstError')),
  /createMarket|handleSubmit|onSuccess/,
  'applying parsed fields must not submit or create a market',
);

assert.match(panel, /<textarea/);
assert.match(panel, /分析資訊/);
assert.match(panel, /帶入已確認的資訊/);
assert.match(panel, /type="checkbox"/);
assert.match(panel, /type="radio"/);
assert.match(panel, /查看資訊來源/);
assert.match(panel, /保留原有內容/);
assert.match(panel, /原文已變更，請重新分析後再套用/);
assert.match(panel, /await import\('@\/lib\/market-text-import\/parser'\)/);
assert.doesNotMatch(panel, /^import \{ parseMarketText \}/m, 'parser should stay out of the initial form bundle');
assert.doesNotMatch(panel, /fetch\(|createMarket|supabase|from ['"][^'"]*(?:openai|llm)/i);

assert.doesNotMatch(merge, /\b(?:window|document|navigator|localStorage|sessionStorage|indexedDB)\b/);
assert.match(merge, /candidate\.applyPolicy === 'eligible'/);
assert.match(merge, /candidate\.applyPolicy === 'requires_option' && Boolean\(selection\.optionId\)/);

console.log('market text import Gate 7 preview UI and safe-merge guardrails passed');

assert.match(panel,/實際報名與勾選項目/);
assert.match(panel,/原文應繳金額/);
assert.match(panel,/帶入後仍可修改，不會直接建立市集/);
assert.match(panel,/取消衝突的勾選/);
assert.match(panel,/不帶入此方案/);
assert.match(panel,/selectionPreview\.blockedIds\.length/);
assert.ok(panel.indexOf('aria-label="市集基本資訊"')<panel.indexOf('id="registration-preview-heading"'));
assert.match(panel,/!resultIsStale && registrationPreview/);

assert.match(panel,/系統計算合計/);
assert.match(panel,/金額差異/);
assert.match(panel,/接下來怎麼做/);
assert.match(panel,/lg:grid-cols-\[minmax\(0,2fr\)_minmax\(0,3fr\)\]/);
assert.match(panel,/aria-expanded=\{sourceExpanded\|\|resultIsStale\}/);
assert.match(panel,/sticky bottom-0/);
assert.match(panel,/onApply\(patch,\{selectedCount/);
assert.match(addForm,/aria-label="本次帶入結果"/);
assert.match(addForm,/setImportReview\(null\)/);
assert.doesNotMatch(addForm.slice(addForm.indexOf('const currentDraft'),addForm.indexOf('const currentImportValues')), /importReview/);

assert.match(panel,/文字解析 V2\.4\.1/);
assert.match(panel,/核心分析／/);
assert.ok(panel.indexOf('setSelectedEventId(event?.id ?? null)')<panel.indexOf("stage = '補充報名資訊'"));
assert.match(panel,/基本欄位已分析；補充報名資訊未完成/);

assert.match(addForm,/presentation="workspace"/);
assert.match(panel,/sourceInputRef\.current\?\.blur\(\)/);
assert.match(panel,/data-mobile-stage=\{showMobileReview/);
assert.match(panel,/scrollRef\.current\.scrollTop = resetReviewScroll\.current \? 0 : savedReviewScroll\.current/);
assert.match(panel,/savedReviewScroll\.current = scrollRef\.current\?\.scrollTop/);
assert.match(panel,/analysisLock\.current = true/);
assert.match(panel,/analysisLock\.current = false/);
assert.match(panel,/market-import-source-actions/);
assert.match(panel,/disabled\|\|isAnalyzing\|\|resultIsStale\|\|selectedCount===0/);
assert.match(panel,/market-import-input[^"]*text-base/);
assert.match(panel,/market-import-scroll/);
assert.match(panel,/market-import-actions/);
