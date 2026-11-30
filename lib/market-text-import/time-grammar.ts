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
