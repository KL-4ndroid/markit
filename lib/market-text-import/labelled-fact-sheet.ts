import { dateKey, enumerateDates, normalizeForMatch, DAY_MS } from './date-grammar';
import { readUniformOperatingRange } from './time-grammar';
import type { SourceLine } from './document-grammar';

type Key = 'name' | 'dates' | 'hours' | 'location' | 'payment' | 'deadline' | 'registrationDeadline' | 'registrationLink';
export type LabelledRow = { key: Key; value: string; line: SourceLine; label: string };
const aliases: Record<string, Key> = {
  活動名稱:'name', 市集名稱:'name', 活動名:'name', 市集名:'name', 名稱:'name',
  活動日期:'dates', 市集日期:'dates', 出攤日期:'dates', 舉辦日期:'dates', 日期:'dates', 檔期:'dates',
  活動時間:'hours', 市集時間:'hours', 營業時間:'hours', 開放時間:'hours', 舉辦時間:'hours', 時間:'hours',
  活動地點:'location', 市集地點:'location', 舉辦地點:'location', 地點:'location', 場地:'location', 活動場地:'location',
  繳費連結:'payment', 付款連結:'payment', 付款網址:'payment', 繳費網址:'payment',
  繳費截止日期:'deadline', 繳費截止時間:'deadline', 繳費截止:'deadline', 繳費期限:'deadline',
  付款截止日期:'deadline', 付款期限:'deadline', 匯款截止:'deadline', 匯款期限:'deadline',
  報名截止日期:'registrationDeadline', 報名截止時間:'registrationDeadline', 報名截止:'registrationDeadline', 報名期限:'registrationDeadline',
  付款截止時間:'deadline', 付款截止:'deadline', 匯款截止日期:'deadline', 匯款截止時間:'deadline', 繳款截止日期:'deadline', 繳款截止時間:'deadline', 繳款期限:'deadline',
  招募截止日期:'registrationDeadline', 招募截止:'registrationDeadline', 回覆截止日期:'registrationDeadline', 回覆截止:'registrationDeadline', 確認截止日期:'registrationDeadline', 確認截止:'registrationDeadline', 公告日期:'registrationDeadline', 錄取公告日期:'registrationDeadline',
  報名連結:'registrationLink', 報名網址:'registrationLink',
};

