import { normalizeForMatch } from './date-grammar';
import type { SourceLine } from './document-grammar';
import { isAdministrativeFieldRow, isSectionHeading, readLabelledRow } from './labelled-fact-sheet';

// Event segmentation operates on original lines; no evidence or I/O mutations.
export const looksLikeLabel = (line: string): boolean => /^(?:[▪▩★✓>\\\s]*|\d+[.、]\s*)?(?:活動|市集|本次|原錄取|錄取|入選|報名|招募|徵選|繳費|匯款|付款|公告|地點|日期|時間|費用|設備|攤位|保證金|品牌|聯絡|電子|E-?MAIL|Email|姓名|地址|商品|回答|是否|進場|撤場|報到|檔期|租金)[^｜|]{0,14}[：:｜|]/i.test(line);

export const cleanHeading = (line: string): string => line
  .replace(/^[>\s\\]+/, '')
  .replace(/^[◤◢▚▩▪★✓]+\s*/, '')
  .replace(/[◤◢]$/g, '')
  .replace(/\s*(?:攤商與合作夥伴)?報名表(?:回函)?$/i, '')
  .trim();

export const isEventHeading = (lines: SourceLine[], index: number, previousLine?: SourceLine | null): boolean => {
  const raw = lines[index]?.text.trim() ?? '';
  const line = cleanHeading(raw);
  if (!line || line.length > 80) return false;
  // Recognized field rows and generic section headings are never identities.
  // A payment cutoff can describe an event, but cannot start another one.
  if(readLabelledRow(lines[index])||isSectionHeading(raw))return false;
  if (/^活動[一二三四五六七八九十\d]+[｜|]/.test(line)) return true;
  if (/^[^：:]{1,10}場[：:].*\d{1,2}[/.]\d{1,2}/.test(line)) return true;
  if (looksLikeLabel(line)) return false;
  // A confirmed admission heading with its own series, date and name is
  // independently identifiable, even when only a deadline follows it.
  // Do not depend on a nearby administrative date to prove event identity.
  if(/(?:通知您錄取|恭喜錄取|確認錄取)\s+[^｜|：:]{1,40}[｜|]\s*\d{1,2}[/.]\d{1,2}\s*[-–—－~～至]\s*(?:\d{1,2}[/.])?\d{1,2}\s*[｜|]\s*[^｜|]{1,50}$/.test(line))return true;
  if (/[。！!?]$/.test(line)) return false;
  if (/(同步招募中|活動資訊|市集資訊|報名資訊|費用說明|注意事項|確認金額|引用錄取資訊|兩場場次時間與地點|活動邀請|最新場次|回函|報名表|已選場次|公開場次|請見.*表單|合作店品牌進駐)/.test(raw)) return false;
  if (/生活節/.test(line) && lines.slice(index + 1, index + 5).some((item) => /^[^：:]{1,10}場[：:]/.test(item.text.trim()))) return false;
  if (/(廣場|倉庫|會展中心|公園)/.test(line) && !/(活動|場次|嘉年華|生活節|設計節)/.test(line)) return false;
  if (!/(市集|嘉年華|生活節|設計節|餐酒節|派對|Party|活動|場次|小市|開嘉|法國生活節)/i.test(line)) {
    const nextTwo = lines.slice(index + 1, index + 3).filter(item=>!isAdministrativeFieldRow(item)).map((item) => item.text).join('\n');
    if (/日期\s*[：:]|\d{1,2}[/.]\d{1,2}/.test(nextTwo) && /地點\s*[：:]/.test(nextTwo)) return true;
    if (!/^(?:台北|新北|桃園|台中|台南|高雄|嘉義|宜蘭)[｜|].+/.test(line)) return false;
  }
  const previous = previousLine === undefined
    ? [...lines.slice(0, index)].reverse().find(item => item.text.trim())
    : previousLine;
  if (previous && /^\d{1,2}[/.]\d{1,2}/.test(previous.text.trim()) && /市集/.test(line)) return true;
  const following = lines.slice(index + 1, index + 5).filter(item=>!isAdministrativeFieldRow(item)).map((item) => normalizeForMatch(item.text)).join('\n');
  return /(日期|場次|\d{1,4}[/.月]\d{1,2})/.test(following);
};

export const findEventSegments = (lines: SourceLine[]): SourceLine[][] => {
  const headingIndexes: number[] = [];
  const previousByIndex: Array<SourceLine | null> = [];
  const parentByIndex: Array<SourceLine | null> = [];
  let previous: SourceLine | null = null;
  let parent: SourceLine | null = null;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    previousByIndex.push(previous);
    parentByIndex.push(parent);
    if (isEventHeading(lines, index, previous)) headingIndexes.push(index);
    if (line.text.trim()) previous = line;
    if (/生活節/.test(line.text) && !looksLikeLabel(line.text)) parent = line;
  }
  if (headingIndexes.length < 2) return [lines];

  const commonPrefix = lines.slice(0, headingIndexes[0]);
  const useCommonPrefix = headingIndexes.some((index) => /^(?:台北|新北|桃園|台中|台南|高雄|嘉義|宜蘭)[｜|]/.test(lines[index].text.trim()));
  const segments = headingIndexes.map((start, headingOffset) => {
    const nextHeading = headingIndexes[headingOffset + 1];
    const nextHasDatePrelude = nextHeading !== undefined && /^\d{1,2}[/.]\d{1,2}/.test(lines[nextHeading - 1]?.text.trim() ?? '');
    const normalEnd = nextHeading === undefined ? lines.length : nextHasDatePrelude ? nextHeading - 1 : nextHeading;
    const offset = lines.slice(start + 1, normalEnd).findIndex(line =>
      /^(?:合作店品牌進駐|進駐全臺遊牧商店|中山店寄售)/.test(line.text.trim()));
    const trailingNonEvent = offset < 0 ? -1 : start + 1 + offset;
    const end = trailingNonEvent >= 0 ? trailingNonEvent : normalEnd;
    const previousNonBlank = previousByIndex[start];
    const datePrelude = previousNonBlank && /^\d{1,2}[/.]\d{1,2}\s*(?:[-~～至]\s*\d{1,2}(?:[/.]\d{1,2})?)?$/.test(previousNonBlank.text.trim())
      ? [previousNonBlank]
      : [];
    const cityDateHeading = /^[^：:]{1,10}場[：:].*\d{1,2}[/.]\d{1,2}/.test(lines[start].text.trim());
    const parentHeading = cityDateHeading
      ? parentByIndex[start]
      : undefined;
    const prefix = useCommonPrefix ? commonPrefix : parentHeading ? [parentHeading] : datePrelude;
    return [...prefix, ...lines.slice(start, end)];
  });
  return segments.length >= 2 ? segments : [lines];
};

