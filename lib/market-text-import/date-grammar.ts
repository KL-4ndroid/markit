// Pure calendar grammar. No browser, persistence, network or evidence mutations.
export const DAY_MS = 86_400_000;

export const normalizeForMatch = (value: string): string => value
  .normalize('NFKC')
  .replace(/[：︰]/g, ':')
  .replace(/[–—－]/g, '-')
  .replace(/[〜～]/g, '~')
  .replace(/[ 	]+/g, ' ')
  .trim();

export const isValidDateKey = (value: string): boolean => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
};

export const dateKey = (year: number, month: number, day: number): string | null => {
  const value = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isValidDateKey(value) ? value : null;
};

export const enumerateDates = (start: string, end: string): string[] => {
  const startTime = Date.parse(`${start}T00:00:00Z`);
  const endTime = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime < startTime) return [];
  const output: string[] = [];
  for (let time = startTime; time <= endTime; time += DAY_MS) {
    output.push(new Date(time).toISOString().slice(0, 10));
  }
  return output;
};

export const shortStructuredRange = (start: string | null, end: string | null): string[] => {
  if (!start || !end || end < start || (Date.parse(end) - Date.parse(start)) / DAY_MS > 13) return [];
  return enumerateDates(start, end);
};

export const readNoticeRange = (raw: string, year: number): string[] => {
  const value = normalizeForMatch(raw).replace(/\s*([/.])\s*/g,'$1').replace(/\(([日一二三四五六])([日一二三四五六])\)$/, '$1$2');
  const m = value.match(/^(?:(20\d{2})[/.])?(\d{1,2})[/.](\d{1,2})(?:\s*\(([日一二三四五六])\))?\s*[-~至]\s*(?:(20\d{2})[/.])?(?:(\d{1,2})[/.])?(\d{1,2})(?:\s*\(([日一二三四五六])\))?(?:\s*([日一二三四五六])([日一二三四五六])|\s*\(([日一二三四五六])\s*-\s*([日一二三四五六])\))?$/);
  if(!m) return [];
  const y=Number(m[1]??year);
  const start=dateKey(y,Number(m[2]),Number(m[3]));
  const end=dateKey(Number(m[5]??(Number(m[6]??m[2])<Number(m[2])?y+1:y)),Number(m[6]??m[2]),Number(m[7]));
  if(!start||!end) return [];
  const first=m[4]??m[9]??m[11],last=m[8]??m[10]??m[12],days='日一二三四五六';
  if((first&&days[new Date(start).getUTCDay()]!==first)||(last&&days[new Date(end).getUTCDay()]!==last)) return [];
  return shortStructuredRange(start,end);
};
export const readRecentNoticeRange = (referenceDate: string, raw: string): string[] => {
  const year=Number(referenceDate.slice(0,4));
  if(/^\s*20\d{2}\s*[/.]/.test(raw)) return readNoticeRange(raw,year);
  const possible=[year-1,year,year+1].map(y=>readNoticeRange(raw,y)).filter(dates=>{
    if(!dates.length) return false;
    const delta=(Date.parse(dates[0])-Date.parse(referenceDate))/DAY_MS;
    return delta>=-30&&delta<=180;
  });
  return possible.length===1?possible[0]:[];
};

// Dot-separated days are a list, not a decimal or an arbitrary range.
// Require explicit matching weekday evidence and exactly two consecutive days.
export const readDotDayPair = (referenceDate: string, raw: string): string[] => {
  const value=normalizeForMatch(raw);
  const m=value.match(/^(\d{1,2})\/(\d{1,2})\.(\d{1,2})\s*\(([日一二三四五六])\.([日一二三四五六])\)$/);
  if(!m) return [];
  const dates=readRecentNoticeRange(referenceDate,m[1]+'/'+m[2]+'('+m[4]+')-'+m[1]+'/'+m[3]+'('+m[5]+')');
  return dates.length===2?dates:[];
};

// A decorative date row must explicitly supply a weekday for every day.
// The glyph used as the range separator is normalized only in this grammar.
export const readDecoratedDaySequence = (referenceDate: string, raw: string): string[] => {
  const value=normalizeForMatch(raw);
  const m=value.match(/^(\d{1,2})\.\s*(\d{1,2})\s*(𓂃|\+)\s*(?:(\d{1,2})\.\s*)?(\d{1,2})\s+([日一二三四五六]{2,7})$/u);
  if(!m) return [];
  const dates=readRecentNoticeRange(referenceDate,m[1]+'/'+m[2]+'-'+(m[4]??m[1])+'/'+m[5]);
  if(!dates.length||dates.length!==m[6].length||(m[3]==='+'&&dates.length!==2)) return [];
  const weekdays=dates.map(date=>'日一二三四五六'[new Date(date).getUTCDay()]).join('');
  return weekdays===m[6]?dates:[];
};
