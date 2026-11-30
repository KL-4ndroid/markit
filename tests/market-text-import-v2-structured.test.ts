import assert from 'node:assert/strict';
import { parseMarketText } from '../lib/market-text-import/parser';
import { validateParsedMarketDraft } from '../lib/market-text-import/validation';
import { buildMarketTextImportPatch } from '../lib/market-text-import/merge';
import { MARKET_TEXT_IMPORT_V2_CASES } from './fixtures/market-text-import-v2-user-scenarios';

for (const fixture of MARKET_TEXT_IMPORT_V2_CASES.slice(1)) {
  const result = parseMarketText({ inputText: fixture.inputText, referenceDate: fixture.referenceDate, locale: 'zh-TW' });
  if (!result.ok) assert.fail(fixture.id + ': ' + result.error.code);
  const { draft } = result;
  const validity = validateParsedMarketDraft(fixture.inputText, fixture.referenceDate, draft);
  assert.equal(validity.valid, true, validity.errors.join('; '));
  assert.equal(draft.events.length, fixture.expected.length, fixture.id);
  assert.equal(draft.disposition, fixture.expected.length > 1 ? 'event_selection_required' : 'single_candidate');
  for (const [index, expected] of fixture.expected.entries()) {
    const event = draft.events[index];
    const patch = buildMarketTextImportPatch(event, event.candidates.map(c => ({ candidateId: c.id })));
    assert.deepEqual(patch.formData, { name: expected.name, dates: expected.dates, location: expected.location });
    const operating = event.candidates.find(c => c.field === 'operatingStartTime');
    assert.equal(operating?.applyPolicy, 'never');
    assert.equal(operating?.status, 'unsupported');
    const times = operating?.value as { kind: string; entries: Array<{ date: string; start: string; end: string }> };
    assert.equal(times.kind, 'per_date');
    assert.deepEqual(times.entries.map(t => t.date), expected.dates);
    if (fixture.id === 'V2-002') {
      assert.deepEqual(times.entries.map(t => [t.start, t.end]), [['17:00', '24:30'], ['14:00','21:00'], ['14:00','21:00'], ['14:00','21:00']]);
      const check = event.candidates.find(c => c.field === 'checkInTime');
      assert.equal(check?.applyPolicy, 'never');
      assert.deepEqual((check?.value as typeof times).entries.map(t => [t.start, t.end]), [['16:00','16:30'],['13:00','13:30'],['13:00','13:30'],['13:00','13:30']]);
    } else {
      assert.equal(times.entries.at(-1)?.end, '20:00');
      assert.ok(times.entries.slice(0, -1).every(t => t.end === '22:00'));
    }
  }
}
console.log('market text import V2 structured headings and named sessions passed');