// Strip only leading list markers for matching. Never rewrite the source line,
// the field value, or a middle dot within a name or venue.
const prefix = /^[\s・･·•●◦▪▫■◆◇★☆※▩✦‧]+|^\s*[-*]\s+|^\s*\d{1,2}[.、)]\s*/u;
// Clipboard formatting controls are ignored at field boundaries, not in
// source evidence or meaningful names/venues.
const boundary = /^[\s\u200B\u2060\uFEFF]+|[\s\u200B\u2060\uFEFF]+$/gu;
const trimBoundary = (value:string) => value.replace(boundary,'');
const cleanLabel = (value:string) => normalizeForMatch(value.replace(/[\u200B\u2060\uFEFF]/gu,'').replace(/\*\*/g,'')).replace(/\s+/g,'');
export const matchingRow = (value:string) => trimBoundary(trimBoundary(value).replace(prefix,''));
export const readLabelledRow = (line: SourceLine): LabelledRow | null => {
  const raw = matchingRow(line.text);
  const match = raw.match(/^([^：:｜|]{1,30})[：:｜|]\s*(.+)$/u);
  if (!match) return null;
  const label = cleanLabel(match[1]);
  if (!Object.prototype.hasOwnProperty.call(aliases,label)) return null;
  const value=trimBoundary(match[2].replace(/^\*\*(?=\s)/,'').replace(/^\s*\*\*(.+)\*\*\s*$/u,'$1'));
  if(!value)return null;
  return {key:aliases[label],value,line,label};
};
export const isSectionHeading = (raw: string) => /^(?:(?:[一二三四五六七八九十]+|\d{1,2})[、.]\s*)?(?:活動|市集)(?:基本)?資訊(?:及(?:繳費|付款|報名)(?:連結|資訊))?[:：]?$/u.test(trimBoundary(raw).replace(/^#{1,6}\s+/,'').replace(/\*\*/g,'').replace(/[\u200B\u2060\uFEFF]/gu,'').replace(/\s+/g,''));

// Date role is determined by the field label, never by date count.
export const isAdministrativeDateRow = (line:SourceLine):boolean => {
  const row=readLabelledRow(line);
  return row?.key==='deadline'||row?.key==='registrationDeadline';
};
export const isAdministrativeFieldRow = (line:SourceLine):boolean => {
  const row=readLabelledRow(line);
  return row?.key==='deadline'||row?.key==='registrationDeadline'||row?.key==='payment'||row?.key==='registrationLink';
};

// A bounded fact sheet is a single document of explicit labelled rows,
// optionally preceded by a generic section heading. Other document shapes
// (receipts, multiple events, cancellation, selections, fee ledgers, prose)
// continue through existing adapters and safety rules.
export function readLabelledFactSheet(lines: SourceLine[]): LabelledRow[] | null {
  let nonblank=lines.filter(line=>trimBoundary(line.text));
  // A matched, standalone outer quote is presentation, not an event row.
  // Do not strip arbitrary or unmatched delimiters inside a document.
  const pairs:Record<string,string>={'{':'}','｛':'｝','「':'」','『':'』'};
  const opening=trimBoundary(nonblank[0]?.text??'');
  const closing=trimBoundary(nonblank.at(-1)?.text??'');
  if(Object.prototype.hasOwnProperty.call(pairs,opening)&&pairs[opening]===closing){
    nonblank=nonblank.slice(1,-1);
  }
  if (nonblank.length<3||nonblank.length>24) return null;
  const body=isSectionHeading(nonblank[0].text)?nonblank.slice(1):nonblank;
  const parsed=body.map(readLabelledRow);
  if(parsed.some(row=>!row))return null;
  const rows=parsed.filter((row):row is LabelledRow=>row!==null);
  const names=rows.filter(row=>row.key==='name');
  if(names.length!==1||!rows.some(row=>row.key==='dates')||!rows.some(row=>row.key==='location'))return null;
  // Keep the established plain-text routes unless a supported new shape
  // is present. This avoids changing unrelated historical notice behavior.
  if(!isSectionHeading(nonblank[0].text)&&!body.some(line=>prefix.test(trimBoundary(line.text))||/\*\*|[\u200B\u2060\uFEFF]/u.test(line.text))&&
     !rows.some(row=>row.key==='dates'&&/(?:20\d{2}-\d{1,2}-\d{1,2}|年|[（(][日一二三四五六][、,，])/.test(row.value)))return null;
  return rows;
}

export function readLabelledDateRange(raw: string): string[] | null {
  let value=normalizeForMatch(raw.replace(/[\u200B\u2060\uFEFF]/gu,''));
  const suffix=value.match(/\s*\(([^()]*)\)$/u);
  let weekdays:string[]|null=null;
  if(suffix){
    const annotation=suffix[1].replace(/\s/g,'');
    if(!/^[日一二三四五六](?:[、,，]?[日一二三四五六])*$/u.test(annotation))return null;
    weekdays=annotation.replace(/[、,，]/g,'').split('');
    value=value.slice(0,suffix.index).trim();
  }
  value=value.replace(/\s*年\s*/g,'/').replace(/\s*月\s*/g,'/').replace(/(\d)\s*日/g,'$1')
    .replace(/\s*([/.])\s*/g,'$1');
  const m=value.match(/^(20\d{2})[./-](\d{1,2})[./-](\d{1,2})(?:\s*(?:-|~|至)\s*(?:(20\d{2})[./-])?(?:(\d{1,2})[./-])?(\d{1,2}))?$/u);
  if(!m)return null;
  const year=Number(m[1]),month=Number(m[2]);
  const endMonth=Number(m[5]??m[2]);
  const start=dateKey(year,month,Number(m[3]));
  const end=m[6]?dateKey(Number(m[4]??(endMonth<month?year+1:year)),endMonth,Number(m[6])):start;
  if(!start||!end||end<start||(Date.parse(end)-Date.parse(start))/DAY_MS>365)return null;
  const dates=enumerateDates(start,end);
  if(weekdays){
    const actual=dates.map(date=>'日一二三四五六'[new Date(date).getUTCDay()]);
    if(weekdays.length!==actual.length||weekdays.some((day,index)=>day!==actual[index]))return null;
  }
  return dates;
}

export function readLabelledHours(raw:string){
  const value=normalizeForMatch(raw.replace(/[\u200B\u2060\uFEFF]/gu,''));
  if(!/^\d{1,2}:\d{2}\s*[-~至]\s*\d{1,2}:\d{2}$/u.test(value))return null;
  return readUniformOperatingRange('活動時間:'+value);
}
