// Pure clock grammar, shared by parser and form patch boundaries.
// 24:xx is only representable as an explicit next-day review value.
export const structuredClock = (s: string, allowMidnight = false): boolean =>
  /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(s) || (allowMidnight && /^24:[0-5]\d$/.test(s));

export const normalizeClockParts = (hour: string, minute: string): string =>
  hour.padStart(2, '0') + ':' + minute;

export const validNoticeHours = (start: string, end: string): boolean =>
  structuredClock(start) && structuredClock(end) && start < end;

// Keep every syntactic range, including invalid ranges. Never skip a malformed
// first pair and silently substitute a later logistical clock.
export const scanClockRanges = (value: string): Array<{ start: string; end: string; valid: boolean }> =>
  Array.from(value.matchAll(/(?<!\d)(?<!\d:)(\d{1,2}):(\d{2})\s*(?:-|~|至)\s*(\d{1,2}):(\d{2})(?![\d:])/g), match => {
    const start = normalizeClockParts(match[1], match[2]);
    const end = normalizeClockParts(match[3], match[4]);
    return { start, end, valid: validNoticeHours(start, end) };
  });

// Only a labelled, uniform operating range may discard an explicitly
// parenthesized arrival window. Other extra clocks remain ambiguous.
export const isOperatingTimeLabel = (value: string): boolean =>
  /^(?:(?:[▪▩★]|\d+[.、])\s*)?(?:(?:[兩二三四五六七八九十\d]+[天日])?統一)?(?:市集活動|活動|市集|營業)?時間\s*[:|]/.test(value);

export const readUniformOperatingRange = (value: string): { start: string; end: string } | null => {
  if (!isOperatingTimeLabel(value) || /平日|假日|最後一日|未註明上午或下午|上午下午未註明/.test(value)) return null;
  const schedule = value.replace(/\s*\(報到時間(?:為|[:|])?\s*\d{1,2}:\d{2}\s*[-~至]\s*\d{1,2}:\d{2}\)\s*$/,'');
  const payload = schedule.replace(/^.*?[:|](?=\s*\S)/,'').trim();
  if (isDateScopedOperatingRow(payload)) return null;
  const ranges=scanClockRanges(schedule);
  return ranges.length===1&&ranges[0].valid?{start:ranges[0].start,end:ranges[0].end}:null;
};

// A date-specific range is not a uniform schedule merely because it is
// the first row after a label. Preserve the existing single-value boundary.
export const isDateScopedOperatingRow = (value: string): boolean =>
  /^(?:20\d{2}[/.])?\d{1,2}[/.月]\s*\d{1,2}(?:日)?(?:\s*\([^)]*\))?\s*(?:[-~、,]\s*(?:\d{1,2}[/.月])?\d{1,2}(?:日)?(?:\s*\([^)]*\))?)?\s+\d{1,2}:\d{2}/.test(value);
