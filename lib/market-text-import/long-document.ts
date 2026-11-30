import { parseMarketText } from './parser';
import { validateParsedMarketDraft } from './validation';
import type { ParseMarketTextRequest, ParseMarketTextResponse } from './types';

// The original parser contract remains unchanged. This separate, explicitly
// user-confirmed path never silently truncates the source or uses a legacy
// fallback against a very long document.
const MAX_FULL_CODE_POINTS = 60_000;
const MAX_FOCUS_CODE_POINTS = 20_000;

export interface LongMarketFocus {
  start: number;
  end: number;
  text: string;
}

export function findLongMarketFocus(inputText: string): LongMarketFocus | null {
  const points = Array.from(inputText);
  if (points.length <= MAX_FOCUS_CODE_POINTS || points.length > MAX_FULL_CODE_POINTS) return null;
  const lines: Array<{ text: string; start: number; end: number }> = [];
  let offset = 0;
  for (const line of inputText.split('\n')) {
    const end = offset + Array.from(line).length;
    lines.push({ text: line, start: offset, end });
    offset = end + 1;
  }
  const clean = (value: string) => value.normalize('NFKC')
    .replace(/&(?:nbsp|#160|#xA0|#32|#x20);/gi, ' ')
    .replace(/\*\*/g, '').replace(/^[\s▰▱]+|[\s▰▱\\]+$/g, '');
  const decorated = lines.flatMap((line, index) => /[▰▱]/.test(line.text)
    ? [{ line, index, value: clean(line.text) }] : []);
  const titles = decorated.filter(row => /企劃《[^》]+》/.test(row.value));
  const dates = decorated.filter(row => /^活動日期$/.test(row.value));
  const times = decorated.filter(row => /^活動時間(?:\s*\(.*\))?$/.test(row.value));
  const places = decorated.filter(row => /^活動地點$/.test(row.value));
  if ([titles, dates, times, places].some(group => group.length !== 1)) return null;
  const [title, date, time, place] = [titles[0], dates[0], times[0], places[0]];
  if (!(title.index < date.index && date.index < time.index && time.index < place.index)) return null;
  const next = decorated.find(row => row.index > place.index);
  // Require a visible boundary after the venue and only one venue content line.
  if (!next) return null;
  const venue = lines.slice(place.index + 1, next.index).filter(line => line.text.trim() && line.text.trim() !== '\\');
  if (venue.length !== 1) return null;
  const start = title.line.start;
  const end = next.line.start;
  if (end <= start || end - start > MAX_FOCUS_CODE_POINTS) return null;
  return { start, end, text: points.slice(start, end).join('') };
}

export function parseFocusedMarketText(request: ParseMarketTextRequest, focus: LongMarketFocus): ParseMarketTextResponse {
  const current = findLongMarketFocus(request.inputText);
  if (!current || current.start !== focus.start || current.end !== focus.end || current.text !== focus.text) {
    return { ok: false, error: { code: 'input_too_long' } };
  }
  const response = parseMarketText({ ...request, inputText: current.text });
  if (!response.ok) return response;
  // A focused excerpt is not the entire document. No financial, equipment or
  // other side-effect-related candidate is permitted to enter the form.
  if (response.draft.events.length !== 1 || response.draft.disposition !== 'single_candidate') {
    return { ok: false, error: { code: 'input_too_long' } };
  }
  const core = new Set(['name', 'dates', 'location', 'operatingStartTime', 'operatingEndTime']);
  for (const event of response.draft.events) {
    for (const candidate of event.candidates) {
      if (!core.has(candidate.field)) candidate.applyPolicy = 'never';
    }
  }
  for (const evidence of response.draft.evidence) {
    if (evidence.source === 'input_text' && evidence.start !== null && evidence.end !== null) {
      evidence.start += current.start;
      evidence.end += current.start;
    }
  }
  const result = validateParsedMarketDraft(request.inputText, request.referenceDate, response.draft);
  return result.valid ? response : { ok: false, error: { code: 'internal_error' } };
}
