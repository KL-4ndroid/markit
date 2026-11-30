import assert from 'node:assert/strict';
import { parseMarketText } from '../lib/market-text-import/parser';
import { validateParsedMarketDraft } from '../lib/market-text-import/validation';
import { buildMarketTextImportPatch } from '../lib/market-text-import/merge';
import { MARKET_TEXT_IMPORT_V2_CASES } from './fixtures/market-text-import-v2-user-scenarios';

const fixture = MARKET_TEXT_IMPORT_V2_CASES[0];
const run = (inputText: string) => {
  const result = parseMarketText({ inputText, referenceDate: fixture.referenceDate, locale: 'zh-TW' });
  if (!result.ok) assert.fail(result.error.code);
  const validation = validateParsedMarketDraft(inputText, fixture.referenceDate, result.draft);
  assert.equal(validation.valid, true, validation.errors.join('; '));
  assert.equal(result.draft.disposition, 'single_candidate');
  assert.equal(result.draft.events.length, 1);
  return result.draft.events[0];
};
const event = run(fixture.inputText);
const expected = fixture.expected[0];
const patch = buildMarketTextImportPatch(event, event.candidates.map(candidate => ({ candidateId: candidate.id })));
assert.deepEqual(patch.formData, {
  name: expected.name, dates: expected.dates, location: expected.location, boothCost: expected.boothCost,
});
assert.equal(event.candidates.some(candidate => candidate.field === 'operatingStartTime' || candidate.field === 'operatingEndTime'), false);
const mismatched = run(fixture.inputText.replace('**NT$ 3,000**', '**NT$ 3,500**'));
assert.equal(mismatched.candidates.some(candidate => candidate.field === 'boothCost' && candidate.applyPolicy === 'eligible'), false);
const wrongDays = run(fixture.inputText.replace('× 2 天', '× 3 天'));
assert.equal(wrongDays.candidates.some(candidate => candidate.field === 'boothCost' && candidate.applyPolicy === 'eligible'), false);

console.log('market text import V2 registration table and fail-closed booth fee passed');
