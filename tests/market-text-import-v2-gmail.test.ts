import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseMarketText } from '../lib/market-text-import/parser';
import { validateParsedMarketDraft } from '../lib/market-text-import/validation';
import { buildMarketTextImportPatch } from '../lib/market-text-import/merge';
import type { MarketFormField } from '../lib/market-text-import/types';

type Expected = {
  eventCount?: number; name?: string; dates?: string[]; location?: string;
  boothCost?: number; operatingStartTime?: string; operatingEndTime?: string;
  tableFree?: boolean; chairFree?: boolean; neverApply?: MarketFormField[];
  datesStatus?: string; offeredDates?: string[]; notNewMarket?: boolean;
  events?: Array<{ name: string; dates: string[] }>;
};
type Fixture = { id: string; inputText: string; referenceDate: string; expected: Expected };
const data = JSON.parse(readFileSync(join(__dirname, 'fixtures/market-text-import-v2-gmail-scenarios.json'), 'utf8')) as { cases: Fixture[] };
const fixtures = data.cases;
assert.equal(fixtures.length, 8);
assert.equal(new Set(fixtures.map(f => f.id)).size, fixtures.length);

// Strict value-based diagnostic. Research expectations unsupported by the current
// form are measured separately; unfinished development cases cannot become a gate
// or inflate the pass rate simply because a nonempty name was returned.
const evaluate = (fixture: Fixture) => {
  const result = parseMarketText({ inputText: fixture.inputText, referenceDate: fixture.referenceDate, locale: 'zh-TW' });
  if (!result.ok) return { id: fixture.id, failures: ['parser:' + result.error.code], checks: 1, reviewOnly: [] as string[] };
  const { draft } = result;
  const failures: string[] = [];
  const reviewOnly: string[] = [];
  let checks = 0;
  const eq = (field: string, actual: unknown, expected: unknown) => {
    checks++;
    try { assert.deepEqual(actual, expected); } catch { failures.push(field); }
  };
  eq('evidence/contract', validateParsedMarketDraft(fixture.inputText, fixture.referenceDate, draft).valid, true);
  const patches = draft.events.map(event => {
    const patch = buildMarketTextImportPatch(event, event.candidates.map(c => ({ candidateId: c.id })));
    return { ...patch.formData, ...patch.equipmentFree };
  });
  const expected = fixture.expected;
  if (expected.eventCount !== undefined) eq('eventCount', draft.events.length, expected.eventCount);
  for (const key of ['name', 'dates', 'location', 'boothCost', 'operatingStartTime', 'operatingEndTime', 'tableFree', 'chairFree'] as const) {
    if (expected[key] !== undefined) eq(key, patches[0]?.[key], expected[key]);
  }
  for (const field of expected.neverApply ?? []) eq('unsafe:' + field, patches.some(p => Object.hasOwn(p, field)), false);
  if (expected.datesStatus) eq('datesStatus', draft.events[0]?.candidates.find(c => c.field === 'dates')?.status, expected.datesStatus);
  if (expected.notNewMarket) eq('notNewMarket', ['reject','insufficient'].includes(draft.disposition), true);
  if (expected.offeredDates) {
    reviewOnly.push('offeredDates');
    eq('offeredDates', (draft.events[0]?.candidates.find(c => c.field === 'dates')?.value as { dates?: string[] } | undefined)?.dates, expected.offeredDates);
    eq('unsafe:offeredDates', patches.some(p => Object.hasOwn(p, 'dates')), false);
  }
  if (expected.events) {
    eq('eventCount', draft.events.length, expected.events.length);
    for (const [index, event] of expected.events.entries()) {
      eq('eventName:' + index, patches[index]?.name, event.name);
      // A recurring advertised schedule is not selected attendance.
      if (index === expected.events.length - 1 && fixture.id === 'V2-GM-006') {
        reviewOnly.push('recurringOfferedDates');
        eq('recurringOfferedDates', (draft.events[index]?.candidates.find(c => c.field === 'dates')?.value as { dates?: string[] } | undefined)?.dates, event.dates);
        eq('unsafe:recurringOfferedDates', patches[index]?.dates, undefined);
      } else eq('eventDates:' + index, patches[index]?.dates, event.dates);
    }
  }
  return { id: fixture.id, failures, checks, reviewOnly };
};

const report = fixtures.map(evaluate);
console.log('market text import V2 Gmail strict development diagnostics: ' + JSON.stringify(report));
for (const item of report) assert.deepEqual(item.failures, [], 'Gmail regression ' + item.id);

const first = fixtures[0];
for (const inputText of [
  first.inputText.replace('總計\nNT$ 2,600', '總計\nNT$ 2,800'),
  first.inputText.replace('× 2 天', '× 3 天'),
  first.inputText.replace('02/20- 21二日', '02/19- 20二日'),
  first.inputText.replace('總計\n', '桌椅租借費\nNT$ 200\n總計\n'),
]) {
  const result = parseMarketText({ inputText, referenceDate: first.referenceDate, locale: 'zh-TW' });
  assert.ok(result.ok);
  assert.equal(result.draft.events.length, 1);
  const event = result.draft.events[0];
  assert.equal(event.candidates.some(c => c.field === 'boothCost' && c.applyPolicy === 'eligible'), false);
  assert.equal(validateParsedMarketDraft(inputText, first.referenceDate, result.draft).valid, true);
}
console.log('market text import V2 Gmail plain registration safety passed');
