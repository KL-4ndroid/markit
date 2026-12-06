import type {
  CandidateOption,
  DraftReadiness,
  EvidenceSpan,
  FieldCandidate,
  MarketFormField,
  ParseMarketTextRequest,
  ParseMarketTextResponse,
  ParsedDateValue,
  ParsedMarketDraft,
  ParsedMarketEvent,
  ParsedMoneyValue,
  ParsedEquipmentValue,
  ParsedTimeValue,
} from './types';

import { DAY_MS, normalizeForMatch, isValidDateKey, dateKey, enumerateDates, shortStructuredRange, readNoticeRange, readRecentNoticeRange, readDotDayPair, readDecoratedDaySequence } from './date-grammar';

import { structuredClock, normalizeClockParts, validNoticeHours, scanClockRanges, isOperatingTimeLabel, readUniformOperatingRange, isDateScopedOperatingRow } from './time-grammar';

import { parseAmount, splitClauses, moneyUnit, equipmentType, equipmentQuantity, currencyFor, isSafeMoneyAmount, hasMalformedYuanAmount, hasMalformedPrefixedAmount, readExplicitTwdBoothFee, readLabelledEventFee } from './money-grammar';

import { splitSourceLines, structuredText, noticeRows, phase3Rows, type SourceLine } from './document-grammar';
import { looksLikeLabel, cleanHeading, isEventHeading, findEventSegments } from './event-segmentation';
import { classifyDocument } from './document-classifier';
import { findSemanticSafetyIssues } from './semantic-safety';
import { readRegistrationSelections } from './selected-registration';
import { linkRegistrationFees } from './linked-registration-fees';
import { readNamedSessionReceipt } from './google-forms-receipt';
import { readLabelledFactSheet, readLabelledDateRange, readLabelledHours, readLabelledRow, isAdministrativeDateRow, isAdministrativeFieldRow } from './labelled-fact-sheet';

const MAX_INPUT_CODE_POINTS = 20_000;

interface ParserContext {
  inputText: string;
  referenceDate: string;
  lines: SourceLine[];
  evidence: EvidenceSpan[];
  evidenceKeys: Map<string, string>;
  warnings: ParsedMarketDraft['warnings'];
  ignoreSpans: ParsedMarketDraft['ignoreSpans'];
  sensitiveSpans: ParsedMarketDraft['sensitiveSpans'];
}

interface DateAtom {
  year: number | null;
  month: number;
  day: number;
  start: number;
  end: number;
}

interface EventDraft {
  event: ParsedMarketEvent;
  name: string | null;
  location: string | null;
}

const addEvidence = (
  context: ParserContext,
  line: SourceLine,
  text = line.text,
): string => {
  const linePoints = Array.from(line.text);
  const textPoints = Array.from(text);
  let offset = -1;
  outer: for (let index = 0; index <= linePoints.length - textPoints.length; index += 1) {
    for (let inner = 0; inner < textPoints.length; inner += 1) {
      if (linePoints[index + inner] !== textPoints[inner]) continue outer;
    }
    offset = index;
    break;
  }
  if (offset < 0) throw new Error(`evidence text is not present on source line: ${text}`);
  const start = line.start + offset;
  const end = start + textPoints.length;
  const key = `input:${start}:${end}`;
  const existing = context.evidenceKeys.get(key);
  if (existing) return existing;
  const id = `evidence-${context.evidence.length + 1}`;
  context.evidence.push({ id, source: 'input_text', start, end, text });
  context.evidenceKeys.set(key, id);
  return id;
};

const addReferenceEvidence = (context: ParserContext): string => {
  const key = `reference:${context.referenceDate}`;
  const existing = context.evidenceKeys.get(key);
  if (existing) return existing;
  const id = `evidence-${context.evidence.length + 1}`;
  context.evidence.push({
    id,
    source: 'reference_date',
    start: null,
    end: null,
    text: context.referenceDate,
  });
  context.evidenceKeys.set(key, id);
  return id;
};

const addWarning = (
  context: ParserContext,
  code: ParsedMarketDraft['warnings'][number]['code'],
  severity: ParsedMarketDraft['warnings'][number]['severity'],
  evidenceIds: string[],
  field?: MarketFormField,
): void => {
  context.warnings.push({
    id: `warning-${context.warnings.length + 1}`,
    code,
    severity,
    field,
    evidenceIds,
  });
};

const addCandidate = <T>(
  event: ParsedMarketEvent,
  field: MarketFormField | 'warning_only',
  status: FieldCandidate<T>['status'],
  value: T | null,
  evidenceIds: string[],
  reasonCode: string,
  options?: CandidateOption<T>[],
): FieldCandidate<T> => {
  const id = `${event.id}-${field}-${event.candidates.filter((candidate) => candidate.field === field).length + 1}`;
  const applyPolicy = status === 'choice_required'
    ? 'requires_option'
    : status === 'exact' || status === 'inferable'
      ? 'eligible'
      : 'never';
  const candidate: FieldCandidate<T> = {
    id,
    field,
    status,
    value,
    evidenceIds,
    reasonCode,
    applyPolicy,
    ...(options && options.length > 0 ? { options } : {}),
  };
  event.candidates.push(candidate as FieldCandidate<unknown>);
  event.candidateIds.push(id);
  return candidate;
};

const isAdministrativeDateLine = (line: string): boolean => (
  /(招募|徵選|報名截止|報名時間|繳費|匯款|付款|公告|公佈|對帳|審稿|公開|確認.{0,4}截止|回覆.{0,4}前|優惠時間)/.test(line)
  && !/(錄取日期|入選日期|錄取參加日|報名日期[:：].*(?:\d{1,2}[/.月]\d{1,2}))/i.test(line)
);

const extractName = (lines: SourceLine[]): { value: string; evidence: SourceLine[] } | null => {
  const labeledNames = lines.flatMap(line => {
    const row=readLabelledRow(line);
    const explicit=row?.key==='name'&&/^(?:市集|活動)(?:名稱|名)$/.test(row.label)&&row.value.length>=2&&row.value.length<=80?row.value:undefined;
    const value = explicit ?? line.text.trim().match(/^(?:市集|活動)名稱\s*[：:]\s*(.{2,80})$/)?.[1]?.trim();
    return value ? [{ value, evidence: [line] }] : [];
  });
  if (labeledNames.length === 1) return labeledNames[0];
  if (labeledNames.length > 1) return null;
  const inlineEventInfoIndex = lines.findIndex((line) => (
    /(?:活動|市集)日期\s*[：:｜|].*?(?:活動|市集)時間\s*[：:｜|].*?(?:活動|市集)地點\s*[：:｜|]/.test(normalizeForMatch(line.text))
  ));
  if (inlineEventInfoIndex > 0) {
    const nearbyTitle = [...lines.slice(Math.max(0, inlineEventInfoIndex - 8), inlineEventInfoIndex)]
      .reverse()
      .find((line) => {
        const value = cleanHeading(line.text);
        return value.length >= 3
          && value.length <= 50
          && !looksLikeLabel(value)
          && !/[,，。！!?]/.test(value)
          && /(市集|嘉年華|生活節|設計節|餐酒節|派對|音樂節)/i.test(value);
      });
    if (nearbyTitle) return { value: cleanHeading(nearbyTitle.text), evidence: [nearbyTitle] };
  }

  for (const line of lines) {
    const quoted = line.text.match(/[「《]([^」》]{2,80})[」》]/);
    if (quoted && /(錄取|報名|企劃|參與|籌備)/.test(line.text) && !/過去/.test(line.text)) {
      return { value: quoted[1].trim(), evidence: [line] };
    }
    if (quoted && line.text.trim().startsWith(quoted[0]) && (/(?:市集|活動|派對)/.test(quoted[1]) || /》是一場/.test(line.text))) {
      return { value: quoted[1].trim(), evidence: [line] };
    }
  }

  const cityDate = lines.find((line) => /^([^：:]{1,10}場)[：:].*\d{1,2}[/.]\d{1,2}/.test(line.text.trim()));
  const parent = lines.find((line) => /生活節/.test(line.text) && !looksLikeLabel(line.text));
  if (cityDate && parent) {
    const city = cityDate.text.trim().match(/^([^：:]{1,10}場)[：:]/)?.[1];
    if (city) return { value: `${cleanHeading(parent.text)}｜${city}`, evidence: [parent, cityDate] };
  }

  for (const line of lines) {
    const raw = cleanHeading(line.text);
    const notified = raw.match(/通知您錄取\s+(.+)$/);
    if (notified) {
      const parts = notified[1].split(/[｜|]/).map((part) => part.trim());
      const value = parts.length >= 3 && /\d{1,2}[/.]\d{1,2}/.test(parts[1])
        ? `${parts[0]}｜${parts.slice(2).join('｜')}`
        : notified[1].trim();
      return { value, evidence: [line] };
    }
    const registered = raw.match(/感謝您報名\s+(.+?)(?:，|,).*?(?:已錄取|錄取)/);
    if (registered) return { value: registered[1].trim(), evidence: [line] };
    const inline = raw.match(/(?:錄取|參與)(?!日期)(?:此次活動|本次活動)?\s*([^，。\n]{3,80}?(?:市集|嘉年華|生活節|活動|派對))(?:，|。|！|$)/);
    if (inline) return { value: inline[1].trim(), evidence: [line] };
  }

  const headingLine = lines.find((line, index) => isEventHeading(lines, index))
    ?? lines.find((line) => {
      const value = line.text.trim();
      return value.length >= 3
        && value.length <= 70
        && !looksLikeLabel(value)
        && !/[。]$/.test(value)
        && /(市集|嘉年華|生活節|設計節|餐酒節|派對|小市)/i.test(value)
        && !/(資訊|招募期間|同步招募|主辦您好|者請留意)/.test(value);
    })
    ?? lines.find((line, index) => {
      const value = line.text.trim();
      const following = lines.slice(index + 1, index + 4).map((item) => item.text).join('\n');
      return value.length >= 3
        && value.length <= 70
        && !looksLikeLabel(value)
        && !/[。]$/.test(value)
        && !/活動資訊|市集資訊/.test(value)
        && /(?:日期|場次|活動時間|市集時間).{0,8}\d{1,4}[/.月]\d{1,2}/.test(following);
    });
  if (!headingLine) return null;
  let value = cleanHeading(headingLine.text);
  const dateBetween = value.match(/^([^｜|]+)[｜|]\s*\d{1,2}[/.]\d{1,2}[^｜|]*[｜|](.+)$/);
  if (dateBetween) value = `${dateBetween[1].trim()}｜${dateBetween[2].trim()}`;
  if (/^活動[一二三四五六七八九十\d]+[｜|]/.test(value)) return { value, evidence: [headingLine] };
  if (/^(?:邊緣人市集)[｜|]/.test(value)) value = value.split(/[｜|]/)[0].trim();
  if (/^(?:台北|新北|桃園|台中|台南|高雄|嘉義|宜蘭)[｜|].*(?:市集|嘉年華)/.test(value)) {
    value = value.split(/[｜|]/).slice(1).join('｜').trim();
  }
  value = value
    .replace(/活動報名費用開立發票$/, '')
    .replace(/候補錄取通知$/, '')
    .replace(/\s*攤商招募$/, '')
    .replace(/[｜|]錄取日期與費用$/, '')
    .replace(/[｜|]活動場次為.+$/, '')
    .replace(/[｜|]\d{1,2}[/.]\d{1,2}.+場次錄取通知$/, '')
    .replace(/[｜|](?:入選攤友資訊|回報表單)$/, '')
    .replace(/，活動日期.+$/, '')
    .replace(/\s*[\\/]\s*$/, '')
    .trim();
  return value ? { value, evidence: [headingLine] } : null;
};

const extractLocation = (
  lines: SourceLine[],
  name: string | null,
): { value: string | null; status: 'exact' | 'choice_required'; evidence: SourceLine[]; options: string[] } | null => {
  const toLocationResult = (value: string, evidence: SourceLine) => {
    let cleaned = value.replace(/[。；;]$/, '').trim();
    if (/^(?:台北市|新北市|桃園市|台中市|台南市|高雄市|基隆市|新竹市|嘉義市).+（室內舉辦）$/.test(cleaned)) {
      cleaned = cleaned.replace(/（室內舉辦）$/, '');
    }
    if (/^錄取日期與費用$/.test(cleaned) || /駁二藝術特區.*大勇.*大義/.test(cleaned)) return null;
    const matchingValue = normalizeForMatch(cleaned);
    const isChoice = /(依品牌|依攤型|文創.*(?:美食|餐車)|四輪以上餐車.*使用|(?:北|南|大勇|大義).*(?:廣場|廊道).*(?:北|南|大勇|大義))/.test(matchingValue);
    const options = isChoice
      ? cleaned.split(/[；;、]|(?:及)/).map((item) => item.replace(/^(?:文創攤位|美食攤位|四輪以上餐車)(?:使用|在)?/, '').trim()).filter((item) => item.length >= 2)
      : [];
    return { value: isChoice ? null : cleaned, status: isChoice ? 'choice_required' as const : 'exact' as const, evidence: [evidence], options };
  };

  const venueRows=lines.map(line=>({line,value:normalizeForMatch(line.text)}));
  const revoked=venueRows.filter(r=>/^原(?:活動|市集)地點\s*[:|].*已作廢/.test(r.value));
  const replacement=venueRows.filter(r=>/^新(?:活動|市集)地點\s*[:|]\s*\S/.test(r.value));
  if(revoked.length&&replacement.length===1&&venueRows.some(r=>/地點更正/.test(r.value))&&
      !venueRows.some(r=>/新場地未定|新地點尚未確認/.test(r.value))){
    const corrected=replacement[0].line.text.trim().replace(/^新(?:活動|市集)地點\s*[：:｜|]\s*/,'');
    if(corrected) return toLocationResult(corrected,replacement[0].line);
  }

  for (const line of lines) {
    const inline = line.text.match(/(?:活動|市集)地點\s*[：:｜|]\s*(.+?)(?=\s+(?:(?:活動|市集)?(?:招募|募集|攤位|報名|費用)|錄取|注意)\s*[：:｜|]|\s*$)/);
    if (inline && (inline.index ?? 0) > 0) return toLocationResult(inline[1], line);
  }

  for (const line of lines) {
    const match = line.text.trim().match(/^(?:(?:\d+[.、]\s*)|[▪▩★]\s*)?(?:(?:活動|市集|舉辦)?地點|場地)\s*[：:｜|]\s*(.+)$/);
    if (!match) continue;
    return toLocationResult(match[1], line);
  }

  const heading = lines.find((line) => {
    const cleaned = cleanHeading(line.text);
    return Boolean(name && cleaned.startsWith(`${name}｜`) && cleaned.length > name.length + 1);
  });
  if (heading && name) {
    const suffix = cleanHeading(heading.text).slice(name.length + 1).trim();
    if (/^(?:錄取日期與費用|活動場次為|\d{1,2}[/.]\d{1,2}.+場次錄取通知)/.test(suffix)) return null;
    return {
      value: suffix,
      status: 'exact',
      evidence: [heading],
      options: [],
    };
  }
  const activityHeading = lines.find((line) => /^活動[一二三四五六七八九十\d]+[｜|]/.test(line.text.trim()));
  if (activityHeading) {
    const value = activityHeading.text.trim().split(/[｜|]/).slice(1).join('｜').trim();
    return { value, status: 'exact', evidence: [activityHeading], options: [] };
  }
  const cityDate = lines.find((line) => /^([^：:]{1,10})場[：:].*\d{1,2}[/.]\d{1,2}/.test(line.text.trim()));
  if (cityDate) {
    const city = cityDate.text.trim().match(/^([^：:]{1,10})場[：:]/)?.[1];
    if (city) return { value: city, status: 'exact', evidence: [cityDate], options: [] };
  }
  const cityVenue = lines.find((line) => /^(?:台北|新北|桃園|台中|台南|高雄|嘉義|宜蘭)[｜|].+/.test(line.text.trim()));
  if (cityVenue) {
    return { value: cityVenue.text.trim(), status: 'exact', evidence: [cityVenue], options: [] };
  }
  const bareVenue = lines.find((line) => {
    const value = line.text.trim();
    return value.length >= 3
      && value.length <= 80
      && !looksLikeLabel(value)
      && !/\d{1,2}:\d{2}|元|\[REGISTRATION_URL\]/.test(value)
      && !/(入選攤友資訊|錄取通知)/.test(value)
      && /(廣場|公園|倉庫|會展中心|文創園區|火車站|咖啡|衛武營|MAJI|K-ARENA|新光三越)/i.test(value);
  });
  if (bareVenue) return { value: bareVenue.text.trim(), status: 'exact', evidence: [bareVenue], options: [] };
  const proseVenue = lines.find((line) => /此次市集起始點由(.+?)起始/.test(line.text));
  if (proseVenue) {
    const venue = proseVenue.text.match(/此次市集起始點由(.+?)起始/)?.[1];
    if (venue) return { value: `${venue}（市集起始點）`, status: 'exact', evidence: [proseVenue], options: [] };
  }
  return null;
};

const extractDateAtoms = (text: string): DateAtom[] => {
  const normalized = normalizeForMatch(text);
  const atoms: DateAtom[] = [];
  const expression = /(?:(民國)?(\d{2,4})(?:年|[/.]))?(\d{1,2})(?:月|[/.])(\d{1,2})(?:日)?/g;
  for (const match of normalized.matchAll(expression)) {
    const rawYear = match[2] ? Number(match[2]) : null;
    const year = rawYear === null ? null : match[1] ? rawYear + 1911 : rawYear;
    atoms.push({
      year,
      month: Number(match[3]),
      day: Number(match[4]),
      start: match.index ?? 0,
      end: (match.index ?? 0) + match[0].length,
    });
  }
  return atoms.filter((atom) => atom.month >= 1 && atom.month <= 12 && atom.day >= 1 && atom.day <= 31);
};

const inferYear = (context: ParserContext, lines: SourceLine[], atoms: DateAtom[]): number => {
  const explicit = atoms.find((atom) => atom.year !== null)?.year;
  if (explicit) return explicit;
  const nearbyYear = lines.filter((line) => !isAdministrativeDateLine(normalizeForMatch(line.text))).map((line) => {
    const normalized = normalizeForMatch(line.text);
    return normalized.match(/(?:^|\D)(20\d{2})(?=年|[/.])/)?.[1]
      ?? normalized.match(/^(20\d{2})(?=\D)/)?.[1];
  }).find(Boolean);
  return nearbyYear ? Number(nearbyYear) : Number(context.referenceDate.slice(0, 4));
};

const dateValueFromLine = (
  context: ParserContext,
  allLines: SourceLine[],
  line: SourceLine,
): { value: ParsedDateValue; normalized: unknown; status: 'exact' | 'inferable' | 'unsupported'; evidenceIds: string[] } | null => {
  const fullNormalizedLine = normalizeForMatch(line.text);
  const normalizedLine = /(?:保留|更正為)/.test(fullNormalizedLine) && /(?:請假|取消)/.test(fullNormalizedLine)
    ? fullNormalizedLine.split(/[；;]/)[0]
    : fullNormalizedLine;
  const explicitYearMultipleRange = normalizedLine.match(/(20\d{2})[/.](\d{1,2})[/.](\d{1,2})\s*(?:-|~|至)\s*(\d{1,2})[/.](\d{1,2})\s*[、,，]\s*(\d{1,2})[/.](\d{1,2})\s*(?:-|~|至)\s*(\d{1,2})[/.](\d{1,2})/);
  if (explicitYearMultipleRange) {
    const year = Number(explicitYearMultipleRange[1]);
    const ranges = [
      [Number(explicitYearMultipleRange[2]), Number(explicitYearMultipleRange[3]), Number(explicitYearMultipleRange[4]), Number(explicitYearMultipleRange[5])],
      [Number(explicitYearMultipleRange[6]), Number(explicitYearMultipleRange[7]), Number(explicitYearMultipleRange[8]), Number(explicitYearMultipleRange[9])],
    ];
    const dates = ranges.flatMap(([startMonth, startDay, endMonth, endDay]) => {
      const start = dateKey(year, startMonth, startDay);
      const end = dateKey(year, endMonth, endDay);
      return start && end ? enumerateDates(start, end) : [];
    });
    if (dates.length > 0) {
      const evidenceIds = [addEvidence(context, line)];
      return {
        value: { kind: 'selected_dates', dates },
        normalized: dates,
        status: 'exact',
        evidenceIds,
      };
    }
  }
  const atoms = extractDateAtoms(normalizedLine);
  if (atoms.length === 0) return null;
  const year = inferYear(context, allLines, atoms);
  const partialSelectedDate = /(錄取日期|入選日期|報名日期)/.test(normalizedLine)
    && atoms.some((atom) => atom.year !== null)
    && atoms.some((atom) => atom.year === null);
  const selectedWithinExplicitOverview = /實際已選場次/.test(normalizedLine)
    && allLines.some((sourceLine) => /活動日期概覽.*20\d{2}[/.]/.test(normalizeForMatch(sourceLine.text)));
  const usesInference = (!atoms.some((atom) => atom.year !== null) && !selectedWithinExplicitOverview) || partialSelectedDate;
  const evidenceIds = [addEvidence(context, line)];
  if (usesInference) evidenceIds.unshift(addReferenceEvidence(context));

  if (/每週|每周|平日|假日/.test(normalizedLine)) {
    return {
      value: { kind: 'recurrence', rawRule: line.text.trim() },
      normalized: null,
      status: 'unsupported',
      evidenceIds,
    };
  }

  const dottedRange = normalizedLine.match(/(\d{4})[/.](\d{1,2})[/.](\d{1,2}).*?(?:-|~|至)\s*(?:(\d{4})[/.])?(\d{1,2})[/.](\d{1,2})/);
  if (dottedRange) {
    const start = dateKey(Number(dottedRange[1]), Number(dottedRange[2]), Number(dottedRange[3]));
    const end = dateKey(Number(dottedRange[4] ?? dottedRange[1]), Number(dottedRange[5]), Number(dottedRange[6]));
    if (start && end) {
      const dates = enumerateDates(start, end);
      const excludedDates = [...normalizedLine.matchAll(/(?:除夕\s*)?(\d{1,2})[/.](\d{1,2})(?=.{0,5}(?:休停|不舉行|除外))/g)]
        .map((match) => dateKey(Number(dottedRange[1]), Number(match[1]), Number(match[2])))
        .filter((date): date is string => Boolean(date));
      const keptDates = dates.filter((date) => !excludedDates.includes(date));
      if (dates.length > 14 && excludedDates.length === 0) {
        return {
          value: { kind: 'continuous_range', start, end, dayCount: dates.length },
          normalized: { start, end },
          status: 'exact',
          evidenceIds,
        };
      }
      if (/市集日期/.test(normalizedLine) && start.slice(0, 7) !== end.slice(0, 7) && excludedDates.length === 0) {
        return {
          value: { kind: 'continuous_range', start, end, dayCount: dates.length },
          normalized: { start, end },
          status: 'exact',
          evidenceIds,
        };
      }
      return {
        value: { kind: 'selected_dates', dates: keptDates },
        normalized: keptDates,
        status: 'exact',
        evidenceIds,
      };
    }
  }

  const resolved = atoms.map((atom, index) => {
    const previousYear = atoms.slice(0, index).reverse().find((item) => item.year !== null)?.year;
    return { ...atom, year: atom.year ?? previousYear ?? year };
  });
  const ranges: Array<{ start: string; end: string }> = [];
  const selected = new Set<string>();
  for (let index = 0; index < resolved.length; index += 1) {
    const atom = resolved[index];
    const start = dateKey(atom.year, atom.month, atom.day);
    if (!start) continue;
    const next = resolved[index + 1];
    const between = next ? normalizedLine.slice(atom.end, next.start) : '';
    const isRangeToNext = Boolean(next && /^[^\d]{0,6}(?:-|~|至)[^\d]{0,6}$/.test(between));
    if (isRangeToNext && next) {
      const end = dateKey(next.year, next.month, next.day);
      if (end) ranges.push({ start, end });
      index += 1;
      continue;
    }
    const tail = normalizedLine.slice(atom.end);
    const dayOnlyEnd = tail.match(/^\s*(?:-|~|至)\s*(\d{1,2})(?![:/.\d])/);
    if (dayOnlyEnd) {
      const end = dateKey(atom.year, atom.month, Number(dayOnlyEnd[1]));
      if (end) ranges.push({ start, end });
    } else {
      selected.add(start);
    }
  }

  if (ranges.length > 0 && selected.size === 0) {
    if (ranges.length === 1) {
      const dates = enumerateDates(ranges[0].start, ranges[0].end);
      if (dates.length > 14) {
        return {
          value: { kind: 'continuous_range', ...ranges[0], dayCount: dates.length },
          normalized: ranges[0],
          status: usesInference ? 'inferable' : 'exact',
          evidenceIds,
        };
      }
      dates.forEach((date) => selected.add(date));
    } else if (ranges.some((range) => enumerateDates(range.start, range.end).length > 14)) {
      return {
        value: { kind: 'multiple_ranges', ranges },
        normalized: ranges,
        status: usesInference ? 'inferable' : 'exact',
        evidenceIds,
      };
    } else {
      ranges.flatMap((range) => enumerateDates(range.start, range.end)).forEach((date) => selected.add(date));
    }
  } else {
    ranges.flatMap((range) => enumerateDates(range.start, range.end)).forEach((date) => selected.add(date));
  }

  const excluded = [...normalizedLine.matchAll(/(\d{1,2})[/.](\d{1,2}).{0,8}(?:休停|不舉行|除外)/g)]
    .map((match) => dateKey(year, Number(match[1]), Number(match[2])))
    .filter((date): date is string => Boolean(date));
  excluded.forEach((date) => selected.delete(date));
  const dates = [...selected].sort();
  if (dates.length === 0) return null;
  return {
    value: { kind: 'selected_dates', dates },
    normalized: dates,
    status: usesInference ? 'inferable' : 'exact',
    evidenceIds,
  };
};

const findDateCandidate = (
  context: ParserContext,
  lines: SourceLine[],
): {
  value: ParsedDateValue;
  normalized: unknown;
  status: 'exact' | 'inferable' | 'choice_required' | 'unsupported' | 'conflict';
  evidenceIds: string[];
  optionDates?: string[];
} | null => {
  const normalizedLines = lines.filter(line=>!isAdministrativeFieldRow(line)).map((line) => ({ line, normalized: normalizeForMatch(line.text) }));
  const externalSelection = normalizedLines.find(({ normalized }) => /(實際入選|實際入圍).*(?:請見|查詢|表單|公告)/.test(normalized));
  if (externalSelection) {
    const evidenceIds = [addEvidence(context, externalSelection.line)];
    addWarning(context, 'external_value_unavailable', 'blocking', evidenceIds, 'dates');
    return {
      value: { kind: 'recurrence', rawRule: externalSelection.line.text.trim() },
      normalized: null,
      status: 'unsupported',
      evidenceIds,
    };
  }
  const corrected = normalizedLines.find(({ normalized }) => /(?:保留|更正為|調整成).{0,12}\d{1,4}[/.月]\d{1,2}/.test(normalized));
  const regularExplicitEvent = normalizedLines.filter(({ normalized }) => (
    !isAdministrativeDateLine(normalized)
    && /(?:活動日期|市集日期|擺攤日期|已選參加日期|錄取場次|日期區間|檔期|^(?:[▪▩★]\s*|\d+[.、]\s*)?日期\s*[:｜|]|^(?:活動|市集)時間\s*[:｜|]\s*\d{2,4}[/.]|^[^：:]{1,10}場[：:].*\d{1,2}[/.]\d{1,2})/.test(normalized)
  ));
  const explicitEvent = regularExplicitEvent.length > 0
    ? regularExplicitEvent
    : normalizedLines.filter(({ normalized }) => (
      !isAdministrativeDateLine(normalized)
      && /^(?:活動|市集)時間\s*[:｜|]/.test(normalized)
      && extractDateAtoms(normalized).length >= 2
    ));
  const choice = normalizedLines.find(({ normalized }) => (
    /(?:可參加場次|都還有位子)/.test(normalized) && extractDateAtoms(normalized).length > 0
  ));
  const selected = normalizedLines.filter(({ normalized }) => (
    !isAdministrativeDateLine(normalized)
    && /(?:錄取日期|入選日期|入選場次|本次錄取參加日|已確認出攤日期|參與日期|欲報名日期|(?:實際)?已選場次|保留|通知您錄取).*(?:\d{1,4}[/.月]\d{1,2})/.test(normalized)
  ));
  const preferred = normalizedLines.filter(({ normalized }) => (
    !isAdministrativeDateLine(normalized)
    && /(?:^[✓]\s*\d{1,4}[/.月]\d{1,2}|^\d{1,4}[/.月]\d{1,2})/.test(normalized)
  ));
  const registrationDate = normalizedLines.filter(({ normalized }) => (
    /報名日期.*\d{1,2}[/.月]\d{1,2}/.test(normalized)
    && /(感謝|錄取|入選)/.test(lines.map((line) => line.text).join('\n'))
  ));
  const sources = corrected
    ? [corrected]
    : selected.length > 0
      ? selected
      : explicitEvent.length > 0
        ? explicitEvent
        : registrationDate.length > 0
          ? registrationDate
          : preferred;
  if (choice) {
    const parsedChoice = dateValueFromLine(context, lines, choice.line);
    if (parsedChoice?.value.kind === 'selected_dates') {
      const dates = /可參加場次/.test(choice.normalized) ? [] : parsedChoice.value.dates;
      return {
        value: { kind: 'selected_dates', dates },
        normalized: dates,
        status: 'choice_required',
        evidenceIds: parsedChoice.evidenceIds,
        optionDates: parsedChoice.value.dates,
      };
    }
  }
  if (sources.length === 0) return null;

  if (corrected && /(?:調整成|更正為)/.test(corrected.normalized)) {
    const conflicting = normalizedLines.find(({ line, normalized }) => (
      line.index !== corrected.line.index
      && /^(?:時間|日期)\s*[：:｜|]/.test(normalized)
      && extractDateAtoms(normalized).some((atom) => atom.year !== null)
    ));
    if (conflicting) {
      const left = dateValueFromLine(context, lines, corrected.line);
      const right = dateValueFromLine(context, lines, conflicting.line);
      if (left?.value.kind === 'selected_dates' && right?.value.kind === 'selected_dates') {
        const dates = [...new Set([...left.value.dates, ...right.value.dates])];
        return {
          value: { kind: 'selected_dates', dates },
          normalized: dates,
          status: 'conflict',
          evidenceIds: [...new Set([...left.evidenceIds, ...right.evidenceIds])],
        };
      }
    }
  }

  const parsed = sources
    .map(({ line }) => dateValueFromLine(context, lines, line))
    .filter((value): value is NonNullable<ReturnType<typeof dateValueFromLine>> => value !== null);
  if (parsed.length === 0) return null;
  if (parsed.length === 1 || parsed.some((value) => value.value.kind !== 'selected_dates')) return parsed[0];
  const dates = [...new Set(parsed.flatMap((value) => (
    value.value.kind === 'selected_dates' ? value.value.dates : []
  )))].sort();
  return {
    value: { kind: 'selected_dates', dates },
    normalized: dates,
    status: parsed.every((value) => value.status === 'exact') ? 'exact' : 'inferable',
    evidenceIds: [...new Set(parsed.flatMap((value) => value.evidenceIds))],
  };
};

const parseTimes = (context: ParserContext, lines: SourceLine[], event: ParsedMarketEvent): void => {
  const entries = lines.filter(line=>!isAdministrativeFieldRow(line)).map(line => {
    const row=readLabelledRow(line);
    // Preserve legacy time grammar and all per-date checks. Canonicalize
    // a known operating label only, not the rest of the source document.
    return {line,normalized:normalizeForMatch(row?.key==='hours'?'活動時間:'+row.value:line.text)};
  });
  const labeledOperatingLines = entries.filter(({ normalized }) => isOperatingTimeLabel(normalized));
  const inlineOperatingLines = entries.filter(({ normalized }) => (
    labeledOperatingLines.length === 0
    && /\d{1,4}[/.月]\d{1,2}/.test(normalized)
    && scanClockRanges(normalized).length > 0
    && !/(報到|進場|撤場|截止|匯款|付款)/.test(normalized)
  ));
  const operatingLines = labeledOperatingLines.length > 0 ? labeledOperatingLines : inlineOperatingLines;
  if (labeledOperatingLines.length > 0) {
    const hasDatedContinuation = entries.some(({normalized}) => isDateScopedOperatingRow(normalized));
    const values=labeledOperatingLines.map(({normalized})=>readUniformOperatingRange(normalized));
    const first=values[0];
    if(first&&!hasDatedContinuation&&values.every(v=>v?.start===first.start&&v.end===first.end)){
      addFixedHours(context,event,first.start,first.end,labeledOperatingLines.map(r=>r.line));
    }else if(operatingLines.some(({normalized})=>scanClockRanges(normalized).length)){
      addWarning(context,'conditional_schedule_unsupported','warning',operatingLines.map(({line})=>addEvidence(context,line)),'operatingStartTime');
    }
  }else if (operatingLines.length === 1) {
    const { line, normalized } = operatingLines[0];
    const ranges=scanClockRanges(normalized);
    if(ranges.length===1&&ranges[0].valid&&!/平日|假日|最後一日/.test(normalized)){
      addFixedHours(context,event,ranges[0].start,ranges[0].end,[line]);
    }else if(ranges.length){
      addWarning(context,'conditional_schedule_unsupported','warning',[addEvidence(context,line)],'operatingStartTime');
    }
  }

  for (const { line, normalized } of entries) {
    // Match the clock immediately following its own label, never the first
    // unrelated clock elsewhere on the line.
    const label = normalized.match(/(?:報到時間|進場時間|提前進場)\s*[:｜|]\s*/);
    if (!label || label.index === undefined) continue;
    const field = label[0].includes('報到時間') ? 'checkInTime' : 'earlyEntryTime';
    const remainder = normalized.slice(label.index + label[0].length);
    const firstClock = remainder.match(/^(\d{1,2}):(\d{2})(?![\d:])/);
    if (!firstClock) continue;
    const time = normalizeClockParts(firstClock[1], firstClock[2]);
    const ranges = scanClockRanges(remainder);
    const evidenceIds = [addEvidence(context, line)];
    const isRange = /^\s*(?:-|~|至)/.test(remainder.slice(firstClock[0].length));
    if (isRange) {
      if (ranges.length === 1 && ranges[0].valid && ranges[0].start === time) {
        addCandidate<ParsedTimeValue>(event, field, 'unsupported', {
          kind: 'window', start: ranges[0].start, end: ranges[0].end,
        }, evidenceIds, field === 'checkInTime' ? 'check_in_window_unsupported' : 'entry_window_unsupported');
      }
      addWarning(context, 'conditional_schedule_unsupported', 'warning', evidenceIds, field);
    } else if (structuredClock(time) && !/車輛|餐車|食品|餐飲|分流|各區|依編號|平日|假日|前一日|前一天/.test(normalized)
      && !/\d{1,2}:\d{2}/.test(remainder.slice(firstClock[0].length))) {
      addCandidate<ParsedTimeValue>(event, field, 'exact', { kind: 'single', start: time }, evidenceIds,
        field === 'checkInTime' ? 'explicit_check_in_time' : 'explicit_entry_time');
    } else {
      addWarning(context, 'conditional_schedule_unsupported', 'warning', evidenceIds, field);
    }
  }
};

const selectedDates = (event: ParsedMarketEvent): string[] | undefined => {
  const candidate = event.candidates.find((item) => item.field === 'dates');
  if (!candidate?.value || typeof candidate.value !== 'object' || !('kind' in candidate.value)) return undefined;
  if (candidate.value.kind !== 'selected_dates' || !('dates' in candidate.value) || !Array.isArray(candidate.value.dates)) return undefined;
  return candidate.value.dates.filter((value): value is string => typeof value === 'string');
};

const parseMoneyAndEquipment = (
  context: ParserContext,
  lines: SourceLine[],
  event: ParsedMarketEvent,
): void => {
  const entries = lines.map((line) => ({ line, normalized: normalizeForMatch(line.text) }));
  const selectedBoothKind = normalizeForMatch(context.inputText).match(/(?:錄取日期|入選日期).{0,40}(大攤|小攤)/)?.[1] ?? null;
  const priceParts: Array<{ line: SourceLine; text: string; label: string; amount: number }> = [];
  for (const { line, normalized } of entries) {
    if (/(?:應繳|應付|已收|收到|匯款|租物費|器材|設備|桌子|椅子|陽傘|遮陽傘|電力|用電|便當|費用總額)/.test(normalized)) continue;
    const before = priceParts.length;
    for (const rawPart of splitClauses(normalized)) {
      const amount = parseAmount(rawPart);
      if (amount === null || !/(?:攤|格|餐車|三輪車|文創|全棚|半棚|棚位)/.test(rawPart)) continue;
      const label = rawPart.replace(/[：:]?\s*[\d,]+\s*元.*$/, '').replace(/^(?:攤位費|市集費用|費用)\s*[:：]?/, '').trim();
      if (label) priceParts.push({ line, text: rawPart.trim(), label, amount });
    }
    if (priceParts.length === before) {
      const amounts = [...normalized.matchAll(/([\d,]+)\s*元/g)];
      if (amounts.length === 1 && /(?:攤|格|餐車|三輪車|文創|全棚|半棚|棚位)/.test(normalized)) {
        const amount = Number(amounts[0][1].replace(/,/g, ''));
        const label = normalized.slice(0, amounts[0].index).replace(/^(?:攤位費|市集費用|費用)\s*[:：]?/, '').trim();
        if (label) priceParts.push({ line, text: normalized, label, amount });
      }
    }
  }

  if (priceParts.length >= 2) {
    const evidenceIds = [...new Set(priceParts.map((part) => addEvidence(context, part.line)))];
    const dateDependent = new Set(priceParts.map((part) => part.line.index)).size >= 2
      && priceParts.every((part) => /\d{1,4}[/.]\d{1,2}/.test(normalizeForMatch(part.line.text)));
    if (dateDependent) {
      const candidate = addCandidate(event, 'boothCost', 'unsupported', null, evidenceIds, 'date_dependent_fee_unsupported');
      candidate.applyPolicy = 'never';
      addWarning(context, 'fee_date_mapping_unknown', 'warning', evidenceIds, 'boothCost');
    } else {
    const options: CandidateOption<ParsedMoneyValue>[] = priceParts.map((part, index) => {
      const currency = currencyFor(context.inputText, part.text);
      return {
        id: `${event.id}-boothCost-option-${index + 1}`,
        value: {
          amount: part.amount,
          ...currency,
          role: 'published_booth_price',
          unit: moneyUnit(part.text),
        },
        evidenceIds: [addEvidence(context, part.line)],
        linkedCandidateIds: [],
      };
    });
    const candidate = addCandidate<ParsedMoneyValue>(
      event, 'boothCost', 'choice_required', null, evidenceIds, 'published_booth_options', options,
    );
    options.forEach((option) => option.linkedCandidateIds.push(candidate.id));

    let locationCandidate = event.candidates.find((item) => item.field === 'location' && item.status === 'choice_required');
    if (!locationCandidate) {
      const locationLine = entries.find(({ normalized }) => /^(?:[▪▩★]\s*)?地點\s*[:｜|]/.test(normalized));
      const areaKeys = priceParts.map((part) => part.label.match(/^(.{2,4}區)/)?.[1] ?? null);
      if (locationLine && areaKeys.every((key): key is string => Boolean(key))) {
        const locationText = locationLine.normalized.replace(/^(?:[▪▩★]\s*)?地點\s*[:｜|]\s*/, '');
        const locationValues = areaKeys.map((key) => locationText.split(/[／/]/).find((part) => part.includes(key))?.trim() ?? null);
        if (locationValues.every((value): value is string => Boolean(value))) {
          const locationEvidenceIds = [addEvidence(context, locationLine.line)];
          const locationOptions: CandidateOption<string>[] = locationValues.map((value, index) => ({
            id: `${event.id}-location-option-${index + 1}`,
            value,
            evidenceIds: locationEvidenceIds,
            linkedCandidateIds: [],
          }));
          locationCandidate = addCandidate(event, 'location', 'choice_required', null, locationEvidenceIds,
            'location_depends_on_stall_type', locationOptions);
          locationOptions.forEach((option) => option.linkedCandidateIds.push(locationCandidate!.id));
          addWarning(context, 'choice_required', 'blocking', locationEvidenceIds, 'location');
        }
      }
    }
    if (locationCandidate?.options?.length === options.length) {
      locationCandidate.options.forEach((locationOption, index) => {
        locationOption.linkedCandidateIds.push(candidate.id);
        options[index].linkedCandidateIds.push(locationCandidate.id);
      });
    }
    addWarning(context, 'choice_required', 'blocking', evidenceIds, 'boothCost');
    }
  }

  const selectedLine = entries.find(({ normalized }) => (
    /(?:本次活動\d*天的?攤位租金|活動\d*天攤位租金|(?:[一二兩三四五六七八九十\d]+日|\d+天)(?:大攤|小攤|攤位費)|攤位費(?:用)?(?:總額)?\s*[｜|:：]|攤位租金\s*[｜|:：]|共計\d+日[:：].*器材.*保證金|(?:錄取|入選)(?:的)?攤位(?:為|是)[^\d]{0,30}[\d,]+\s*元)/.test(normalized)
    && /[\d,]+\s*元/.test(normalized)
    && !/(?:一般攤|行動餐車|普通攤).*[\d,]+\s*元.*(?:一般攤|行動餐車|三輪車)/.test(normalized)
    && (
      [...normalized.matchAll(/[\d,]+\s*元/g)].length === 1
      || /共計\d+日[:：].*器材.*保證金/.test(normalized)
      || /[一二兩三四五六七八九十\d]+日(?:大攤|小攤|攤位費)[\d,]+\s*元.*[+]/.test(normalized)
    )
  ));
  if (selectedLine) {
    const normalized = selectedLine.normalized;
    const boothComponent = normalized.match(/(?:本次活動\d*天的?攤位租金|活動\d*天攤位租金|[一二兩三四五六七八九十\d]+日(?:大攤|小攤|攤位費)|\d+天(?:大攤|小攤|攤位費)|攤位費(?:用)?(?:總額)?|攤位租金|共計\d+日[:：])\D{0,12}([\d,]+)\s*元/)
      ?? normalized.match(/(?:錄取|入選)(?:的)?攤位(?:為|是)[^\d]{0,30}([\d,]+)\s*元/);
    const amount = boothComponent ? Number(boothComponent[1].replace(/,/g, '')) : parseAmount(normalized);
    if (amount !== null) {
      const evidenceIds = [addEvidence(context, selectedLine.line)];
      const currency = currencyFor(context.inputText, normalized);
      const ambiguousDateMapping = /錄取(?:[（(]?租借[）)]?)?天數/.test(context.inputText) && priceParts.length > 0;
      const status = currency.currency === 'TWD' && !ambiguousDateMapping ? 'exact' : 'unsupported';
      const candidate = addCandidate<ParsedMoneyValue>(event, 'boothCost', status, {
        amount,
        ...currency,
        role: 'selected_booth_total',
        unit: moneyUnit(normalized) === 'unknown' ? 'per_event' : moneyUnit(normalized),
        ...(selectedDates(event)?.length ? { coversDates: selectedDates(event) } : {}),
      }, evidenceIds, status === 'exact' ? 'explicit_selected_booth_total' : 'selected_booth_total_not_safe_to_apply');
      if (status === 'unsupported') {
        candidate.applyPolicy = 'never';
        addWarning(context, currency.currency === null ? 'currency_unknown' : 'fee_date_mapping_unknown', 'warning', evidenceIds, 'boothCost');
      }
    }
  }

  // Only a standalone, explicit TWD total (or explicitly free vendor
  // stall) can supply a missing candidate. Published menus remain choices.
  const explicitFeeRows=entries.filter(({normalized})=>readExplicitTwdBoothFee(normalized)!==null);
  const feeRows=entries.filter(({normalized})=>/攤位費|攤位租金|攤費/.test(normalized));
  if(explicitFeeRows.length===1&&feeRows.length===1&&
    !event.candidates.some(c=>c.field==='boothCost'&&(c.applyPolicy==='eligible'||c.applyPolicy==='requires_option'))){
    const row=explicitFeeRows[0],amount=readExplicitTwdBoothFee(row.normalized);
    if(amount!==null) addCandidate<ParsedMoneyValue>(event,'boothCost','exact',{
      amount,currency:'TWD',currencyStatus:'exact',role:'selected_booth_total',unit:'per_event',
      ...(selectedDates(event)?.length?{coversDates:selectedDates(event)}:{})
    },[addEvidence(context,row.line)],'explicit_twd_booth_total');
  }

  const externalCost = entries.find(({ normalized }) => /攤位費(?:用)?.*(?:請見|表單|連結|公告|另行通知)/.test(normalized));
  if (externalCost && !event.candidates.some((candidate) => candidate.field === 'boothCost')) {
    const evidenceIds = [addEvidence(context, externalCost.line)];
    const candidate = addCandidate(event, 'boothCost', 'unsupported', null, evidenceIds, 'external_booth_cost_unavailable');
    candidate.applyPolicy = 'never';
    addWarning(context, 'external_value_unavailable', 'warning', evidenceIds, 'boothCost');
  }
  if (priceParts.length === 1 && !event.candidates.some((candidate) => candidate.field === 'boothCost')) {
    const price = priceParts[0];
    const evidenceIds = [addEvidence(context, price.line)];
    const candidate = addCandidate<ParsedMoneyValue>(event, 'boothCost', 'unsupported', {
      amount: price.amount,
      ...currencyFor(context.inputText, price.text),
      role: 'published_booth_price',
      unit: moneyUnit(price.text),
    }, evidenceIds, 'published_booth_price_not_selected');
    candidate.applyPolicy = 'never';
  }

  const depositLines = entries.filter(({ normalized }) => /(?:保證金|押金)\s*[：:｜|]?\s*[\d,]+\s*元/.test(normalized));
  const seenDeposits = new Set<number>();
  for (const entry of depositLines) {
    const match = entry.normalized.match(/(?:保證金|押金)\s*[：:｜|]?\s*([\d,]+)\s*元/);
    if (!match) continue;
    const amount = Number(match[1].replace(/,/g, ''));
    if (seenDeposits.has(amount)) continue;
    seenDeposits.add(amount);
    const evidenceIds = [addEvidence(context, entry.line)];
    const currency = currencyFor(context.inputText, match[0]);
    const candidate = addCandidate<ParsedMoneyValue>(event, 'deposit', currency.currency ? 'exact' : 'unsupported', {
      amount, ...currency, role: 'deposit', unit: 'per_event',
    }, evidenceIds, currency.currency ? 'explicit_deposit' : 'deposit_currency_unknown');
    if (!currency.currency) {
      candidate.applyPolicy = 'never';
      addWarning(context, 'currency_unknown', 'warning', evidenceIds, 'deposit');
    }
  }

  const paymentPatterns: Array<[RegExp, ParsedMoneyValue['role']]> = [
    [/(?:應繳金額|應付總額|本次應付)\D{0,8}([\d,]+)\s*元/, 'payment_due'],
    [/(?:已收到|匯款金額)\D{0,8}([\d,]+)\s*元/, 'payment_received'],
  ];
  for (const { line, normalized } of entries) {
    for (const [pattern, role] of paymentPatterns) {
      const match = normalized.match(pattern);
      if (!match) continue;
      const evidenceIds = [addEvidence(context, line)];
      const candidate = addCandidate<ParsedMoneyValue>(event, 'notes', 'ignore', {
        amount: Number(match[1].replace(/,/g, '')),
        ...currencyFor(context.inputText, match[0]),
        role,
        unit: 'unknown',
      }, evidenceIds, 'payment_amount_not_booth_cost');
      candidate.applyPolicy = 'never';
    }
  }

  for (const { line, normalized } of entries) {
    const component = normalized.match(/(?:[\d,]+\s*元\s*器材|桌椅(?:租借)?[^+；;，,。]{0,16}[\d,]+\s*元|加租[^+；;，,。]{0,16}[\d,]+\s*元)/);
    if (!component) continue;
    const amount = parseAmount(component[0]);
    if (amount === null) continue;
    const evidenceIds = [addEvidence(context, line)];
    const candidate = addCandidate<ParsedMoneyValue>(event, 'notes', 'unsupported', {
      amount,
      ...currencyFor(context.inputText, component[0]),
      role: 'equipment_total',
      unit: /四日|兩日|\d+日/.test(component[0]) ? 'per_event' : moneyUnit(component[0]),
      ...(selectedDates(event)?.length ? { coversDates: selectedDates(event) } : {}),
    }, evidenceIds, 'selected_equipment_total_preserved');
    candidate.applyPolicy = 'never';
  }

  const includedTypes = new Set<ParsedEquipmentValue['type']>();
  for (const { line, normalized } of entries) {
    const lineBoothKind = normalized.match(/^(?:♡)?(大攤|小攤)/)?.[1] ?? null;
    if (selectedBoothKind && lineBoothKind && selectedBoothKind !== lineBoothKind) continue;
    const isIncluded = /(?:主辦)?(?:免費)?提供|包含|附設|攤位供/.test(normalized)
      && !/(?:不提供|不供|自備|可租|租借|加訂|代租)/.test(normalized);
    if (!isIncluded) continue;
    const provisionStart = normalized.search(/(?:免費)?提供|包含|附設|攤位供/);
    const clauses = splitClauses(provisionStart >= 0 ? normalized.slice(provisionStart) : normalized);
    for (const clause of clauses) {
      const explicitTail = clause.split(/(?:免費)?提供|包含|附設|攤位供/).at(-1) ?? clause;
      if (/(?:可租|租借|加訂|加租|代租|[\d,]+\s*元)/.test(explicitTail)) continue;
      const types: ParsedEquipmentValue['type'][] = [
        ...(/(?:長桌|桌子|桌)/i.test(explicitTail) ? ['table' as const] : []),
        ...(/(?:折疊椅|塑膠椅|PE ?椅|椅子|椅)/i.test(explicitTail) ? ['chair' as const] : []),
        ...(/(?:遮陽傘|陽傘|傘|umbrella|parasol)/i.test(explicitTail) ? ['umbrella' as const] : []),
        ...(/(?:帳篷|歐帳|棚|tent)/i.test(explicitTail) ? ['tent' as const] : []),
        ...(/(?:電力|供電|用電|插座|發電機|power)/i.test(explicitTail) ? ['power' as const] : []),
      ];
      for (const type of types) {
        if (includedTypes.has(type)) continue;
        includedTypes.add(type);
        const evidenceIds = [addEvidence(context, line, line.text.includes(clause) ? clause : line.text)];
        const value: ParsedEquipmentValue = {
          type,
          provision: 'included_free',
          ...(equipmentQuantity(explicitTail, type) ? { quantity: equipmentQuantity(explicitTail, type) } : {}),
          detail: explicitTail,
        };
        const field = type === 'table' ? 'tableFree' : type === 'chair' ? 'chairFree' : type === 'umbrella' ? 'umbrellaFree' : 'notes';
        const candidate = addCandidate(event, field, type === 'tent' || type === 'power' ? 'unsupported' : 'exact', value, evidenceIds, 'included_equipment');
        if (field === 'notes') candidate.applyPolicy = 'never';
      }
    }
  }

  const rentalParts: Array<{ line: SourceLine; text: string; value: ParsedEquipmentValue }> = [];
  for (const { line, normalized } of entries) {
    if (!/(?:租借|加訂|代租|桌|椅|傘).*[\d,]+\s*元/.test(normalized)) continue;
    for (const rawPart of splitClauses(normalized)) {
      const type = equipmentType(rawPart);
      const amount = parseAmount(rawPart);
      if (!type || amount === null || /(?:攤位費|保證金|應繳|應付)/.test(rawPart)) continue;
      rentalParts.push({
        line,
        text: rawPart.trim(),
        value: {
          type,
          provision: 'rentable',
          ...(equipmentQuantity(rawPart, type) ? { quantity: equipmentQuantity(rawPart, type) } : {}),
          money: {
            amount,
            ...currencyFor(context.inputText, rawPart),
            role: type === 'power' ? 'power_fee' : 'equipment_unit_price',
            unit: moneyUnit(rawPart),
          },
          detail: rawPart.trim(),
        },
      });
    }
  }
  if (rentalParts.length > 0) {
    const evidenceIds = [...new Set(rentalParts.map((part) => addEvidence(context, part.line)))];
    if (rentalParts.length >= 2) {
      const options: CandidateOption<ParsedEquipmentValue>[] = rentalParts.map((part, index) => ({
        id: `${event.id}-notes-equipment-option-${index + 1}`,
        value: part.value,
        evidenceIds: [addEvidence(context, part.line)],
        linkedCandidateIds: [],
      }));
      const candidate = addCandidate<ParsedEquipmentValue>(event, 'notes', 'choice_required', null, evidenceIds, 'rentable_equipment_options', options);
      options.forEach((option) => option.linkedCandidateIds.push(candidate.id));
    } else {
      const candidate = addCandidate(event, 'notes', 'unsupported', rentalParts[0].value, evidenceIds, 'rentable_equipment_not_selected');
      candidate.applyPolicy = 'never';
    }
    addWarning(context, 'choice_required', 'warning', evidenceIds, 'notes');
  }

  for (const { line, normalized } of entries) {
    const provision = /(?:不提供|不供)/.test(normalized)
      ? 'not_provided'
      : /(?:請自備|需自備|自備)/.test(normalized)
        ? 'self_provided'
        : /(?:禁用|禁止使用|不得使用)/.test(normalized)
          ? 'forbidden'
          : null;
    if (!provision) continue;
    const type = equipmentType(normalized) ?? 'other';
    const evidenceIds = [addEvidence(context, line)];
    const candidate = addCandidate<ParsedEquipmentValue>(event, 'notes', 'unsupported', {
      type, provision, detail: line.text.trim(),
    }, evidenceIds, `equipment_${provision}`);
    candidate.applyPolicy = 'never';
    addWarning(context, 'unsupported_field', provision === 'forbidden' ? 'warning' : 'info', evidenceIds, 'notes');
  }
};

const parseEvent = (context: ParserContext, lines: SourceLine[], eventIndex: number): EventDraft => {
  const event: ParsedMarketEvent = {
    id: `event-${eventIndex + 1}`,
    label: `活動 ${eventIndex + 1}`,
    candidateIds: [],
    candidates: [],
  };
  const name = extractName(lines);
  if (name) {
    const evidenceIds = name.evidence.map((line) => addEvidence(context, line, line.text.includes(name.value) ? name.value : line.text.trim()));
    addCandidate(event, 'name', 'exact', name.value, evidenceIds, 'explicit_market_name');
    event.label = name.value;
  }

  const date = findDateCandidate(context, lines);
  if (date) {
    const dateOptions = date.status === 'choice_required' && date.value.kind === 'selected_dates'
      ? (date.optionDates ?? date.value.dates).map((value, optionIndex) => ({
        id: `${event.id}-dates-option-${optionIndex + 1}`,
        value: { kind: 'selected_dates' as const, dates: [value] },
        evidenceIds: date.evidenceIds,
        linkedCandidateIds: [] as string[],
      }))
      : undefined;
    const candidate = addCandidate<ParsedDateValue>(
      event,
      'dates',
      date.status,
      date.value,
      date.evidenceIds,
      date.status === 'unsupported' ? 'unsupported_date_pattern' : date.status === 'inferable' ? 'year_inferred' : 'explicit_event_dates',
      dateOptions,
    );
    dateOptions?.forEach((option) => option.linkedCandidateIds.push(candidate.id));
    if (date.value.kind === 'continuous_range' && date.value.dayCount > 14) {
      candidate.applyPolicy = 'requires_extra_confirmation';
      addWarning(context, 'date_range_confirmation_required', 'warning', date.evidenceIds, 'dates');
    }
    if (date.status === 'unsupported') addWarning(context, 'conditional_schedule_unsupported', 'warning', date.evidenceIds, 'dates');
    if (date.status === 'choice_required') addWarning(context, 'choice_required', 'blocking', date.evidenceIds, 'dates');
    if (date.status === 'conflict') addWarning(context, 'core_conflict', 'blocking', date.evidenceIds, 'dates');
  }

  const location = extractLocation(lines, name?.value ?? null);
  if (location) {
    const evidenceIds = location.evidence.map((line) => addEvidence(context, line));
    const options = location.options.map((value, optionIndex) => ({
      id: `${event.id}-location-option-${optionIndex + 1}`,
      value,
      evidenceIds,
      linkedCandidateIds: [] as string[],
    }));
    const candidate = addCandidate(event, 'location', location.status, location.value, evidenceIds,
      location.status === 'choice_required' ? 'location_depends_on_stall_type' : 'explicit_event_location', options);
    options.forEach((option) => option.linkedCandidateIds.push(candidate.id));
    if (location.status === 'choice_required') addWarning(context, 'choice_required', 'blocking', evidenceIds, 'location');
  }

  parseTimes(context, lines, event);
  parseMoneyAndEquipment(context, lines, event);
  return { event, name: name?.value ?? null, location: location?.value ?? null };
};

const mergeRepeatedEvents = (events: EventDraft[]): EventDraft[] => {
  const output: EventDraft[] = [];
  for (const current of events) {
    const existing = output.find((item) => (
      item.name && current.name && item.name === current.name
      && item.location && current.location && item.location === current.location
    ));
    if (!existing) {
      output.push(current);
      continue;
    }
    const existingDates = existing.event.candidates.find((candidate) => candidate.field === 'dates');
    const currentDates = current.event.candidates.find((candidate) => candidate.field === 'dates');
    if (
      existingDates?.value && currentDates?.value
      && typeof existingDates.value === 'object' && typeof currentDates.value === 'object'
      && 'kind' in existingDates.value && 'kind' in currentDates.value
      && existingDates.value.kind === 'selected_dates' && currentDates.value.kind === 'selected_dates'
      && 'dates' in existingDates.value && Array.isArray(existingDates.value.dates)
      && 'dates' in currentDates.value && Array.isArray(currentDates.value.dates)
    ) {
      existingDates.value.dates = [...new Set<string>([
        ...existingDates.value.dates.filter((date): date is string => typeof date === 'string'),
        ...currentDates.value.dates.filter((date): date is string => typeof date === 'string'),
      ])].sort();
      existingDates.evidenceIds = [...new Set([...existingDates.evidenceIds, ...currentDates.evidenceIds])];
    }
  }
  return output.map((draft, index) => {
    draft.event.id = `event-${index + 1}`;
    return draft;
  });
};

const recordAdministrativeAndSensitiveSpans = (context: ParserContext): void => {
  for (const line of context.lines) {
    const normalized = normalizeForMatch(line.text);
    if ((isAdministrativeDateRow(line) && /\d/.test(normalized)) || (isAdministrativeDateLine(normalized) && extractDateAtoms(normalized).length > 0)) {
      context.ignoreSpans.push({ evidenceId: addEvidence(context, line), reasonCode: 'administrative_date' });
    }
    const categories: Array<[RegExp, ParsedMarketDraft['sensitiveSpans'][number]['category']]> = [
      [/\[(?:EMAIL)\]/i, 'email'],
      [/\[(?:PHONE_OR_CONTACT|PERSON_NAME)\]/i, 'phone_or_contact'],
      [/\[(?:IDENTIFIER|PRIVATE_VEHICLE)\]/i, 'identifier'],
      [/\[(?:PRIVATE_FORM_URL|REGISTRATION_URL|PROGRAM_URL)\]/i, 'private_url'],
      [/\[(?:PRIVATE_FORM_ANSWER|PRIVATE_ANSWER|PRIVATE_ADDRESS|PRIVATE_BRAND|BRAND_NAME)\]/i, 'private_answer'],
    ];
    for (const [pattern, category] of categories) {
      if (!pattern.test(line.text)) continue;
      const evidenceId = addEvidence(context, line);
      context.sensitiveSpans.push({ evidenceId, category });
    }
  }
  if (context.sensitiveSpans.length > 0) {
    addWarning(
      context,
      'private_content_detected',
      'info',
      [...new Set(context.sensitiveSpans.map((span) => span.evidenceId))],
    );
  }
};

const determineReadiness = (disposition: ParsedMarketDraft['disposition'], events: ParsedMarketEvent[]): DraftReadiness => {
  if (disposition !== 'single_candidate') return 'blocked';
  const candidates = events[0]?.candidates ?? [];
  if (candidates.some((candidate) => candidate.status === 'conflict')) return 'blocked';
  const eligibleCore = new Set(candidates
    .filter((candidate) => ['name', 'dates', 'location'].includes(candidate.field) && candidate.applyPolicy === 'eligible')
    .map((candidate) => candidate.field));
  return eligibleCore.size === 3 ? 'reviewable_core' : 'partial';
};

/**
 * Narrow adapter for a registration-summary Markdown table. Keep raw SourceLine
 * coordinates intact: no preprocessing may rewrite evidence offsets.
 * An event-wide timestamp range does not establish each day's opening hours.
 */
const tryParseRegistrationTable = (context: ParserContext): EventDraft | null => {
  const plain = context.lines.some(line => /^已收到您的報名資訊[。！]?$/.test(line.text.trim()));
  const markers = context.lines.filter(line => /^(?:#{1,6}\s*)?報名內容\s*$/.test(line.text.trim()));
  if (markers.length !== 1) return null;
  if (plain && /(?:報名已取消|未錄取|審核未通過|報名未成功)/.test(context.inputText)) return null;
  const registrationIndex = markers[0].index;
  if (!plain && !/^#{1,6}\s*報名內容\s*$/.test(markers[0].text.trim())) return null;
  const readRow = (line: SourceLine) => {
    const cells = line.text.trim().match(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*$/);
    if (cells) return { line, key: cells[1].trim(), value: cells[2].trim() };
    const keyValue = plain ? line.text.trim().match(/^(活動日期|市集日期|活動名稱|市集名稱|活動地點|市集地點|報名截止|地點|活動)\s+(.+)$/) : null;
    return keyValue ? { line, key: keyValue[1], value: keyValue[2].trim() } : null;
  };
  const headerRows = context.lines.slice(0, registrationIndex).flatMap(line => {
    const row = readRow(line);
    return row ? [row] : [];
  });
  const activity = headerRows.filter(row => /^(?:活動|活動名稱|市集名稱)$/.test(row.key));
  const dates = headerRows.filter(row => /^(?:活動日期|市集日期)$/.test(row.key));
  const locations = headerRows.filter(row => /^(?:地點|活動地點|市集地點)$/.test(row.key));
  if (activity.length !== 1 || dates.length !== 1 || locations.length !== 1) return null;
  // Only claim this specific layout, not arbitrary tables or mixed announcements.
  if (!plain && context.lines.slice(0, registrationIndex).some(line => line.text.trim() && !readRow(line))) return null;
  if (plain && context.lines.slice(0, registrationIndex).some(line => {
    const text = line.text.trim();
    return text && !readRow(line) && !/^(?:已收到您的報名資訊[。！]?|這是報名回函[，,].*|如需更改報名.*|報名截止後更改.*|品牌\s+.+)$/.test(text);
  })) return null;
  if (headerRows.some(row => !/^(?:活動|活動名稱|市集名稱|活動日期|市集日期|地點|活動地點|市集地點|報名截止)$/.test(row.key) && !/^:?-+:?$/.test(row.key))) return null;
  const range = normalizeForMatch(dates[0].value).match(/^(20\d{2})[/.](\d{1,2})[/.](\d{1,2})\s+\d{1,2}:\d{2}\s*(?:\([^)]*\))?\s*[-~至]\s*(20\d{2})[/.](\d{1,2})[/.](\d{1,2})\s+\d{1,2}:\d{2}\s*(?:\([^)]*\))?$/);
  if (!range) return null;
  const start = dateKey(Number(range[1]), Number(range[2]), Number(range[3]));
  const end = dateKey(Number(range[4]), Number(range[5]), Number(range[6]));
  if (!start || !end || end < start || (Date.parse(end) - Date.parse(start)) / DAY_MS > 13) return null;
  const eventDates = enumerateDates(start, end);
  const name = activity[0].value;
  const location = locations[0].value;
  if (!name || !location || name.length > 80) return null;

  const event: ParsedMarketEvent = { id: 'event-1', label: name, candidateIds: [], candidates: [] };
  addCandidate(event, 'name', 'exact', name, [addEvidence(context, activity[0].line)], 'explicit_market_name');
  const dateEvidence = [addEvidence(context, dates[0].line)];
  addCandidate<ParsedDateValue>(event, 'dates', 'exact', { kind: 'selected_dates', dates: eventDates }, dateEvidence, 'explicit_event_dates');
  addCandidate(event, 'location', 'exact', location, [addEvidence(context, locations[0].line)], 'explicit_event_location');
  addWarning(context, 'conditional_schedule_unsupported', 'warning', dateEvidence, 'operatingStartTime');

  const allBody = context.lines.slice(registrationIndex + 1).filter(line => line.text.trim());
  // Invoice/status metadata is not a fee item. Only a complete four-line
  // summary may authorize the plain-text fee; never infer from grand total alone.
  const footerIndex = plain ? allBody.findIndex(line => /^發票資訊$/.test(line.text.trim())) : -1;
  const body = footerIndex < 0 ? allBody : allBody.slice(0, footerIndex);
  const bodyRows = plain && body.length === 4 && /^總計$/.test(body[2].text.trim())
    ? [{ line: body[0], key: body[0].text.trim(), value: body[1].text.trim() },
      { line: body[2], key: body[2].text.trim(), value: body[3].text.trim() }]
    : plain ? [] : body.flatMap(line => {
      const row = readRow(line);
      return row ? [row] : [];
    });
  const items = bodyRows.filter(row => !/^:?-+:?$/.test(row.key) && !/^(?:\*\*)?總計(?:\*\*)?$/.test(row.key));
  const totals = bodyRows.filter(row => /^(?:\*\*)?總計(?:\*\*)?$/.test(row.key));
  // Do not confuse grand totals, rental fees, or other line items with booth costs.
  if ((plain ? body.length === 4 && bodyRows.length === 2 : body.length === bodyRows.length) && items.length === 1 && totals.length === 1) {
    const item = normalizeForMatch(items[0].key);
    const selected = item.match(/^(\d{1,2})\/(\d{1,2})\s*-\s*(?:(\d{1,2})\/)?(\d{1,2})\s*(?:[一二兩三四五六七八九十\d]+日)?\s*\/\s*[^/]{1,40}攤\s*-?\s*NT\$?\s*([\d,]+)\s*元?\s*\/\s*日[。.]?\s*[×xX*]\s*(\d+)\s*天$/i);
    const readTotal = (value: string) => {
      const match = normalizeForMatch(value).replace(/\*\*/g, '').match(/^NT\$\s*([\d,]+)$/i);
      return match ? Number(match[1].replace(/,/g, '')) : null;
    };
    const itemTotal = readTotal(items[0].value);
    const grandTotal = readTotal(totals[0].value);
    if (selected) {
      const daily = Number(selected[5].replace(/,/g, ''));
      const days = Number(selected[6]);
      const first = dateKey(Number(range[1]), Number(selected[1]), Number(selected[2]));
      const last = dateKey(Number(range[4]), Number(selected[3] ?? selected[1]), Number(selected[4]));
      const evidenceIds = [addEvidence(context, items[0].line), addEvidence(context, totals[0].line), ...(plain ? [addEvidence(context, body[1]), addEvidence(context, body[3])] : []), ...dateEvidence];
      if (first === start && last === end && days === eventDates.length && days > 0
        && Number.isSafeInteger(daily) && daily >= 0 && Number.isSafeInteger(daily * days)
        && itemTotal === daily * days && grandTotal === itemTotal) {
        addCandidate<ParsedMoneyValue>(event, 'boothCost', 'exact', {
          amount: daily * days, currency: 'TWD', currencyStatus: 'exact',
          role: 'selected_booth_total', unit: 'per_event', coversDates: eventDates,
        }, evidenceIds, 'explicit_selected_booth_total');
      } else {
        addWarning(context, 'fee_date_mapping_unknown', 'warning', evidenceIds, 'boothCost');
      }
    }
  }
  return { event, name, location };
};

// Read a cleaned view while keeping original source lines for evidence offsets.
const structuredEvent = (context: ParserContext, index: number, name: string, nameLines: SourceLine[],
  dates: string[], dateLines: SourceLine[], location: string, locationLine: SourceLine,
  inferred = false): EventDraft => {
  const event: ParsedMarketEvent = { id: 'event-' + (index + 1), label: name, candidateIds: [], candidates: [] };
  addCandidate(event, 'name', 'exact', name, nameLines.map(line => addEvidence(context, line)), 'explicit_market_name');
  const ids = dateLines.map(line => addEvidence(context, line));
  if (inferred) ids.unshift(addReferenceEvidence(context));
  addCandidate<ParsedDateValue>(event, 'dates', inferred ? 'inferable' : 'exact', { kind: 'selected_dates', dates }, ids, inferred ? 'year_inferred' : 'explicit_event_dates');
  addCandidate(event, 'location', 'exact', location, [addEvidence(context, locationLine)], 'explicit_event_location');
  return { event, name, location };
};

const addStructuredSchedule = (context: ParserContext, event: ParsedMarketEvent, entries: Array<{ date: string; start: string; end: string }>,
  source: SourceLine[], field: 'operatingStartTime' | 'checkInTime'): void => {
  const ids = source.map(line => addEvidence(context, line));
  addCandidate<ParsedTimeValue>(event, field, 'unsupported', { kind: 'per_date', entries }, ids, 'conditional_schedule_unsupported');
  addWarning(context, 'conditional_schedule_unsupported', 'warning', ids, field);
};

// Narrow adapter: three unique decorated headings, title, and complete date-specific rows.
const tryDecoratedDateBlocks = (context: ParserContext): EventDraft[] | null => {
  const rows = context.lines.map(line => ({ line, value: structuredText(line) }));
  const title = rows.filter(row => /[▰▱]/.test(row.line.text) && /企劃《[^》]+》/.test(row.value));
  const dateHeads = rows.filter(row => /[▰▱]/.test(row.line.text) && /^活動日期$/.test(row.value));
  const timeHeads = rows.filter(row => /[▰▱]/.test(row.line.text) && /^活動時間(?:\s*\(.*\))?$/.test(row.value));
  const placeHeads = rows.filter(row => /[▰▱]/.test(row.line.text) && /^活動地點$/.test(row.value));
  if ([title, dateHeads, timeHeads, placeHeads].some(group => group.length !== 1)) return null;
  const [t, d, h, p] = [title[0], dateHeads[0], timeHeads[0], placeHeads[0]];
  if (!(t.line.index < d.line.index && d.line.index < h.line.index && h.line.index < p.line.index)) return null;
  const dateRows = rows.filter(row => row.line.index > d.line.index && row.line.index < h.line.index && row.value);
  if (dateRows.length !== 1) return null;
  const match = dateRows[0].value.match(/^(\d{1,2})\/(\d{1,2})\s*-\s*(\d{1,2})\/(\d{1,2})\s*\(([日一二三四五六])\s*-\s*([日一二三四五六])\)\s*連續([一二三四五六七八九十\d]+)天$/);
  if (!match) return null;
  const month = Number(match[1]), lastMonth = Number(match[3]);
  const year = Number(context.referenceDate.slice(0, 4));
  const weekday = '日一二三四五六';
  const count = '一二三四五六七八九十'.includes(match[7]) ? '一二三四五六七八九十'.indexOf(match[7]) + 1 : Number(match[7]);
  const possible = [year - 1, year, year + 1].flatMap(y => {
    const start = dateKey(y, month, Number(match[2]));
    const end = dateKey(y + (lastMonth < month ? 1 : 0), lastMonth, Number(match[4]));
    const dates = shortStructuredRange(start, end);
    if (!start || !end || !dates.length || dates.length !== count) return [];
    const delta = (Date.parse(start) - Date.parse(context.referenceDate)) / DAY_MS;
    if (delta < -30 || delta > 370 || weekday[new Date(start).getUTCDay()] !== match[5] || weekday[new Date(end).getUTCDay()] !== match[6]) return [];
    return [dates];
  });
  if (possible.length !== 1) return null;
  const dates = possible[0];
  const place = rows.find(row => row.line.index > p.line.index && row.value);
  const name = t.value.match(/企劃《([^》]+)》/)?.[1];
  if (!name || !place || /[▰▱]/.test(place.line.text)) return null;
  const scheduleRows = rows.filter(row => row.line.index > h.line.index && row.line.index < p.line.index && row.value);
  const operating: Array<{ date: string; start: string; end: string }> = [];
  const checkIn: Array<{ date: string; start: string; end: string }> = [];
  const used: SourceLine[] = [];
  for (const row of scheduleRows) {
    const time = row.value.match(/^(\d{1,2})\/(\d{1,2})(?:\s*-\s*(\d{1,2})\/(\d{1,2}))?\s*\([^)]+\)\s*(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})\s*\|\s*報到時間\s*(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})/);
    if (!time) continue;
    if (!structuredClock(time[5]) || !structuredClock(time[6], true) || !structuredClock(time[7]) || !structuredClock(time[8])) return null;
    const md = (m: string, day: string) => '-' + m.padStart(2, '0') + '-' + day.padStart(2, '0');
    const from = dates.findIndex(date => date.endsWith(md(time[1], time[2])));
    const to = dates.findIndex(date => date.endsWith(md(time[3] ?? time[1], time[4] ?? time[2])));
    if (from < 0 || to < from) return null;
    for (const date of dates.slice(from, to + 1)) {
      operating.push({ date, start: time[5], end: time[6] });
      checkIn.push({ date, start: time[7], end: time[8] });
    }
    used.push(row.line);
  }
  if (operating.length !== dates.length || dates.some(date => operating.filter(item => item.date === date).length !== 1)) return null;
  const draft = structuredEvent(context, 0, name, [t.line], dates, [dateRows[0].line], place.value, place.line, true);
  addStructuredSchedule(context, draft.event, operating, used, 'operatingStartTime');
  addStructuredSchedule(context, draft.event, checkIn, used, 'checkInTime');
  return [draft];
};

// Explicit named sessions must not be merged even when their parent and venue match.
const tryNamedSessions = (context: ParserContext): EventDraft[] | null => {
  const rows = context.lines.map(line => ({ line, value: structuredText(line) }));
  const titles = rows.filter(row => /^(?:#\s*)?20\d{2}[^|]{2,70}\|[^|]+場次\|[^|]+\|報名表單$/.test(row.value));
  const title = titles[0];
  if (!title || titles.some(row => row.value.replace(/^#\s*/, '') !== title.value.replace(/^#\s*/, ''))) return null;
  const parent = title.value.replace(/^#\s*/, '').split('|')[0].trim();
  const pattern = /^([^:|]{1,24}場次)\s*:\s*(20\d{2})[/.](\d{1,2})[/.](\d{1,2})\s*\([^)]*\)\s*-\s*(?:(20\d{2})[/.])?(\d{1,2})[/.](\d{1,2})\s*\([^)]*\)\s*活動共計(\d+)天$/;
  const heads = rows.flatMap(row => {
    const match = row.value.match(pattern);
    return match ? [{ row, match }] : [];
  });
  if (heads.length < 2 || new Set(heads.map(head => head.match[1])).size !== heads.length) return null;
  const prepared = heads.map((head, i) => {
    const a = head.match;
    const dates = shortStructuredRange(dateKey(Number(a[2]), Number(a[3]), Number(a[4])),
      dateKey(Number(a[5] ?? a[2]), Number(a[6]), Number(a[7])));
    const block = rows.filter(row => row.line.index > head.row.line.index && row.line.index < (heads[i + 1]?.row.line.index ?? Infinity));
    const places = block.filter(row => /^活動地點\s*:/.test(row.value));
    const times = block.filter(row => /^活動時間\s*:/.test(row.value));
    if (!dates.length || dates.length !== Number(a[8]) || places.length !== 1 || times.length !== 1) return null;
    const location = places[0].value.replace(/^活動地點\s*:\s*/, '');
    const schedule = times[0].value.match(/^活動時間\s*:\s*(\d{2}:\d{2})-(\d{2}:\d{2})\s*\/\s*活動最後一日-(\d{2}:\d{2})止$/);
    if (!location || !schedule || schedule.slice(1).some(value => !structuredClock(value))) return null;
    return { name: parent + '｜' + a[1], head: head.row.line, dates, place: places[0].line, location, time: times[0].line,
      entries: dates.map((date, j) => ({ date, start: schedule[1], end: j === dates.length - 1 ? schedule[3] : schedule[2] })) };
  });
  if (prepared.some(item => !item)) return null;
  return prepared.flatMap((item, i) => {
    if (!item) return [];
    const draft = structuredEvent(context, i, item.name, [title.line, item.head], item.dates, [item.head], item.location, item.place);
    addStructuredSchedule(context, draft.event, item.entries, [item.time], 'operatingStartTime');
    return [draft];
  });
};

// The two dates in a named admission notice must belong to the same event.
// A contradictory repeated footer is not a second event and is not a safe date.
const tryConflictingAdmissionDates = (context: ParserContext): EventDraft[] | null => {
  const rows = context.lines.filter(line => line.text.trim());
  const headers = rows.flatMap(line => {
    const match = line.text.trim().match(/通知您\s*錄取\s*(\d{1,2})[/.](\d{1,2})\s*[-~－～]\s*(\d{1,2})[/.](\d{1,2})\s*[｜|]\s*(.{2,80})$/);
    return match ? [{ line, match }] : [];
  });
  if (headers.length !== 1) return null;
  const { line, match } = headers[0];
  const name = match[5].trim();
  const repeats = rows.filter(row => row.index > line.index && row.text.trim() === name);
  if (repeats.length !== 1) return null;
  const footer = rows[rows.indexOf(repeats[0]) + 1];
  if (!footer) return null;
  const explicit = structuredText(footer).match(/^日期\s*[:|]\s*(20\d{2})[/.](\d{1,2})[/.](\d{1,2})\s*-\s*(?:(\d{1,2})[/.])?(\d{1,2})(?:\s*[日一二三四五六]+)?$/);
  if (!explicit) return null;
  const oldStart = dateKey(Number(explicit[1]), Number(explicit[2]), Number(explicit[3]));
  const oldEnd = dateKey(Number(explicit[1]), Number(explicit[4] ?? explicit[2]), Number(explicit[5]));
  const oldDates = shortStructuredRange(oldStart, oldEnd);
  const year = Number(context.referenceDate.slice(0, 4));
  const titleStart = dateKey(year, Number(match[1]), Number(match[2]));
  const titleEnd = dateKey(year + (Number(match[3]) < Number(match[1]) ? 1 : 0), Number(match[3]), Number(match[4]));
  const titleDates = shortStructuredRange(titleStart, titleEnd);
  if (!oldDates.length || !titleDates.length || oldDates.map(date => date.slice(5)).join() === titleDates.map(date => date.slice(5)).join()) return null;
  const event: ParsedMarketEvent = { id: 'event-1', label: name, candidateIds: [], candidates: [] };
  addCandidate(event, 'name', 'exact', name, [addEvidence(context, line, name), addEvidence(context, repeats[0])], 'explicit_market_name');
  const ids = [addEvidence(context, line), addEvidence(context, footer), addReferenceEvidence(context)];
  addCandidate<ParsedDateValue>(event, 'dates', 'conflict', { kind: 'selected_dates', dates: [...new Set([...titleDates, ...oldDates])].sort() }, ids, 'conflicting_admission_dates');
  addWarning(context, 'core_conflict', 'blocking', ids, 'dates');
  // Footer venue, hours and any payment total may belong to an obsolete event.
  return [{ event, name, location: null }];
};

// A two-part admission title, weekday-bearing dates and labeled venue/time form
// one event. Payment totals remain unclassified, never assumed to be booth costs.
const tryWeekdayAdmission = (context: ParserContext): EventDraft[] | null => {
  const rows = context.lines.filter(line => line.text.trim());
  const titles = rows.filter(line => /^恭喜您錄取《[^》]+》/.test(line.text.trim()));
  if (titles.length !== 1) return null;
  const title = titles[0];
  const theme = rows[rows.indexOf(title) + 1];
  const primary = title.text.match(/恭喜您錄取《([^》]+)》/)?.[1];
  const secondary = theme?.text.trim().match(/^《([^》]+)》(?:\s*[.ᐟ!！]+)?$/)?.[1];
  if (!primary || !secondary) return null;
  const datesRows = rows.filter(line => /^日期\s*[:：]/.test(line.text.trim()));
  const timeRows = rows.filter(line => /^時間\s*[:：]/.test(line.text.trim()));
  const placeRows = rows.filter(line => /^地點\s*[:：]/.test(line.text.trim()));
  if (datesRows.length !== 1 || timeRows.length !== 1 || placeRows.length !== 1) return null;
  if (!(theme.index < datesRows[0].index && datesRows[0].index < timeRows[0].index && timeRows[0].index < placeRows[0].index)) return null;
  const dm = structuredText(datesRows[0]).match(/^日期\s*:\s*(\d{1,2})\/(\d{1,2})\s*([日一二三四五六])\s*-\s*(\d{1,2})\/(\d{1,2})\s*([日一二三四五六])$/);
  const tm = structuredText(timeRows[0]).match(/^時間\s*:\s*(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/);
  if (!dm || !tm || !structuredClock(tm[1]) || !structuredClock(tm[2]) || tm[1] >= tm[2]) return null;
  const year = Number(context.referenceDate.slice(0, 4));
  const weekdays = '日一二三四五六';
  const possible = [year - 1, year, year + 1].flatMap(y => {
    const start = dateKey(y, Number(dm[1]), Number(dm[2]));
    const end = dateKey(y + (Number(dm[4]) < Number(dm[1]) ? 1 : 0), Number(dm[4]), Number(dm[5]));
    const dates = shortStructuredRange(start, end);
    if (!start || !end || !dates.length) return [];
    const delta = (Date.parse(start) - Date.parse(context.referenceDate)) / DAY_MS;
    return delta >= -30 && delta <= 370 && weekdays[new Date(start).getUTCDay()] === dm[3] && weekdays[new Date(end).getUTCDay()] === dm[6] ? [dates] : [];
  });
  if (possible.length !== 1) return null;
  const name = primary + '｜' + secondary;
  const place = placeRows[0];
  const next = rows[rows.indexOf(place) + 1];
  const suffix = next?.text.trim().match(/^（[^）]+）$/)?.[0];
  const location = place.text.trim().replace(/^地點\s*[:：]\s*/, '') + (suffix ?? '');
  if (!location) return null;
  const draft = structuredEvent(context, 0, name, [title, theme], possible[0], [datesRows[0]], location, place, true);
  if (suffix) {
    const candidate = draft.event.candidates.find(c => c.field === 'location');
    if (candidate) candidate.evidenceIds.push(addEvidence(context, next));
  }
  const ids = [addEvidence(context, timeRows[0])];
  addCandidate<ParsedTimeValue>(draft.event, 'operatingStartTime', 'exact', { kind: 'single', start: tm[1] }, ids, 'explicit_operating_start');
  addCandidate<ParsedTimeValue>(draft.event, 'operatingEndTime', 'exact', { kind: 'single', end: tm[2] }, ids, 'explicit_operating_end');
  return [draft];
};

// Explicit labels have priority over decorative headings and prose. All adapters
// retain original SourceLine evidence; a cleaned view is never persisted.
const addFixedHours = (context: ParserContext, event: ParsedMarketEvent, start: string, end: string, source: SourceLine[]): void => {
  const ids = source.map(line => addEvidence(context, line));
  addCandidate<ParsedTimeValue>(event, 'operatingStartTime', 'exact', { kind: 'single', start }, ids, 'explicit_operating_start');
  addCandidate<ParsedTimeValue>(event, 'operatingEndTime', 'exact', { kind: 'single', end }, ids, 'explicit_operating_end');
};

const reviewOfferedDates = (context: ParserContext, event: ParsedMarketEvent): void => {
  const candidate = event.candidates.find(c => c.field === 'dates');
  if (!candidate) return;
  candidate.applyPolicy = 'requires_extra_confirmation';
  candidate.reasonCode = 'advertised_dates_not_selected';
  addWarning(context, 'date_range_confirmation_required', 'warning', candidate.evidenceIds, 'dates');
};

// An invitation with an explicit free-fee label is not a payment notice.
// Never infer fees from voucher values or equipment quantities.
const tryFreeInvitation = (context: ParserContext): EventDraft[] | null => {
  const rows = context.lines.map(line => ({ line, value: structuredText(line).replace(/^-\s+/, '') }));
  const title = rows.filter(r => /^[^|]{2,80}\s*\|\s*活動資訊$/.test(r.value));
  const invites = rows.filter(r => /邀請參加「[^」]+」/.test(r.value));
  const fee = rows.filter(r => /^攤位費(?:用)?\s*[:|]/.test(r.value));
  const dates = rows.filter(r => /^活動日期\s*[:|]/.test(r.value));
  const times = rows.filter(r => /^活動時間\s*[:|]/.test(r.value));
  const places = rows.filter(r => /^活動地點\s*[:|]/.test(r.value));
  if ([title, invites, fee, dates, times, places].some(group => group.length !== 1)) return null;
  const name = title[0].value.split('|')[0].trim();
  if (invites[0].value.match(/邀請參加「([^」]+)」/)?.[1] !== name) return null;
  if (!/^攤位費(?:用)?\s*[:|]\s*(?:免費參與|免費|0元|免攤位費)$/.test(fee[0].value)) return null;
  const dm = dates[0].value.match(/^活動日期\s*[:|]\s*(20\d{2})年(\d{1,2})月(\d{1,2})日(?:\(([日一二三四五六])\))?$/);
  const tm = times[0].value.match(/^活動時間\s*[:|]\s*(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/);
  const location = places[0].value.replace(/^活動地點\s*[:|]\s*/, '');
  if (!dm || !tm || !location || !structuredClock(tm[1]) || !structuredClock(tm[2]) || tm[1] >= tm[2]) return null;
  const date = dateKey(Number(dm[1]), Number(dm[2]), Number(dm[3]));
  if (!date || (dm[4] && '日一二三四五六'[new Date(date).getUTCDay()] !== dm[4])) return null;
  const draft = structuredEvent(context, 0, name, [title[0].line, invites[0].line], [date], [dates[0].line], location, places[0].line);
  addFixedHours(context, draft.event, tm[1], tm[2], [times[0].line]);
  const feeIds = [addEvidence(context, fee[0].line)];
  addCandidate<ParsedMoneyValue>(draft.event, 'boothCost', 'inferable', { amount: 0, currency: 'TWD', currencyStatus: 'inferable', role: 'selected_booth_total', unit: 'per_event', coversDates: [date] }, feeIds, 'explicit_free_booth');
  const equipment = rows.filter(r => /^基本設備\s*[:|]/.test(r.value));
  // A basic package in a free invitation can be inferred as included only
  // if no other rental/charge/optional-equipment clause is present.
  if (equipment.length === 1 && !rows.some(r => /(?:另租|另收|另計|另付|加租|租借|自備|不含|額外費|設備費|押金|保證金|付費|酌收|有償|費用依|非免費)/.test(r.value))) {
    const text = equipment[0].value;
    const table = text.match(/(?:長桌|桌子|桌)\s*(\d+)\s*張/);
    const chair = text.match(/(?:椅子|椅)\s*(\d+)\s*張/);
    const ids = [addEvidence(context, equipment[0].line), ...feeIds];
    if (table && Number(table[1]) > 0) addCandidate<ParsedEquipmentValue>(draft.event, 'tableFree', 'inferable', { type: 'table', provision: 'included_free', quantity: Number(table[1]) }, ids, 'included_basic_equipment');
    if (chair && Number(chair[1]) > 0) addCandidate<ParsedEquipmentValue>(draft.event, 'chairFree', 'inferable', { type: 'chair', provision: 'included_free', quantity: Number(chair[1]) }, ids, 'included_basic_equipment');
  }
  return [draft];
};

// An unfilled attendance reply is an offered schedule, not a confirmed booking.
const tryAttendanceReply = (context: ParserContext): EventDraft[] | null => {
  const rows = context.lines.map(line => ({ line, value: structuredText(line) })).filter(r => r.value);
  const title = rows.filter(r => /^歡迎出席這次.{2,80}市集$/.test(r.value));
  const times = rows.filter(r => /^《\s*市集時間\s*》$/.test(r.value));
  const locations = rows.filter(r => /^《\s*市集地點\s*》$/.test(r.value));
  const emptyReply = rows.filter(r => /^出席日期\s*:$/.test(r.value));
  if ([title, times, locations, emptyReply].some(group => group.length !== 1)) return null;
  const startIndex = rows.indexOf(times[0]) + 1;
  const endIndex = rows.findIndex((r, i) => i >= startIndex && /^《/.test(r.value));
  if (endIndex < 0 || !(endIndex <= rows.indexOf(locations[0]))) return null;
  const scheduleRows = rows.slice(startIndex, endIndex);
  if (scheduleRows.length < 2 || scheduleRows.length > 14) return null;
  const parts = scheduleRows.map(r => r.value.match(/^(\d{1,2})月(\d{1,2})日\(([日一二三四五六])\)\s*(?:下午|上午)?\s*(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/));
  if (parts.some(part => !part)) return null;
  const year = Number(context.referenceDate.slice(0, 4));
  const dates: string[] = [];
  for (const part of parts) {
    if (!part || !structuredClock(part[4]) || !structuredClock(part[5]) || part[4] >= part[5]) return null;
    const possible = [year - 1, year, year + 1].flatMap(y => {
      const date = dateKey(y, Number(part[1]), Number(part[2]));
      if (!date) return [];
      const delta = (Date.parse(date) - Date.parse(context.referenceDate)) / DAY_MS;
      return delta >= -30 && delta <= 370 && '日一二三四五六'[new Date(date).getUTCDay()] === part[3] ? [date] : [];
    });
    if (possible.length !== 1) return null;
    dates.push(possible[0]);
  }
  if (new Set(dates).size !== dates.length || dates.some((d, i) => i > 0 && d <= dates[i - 1])) return null;
  const place = rows[rows.indexOf(locations[0]) + 1];
  if (!place || /^《/.test(place.value)) return null;
  const name = title[0].value.replace(/^歡迎出席這次/, '');
  const draft = structuredEvent(context, 0, name, [title[0].line], dates, scheduleRows.map(r => r.line), place.value, place.line, true);
  reviewOfferedDates(context, draft.event);
  const first = parts[0];
  if (first && parts.every(part => part && part[4] === first[4] && part[5] === first[5])) {
    addFixedHours(context, draft.event, first[4], first[5], scheduleRows.map(r => r.line));
  } else {
    addStructuredSchedule(context, draft.event, parts.flatMap((part, i) => part ? [{ date: dates[i], start: part[4], end: part[5] }] : []), scheduleRows.map(r => r.line), 'operatingStartTime');
  }
  // The reply has no selected booth or equipment. Preserve prices as review
  // evidence rather than auto-applying any of the published menu.
  const prices = rows.filter(r => /攤費|攤位費|桌椅另租|租借費/.test(r.value));
  if (prices.length) {
    const ids = prices.map(r => addEvidence(context, r.line));
    addCandidate(draft.event, 'boothCost', 'unsupported', null, ids, 'unselected_price_menu');
    addWarning(context, 'fee_date_mapping_unknown', 'warning', ids, 'boothCost');
  }
  return [draft];
};

// A newsletter's date-led headings partition events before extraction.
// Consignment/retail placement sections are intentionally not stall events.
const tryMarketNewsletter = (context: ParserContext): EventDraft[] | null => {
  const rows = context.lines.map(line => ({ line, value: structuredText(line).replace(/^[∎📆📍📅]\s*/u, '') }));
  const start = rows.findIndex(r => /^#\s*市集活動$/.test(r.value));
  const stop = rows.findIndex((r, i) => i > start && /^#\s*(?:快閃寄售|寄售|寄賣)/.test(r.value));
  if (start < 0 || stop < 0) return null;
  const scope = rows.slice(start + 1, stop);
  const heads = scope.flatMap((r, i) => {
    const match = r.value.match(/^(?:(20\d{2})\/)?(\d{1,2})\/(\d{1,2})\s*-\s*(?:(\d{1,2})\/)?(\d{1,2})\s*\|\s*(.{2,80})$/);
    return match ? [{ r, i, match }] : [];
  });
  if (heads.length < 2 || heads.length > 20 || new Set(heads.map(h => h.match[6])).size !== heads.length) return null;
  const prepared = heads.map((head, i) => {
    const block = scope.slice(head.i + 1, heads[i + 1]?.i ?? scope.length);
    const names = block.filter(r => /^活動名稱\s*[:|]/.test(r.value));
    const dateRows = block.filter(r => /^(?:日期|時間)\s*[:|]\s*20\d{2}\//.test(r.value));
    const times = block.filter(r => /^時間\s*[:|]/.test(r.value));
    const places = block.filter(r => /^地點\s*[:|]/.test(r.value));
    if (dateRows.length !== 1 || times.length !== 1 || places.length !== 1 || names.length > 1) return null;
    const name = head.match[6].trim();
    if (names.length && names[0].value.replace(/^活動名稱\s*[:|]\s*/, '') !== name) return null;
    const range = dateRows[0].value.match(/^(?:日期|時間)\s*[:|]\s*(20\d{2})\/(\d{1,2})\/(\d{1,2})\s*\(([日一二三四五六])\)\s*[-~]\s*(?:(20\d{2})\/)?(\d{1,2})\/(\d{1,2})\s*\(([日一二三四五六])\)(?:\s*(每週六日))?(?:\s*\/\s*\d{2}:\d{2}-\d{2}:\d{2})?$/);
    const clock = times[0].value.match(/(?:^時間\s*[:|]\s*|\/\s*)(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/);
    if (!range || !clock || !structuredClock(clock[1]) || !structuredClock(clock[2]) || clock[1] >= clock[2]) return null;
    const begin = dateKey(Number(range[1]), Number(range[2]), Number(range[3]));
    const end = dateKey(Number(range[5] ?? range[1]), Number(range[6]), Number(range[7]));
    if (!begin || !end || end < begin || (Date.parse(end) - Date.parse(begin)) / DAY_MS > 62) return null;
    const weekday = '日一二三四五六';
    if (weekday[new Date(begin).getUTCDay()] !== range[4] || weekday[new Date(end).getUTCDay()] !== range[8]) return null;
    if ((head.match[1] && Number(head.match[1]) !== Number(range[1])) || Number(head.match[2]) !== Number(range[2]) || Number(head.match[3]) !== Number(range[3]) || Number(head.match[4] ?? head.match[2]) !== Number(range[6]) || Number(head.match[5]) !== Number(range[7])) return null;
    const dates = enumerateDates(begin, end).filter(date => !range[9] || [0, 6].includes(new Date(date).getUTCDay()));
    const location = places[0].value.replace(/^地點\s*[:|]\s*/, '');
    if (!dates.length || !location) return null;
    return { name, dates, location, nameLine: head.r.line, dateLine: dateRows[0].line, placeLine: places[0].line, timeLine: times[0].line, start: clock[1], end: clock[2], recurring: Boolean(range[9]) };
  });
  if (prepared.some(item => !item)) return null;
  return prepared.flatMap((item, i) => {
    if (!item) return [];
    const draft = structuredEvent(context, i, item.name, [item.nameLine], item.dates, [item.dateLine], item.location, item.placeLine);
    addFixedHours(context, draft.event, item.start, item.end, [item.timeLine]);
    if (item.recurring) reviewOfferedDates(context, draft.event);
    return [draft];
  });
};

// Do not turn an administrative prefix into an event name. Only strip a
// recognized header if the legacy parser already found a complete single event.
const cleanPreEventNoticeName = (context: ParserContext, events: EventDraft[]): void => {
  if (events.length !== 1) return;
  const draft = events[0];
  const candidate = draft.event.candidates.find(c => c.field === 'name' && typeof c.value === 'string');
  const value = candidate?.value;
  if (typeof value !== 'string') return;
  const match = value.match(/^【(?:重要)?行前通知】\s*(.{2,80})$/);
  if (!candidate || !match || !draft.event.candidates.some(c => c.field === 'dates' && c.applyPolicy === 'eligible') || !draft.event.candidates.some(c => c.field === 'location' && c.applyPolicy === 'eligible')) return;
  const line = context.lines.find(row => row.text.trim() === value);
  if (!line) return;
  candidate.value = match[1];
  candidate.evidenceIds = [addEvidence(context, line, match[1])];
  draft.name = match[1];
  draft.event.label = match[1];
};

// Phase 2: distinguish administrative notices from event descriptions.
// Only block a notice with a recognized purpose and no independent core section.
// A ROC year is recognized only in an explicit three-component date label.
// Keep source text untouched and reject impossible dates rather than dropping
// invalid atoms and applying the rest of an incomplete schedule.
const tryRocEventSchedule = (context: ParserContext): EventDraft[] | null => {
  const rows = context.lines.map(line => ({ line, value: normalizeForMatch(line.text).replace(/^[✸✱★▪▩]\s*/, '') })).filter(r => r.value);
  const dateRows = rows.filter(r => /^活動日期\s*:\s*(?:民國)?1\d{2}[/.]/.test(r.value));
  const places = rows.filter(r => /^活動地點\s*[:|]/.test(r.value));
  if (dateRows.length !== 1 || places.length !== 1 || rows.length < 3) return null;
  const raw = dateRows[0].value.replace(/^活動日期\s*:\s*/, '');
  const parts = raw.split(/[、,]/).map(part => part.trim());
  const entries: Array<{ date: string; start?: string; end?: string }> = [];
  let invalid = false;
  for (const part of parts) {
    const m = part.match(/^(?:民國)?(1\d{2})[/.](\d{1,2})[/.](\d{1,2})(?:\s*\(([日一二三四五六])\)|\s*([日一二三四五六]))?(?:\s+(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2}))?$/);
    if (!m) return null;
    const date = dateKey(Number(m[1]) + 1911, Number(m[2]), Number(m[3]));
    const weekday = m[4] ?? m[5];
    if (!date || (weekday && '日一二三四五六'[new Date(date).getUTCDay()] !== weekday) ||
      (m[6] && (!structuredClock(m[6]) || !structuredClock(m[7]) || m[6] >= m[7]))) {
      invalid = true;
      continue;
    }
    entries.push({ date, start: m[6], end: m[7] });
  }
  const name = rows[0].value.replace(/(?:行前通知|行前說明)$/, '').trim();
  const place = places[0].line.text.trim().replace(/^[✸✱★▪▩]\s*/, '').replace(/^活動地點\s*[：:｜|]\s*/, '');
  if (!name || !place || rows[0].line.index >= dateRows[0].line.index) return null;
  if (invalid || new Set(entries.map(e => e.date)).size !== entries.length) {
    const event: ParsedMarketEvent = { id: 'event-1', label: name, candidateIds: [], candidates: [] };
    addCandidate(event, 'name', 'exact', name, [addEvidence(context, rows[0].line)], 'explicit_market_name');
    const ids = [addEvidence(context, dateRows[0].line)];
    addCandidate<ParsedDateValue>(event, 'dates', 'conflict', null, ids, 'invalid_or_duplicate_event_date');
    addWarning(context, 'core_conflict', 'blocking', ids, 'dates');
    return [{ event, name, location: null }];
  }
  if (!entries.length) return null;
  const dates = entries.map(e => e.date).sort();
  const draft = structuredEvent(context, 0, name, [rows[0].line], dates, [dateRows[0].line], place, places[0].line);
  const times = rows.filter(r => /^活動時間\s*[:|]/.test(r.value));
  if (entries.every(e => e.start && e.end)) {
    const schedule = entries.flatMap(e => e.start && e.end ? [{ date: e.date, start: e.start, end: e.end }] : []);
    if (times.length === 0 && schedule.every(e => e.start === schedule[0].start && e.end === schedule[0].end)) {
      addFixedHours(context, draft.event, schedule[0].start, schedule[0].end, [dateRows[0].line]);
    } else {
      addStructuredSchedule(context, draft.event, schedule, [dateRows[0].line, ...times.map(r => r.line)], 'operatingStartTime');
    }
  } else if (entries.every(e => !e.start && !e.end) && times.length === 1) {
    const tm = times[0].value.match(/^活動時間\s*[:|]\s*(\d{2}:\d{2})\s*[-~]\s*(\d{2}:\d{2})$/);
    if (tm && structuredClock(tm[1]) && structuredClock(tm[2]) && tm[1] < tm[2]) addFixedHours(context, draft.event, tm[1], tm[2], [times[0].line]);
  }
  const deposits = rows.filter(r => /^保證金\s*(?:每攤\s*)?[:：]?\s*(?:NT)?\$\s*[\d,]+元?$/.test(r.value));
  if (deposits.length === 1 && !rows.some(r => /(?:部分|部份|僅限|餐飲|食品|餐車).{0,24}保證金/.test(r.value))) {
    const amount = Number(deposits[0].value.match(/\$\s*([\d,]+)/)?.[1].replace(/,/g, ''));
    if (Number.isSafeInteger(amount) && amount >= 0) addCandidate<ParsedMoneyValue>(draft.event, 'deposit', 'inferable', {
      amount, currency: 'TWD', currencyStatus: 'inferable', role: 'deposit', unit: 'per_event', coversDates: dates,
    }, [addEvidence(context, deposits[0].line)], 'explicit_deposit');
  }
  return [draft];
};

// Cross-document safety pass: never authorize a selection where the source
// explicitly says the schedule is merely offered, the fee is a public menu,
// or two operating-hour declarations disagree.
const applyDocumentSafety = (context: ParserContext, drafts: EventDraft[]): void => {
  const rows = context.lines.map(line => ({ line, value: normalizeForMatch(line.text).replace(/^[◟✸✱★▪▩]\s*/, '') }));
  const hasSelected = rows.some(r => /(?:已選|實際出席|實際參加|本次錄取參加日|入選日期|錄取日期|選擇日期)\s*[:|]\s*\d/.test(r.value));
  const publicFee = rows.filter(r => /^公開攤費\s*[:|]/.test(r.value) && /\/日|每日/.test(r.value));
  const invitation = rows.filter(r => /活動日期將在.{0,90}歡迎報名/.test(r.value));
  const visitorFree = rows.filter(r => /免費入場/.test(r.value));
  const menu = rows.filter(r => /(?:空地攤位|全配攤位).{0,30}NT\$\s*[\d,]+/.test(r.value));
  const categoryDeposit = rows.filter(r => /(?:部分|部份|僅限).{0,15}(?:食品|餐飲|餐車).{0,20}保證金/.test(r.value));
  const heading = rows.find(r => r.value)?.value ?? '';
  const headerOnlyAttendance = /^[〔【](?:行前說明|行前通知)[〕】]/.test(heading) &&
    !rows.some(r => /^(?:活動|市集)日期\s*[:|]/.test(r.value)) && categoryDeposit.length > 0;
  const hours = rows.flatMap(r => {
    const m = r.value.match(/^(?:(?:活動|市集|營業)?時間)\s*[:|]\s*(\d{2}:\d{2})\s*[-~]\s*(\d{2}:\d{2})$/);
    return m && structuredClock(m[1]) && structuredClock(m[2]) ? [{ line: r.line, start: m[1], end: m[2] }] : [];
  });
  // Plain-text copies cannot recover colour/checkbox attendance selections.
  const missingSelection = rows.filter(r=>/(?:無標色|無勾選記號|遺失勾選|選取標記遺失)/.test(r.value)
    && /錄取|日曆|日期|標色|勾選/.test(r.value));
  // Vendor-specific fees cannot be chosen when the document explicitly
  // delegates the actual stall type to an individual notice.
  const unconfirmedStall = rows.filter(r=>/實際(?:錄取)?攤型.{0,20}(?:個別通知|另行確認|確認單)/.test(r.value));
  const missingFeeMapping = rows.filter(r=>/欄位對應.{0,20}遺失|金額欄位.{0,20}遺失/.test(r.value));
  const attendanceExternal = rows.filter(r=>/實際參加週次依個別錄取通知|請依個別錄取場次參加/.test(r.value));
  const semanticIssues = findSemanticSafetyIssues(context);
  const oneEvent = drafts.length === 1;
  for (const draft of drafts) {
    const event = draft.event;
    const block = (fields: MarketFormField[], evidence: SourceLine[], reason: string) => {
      const ids = evidence.map(line => addEvidence(context, line));
      for (const c of event.candidates) {
        if (!fields.includes(c.field as MarketFormField) || (c.applyPolicy !== 'eligible' && c.applyPolicy !== 'requires_option')) continue;
        c.applyPolicy = 'never';
        c.status = 'unsupported';
        c.reasonCode = reason;
        c.evidenceIds = [...new Set([...c.evidenceIds, ...ids])];
      }
    };
    for (const issue of semanticIssues) {
      if (issue.singleEventOnly && !oneEvent) continue;
      block(issue.fields,issue.lines,issue.reason);
    }
    if (missingFeeMapping.length) block(['boothCost','deposit','tableRental','chairRental','umbrellaRental'],missingFeeMapping.map(r=>r.line),'payment_table_mapping_missing');
    if (attendanceExternal.length) block(['dates','operatingStartTime','operatingEndTime','earlyEntryTime','checkInTime','boothCost'],attendanceExternal.map(r=>r.line),'attendance_dates_external');
    if (missingSelection.length) block(['dates','boothCost','deposit'], missingSelection.map(r=>r.line), 'attendance_selection_marks_missing');
    if (unconfirmedStall.length) block(['boothCost','tableRental','chairRental','umbrellaRental','tableFree','chairFree','umbrellaFree'], unconfirmedStall.map(r=>r.line), 'vendor_stall_type_unconfirmed');
    if (!hasSelected && oneEvent && (invitation.length || (visitorFree.length && menu.length >= 2) || headerOnlyAttendance)) {
      block(['dates'], [...invitation, ...visitorFree, ...categoryDeposit].map(r => r.line), 'advertised_dates_not_selected');
    }
    if (!hasSelected && oneEvent && (publicFee.length || (visitorFree.length && menu.length >= 2))) {
      block(['boothCost','tableFree','chairFree','umbrellaFree'], [...publicFee,...visitorFree,...menu].map(r => r.line), 'unselected_public_fee');
    }
    if (oneEvent && categoryDeposit.length) block(['deposit','boothCost','checkInTime'], categoryDeposit.map(r=>r.line), 'vendor_specific_condition');
    if (oneEvent && hours.length > 1) {
      const startConflict = new Set(hours.map(h=>h.start)).size > 1;
      const endConflict = new Set(hours.map(h=>h.end)).size > 1;
      const fields: MarketFormField[] = [...(startConflict ? ['operatingStartTime' as const] : []), ...(endConflict ? ['operatingEndTime' as const] : [])];
      if (fields.length) {
        block(fields, hours.map(h=>h.line), 'conflicting_operating_hours');
        const ids = hours.map(h=>addEvidence(context,h.line));
        for (const field of fields) addWarning(context,'core_conflict','blocking',ids,field);
      }
    }
  }
};

// Shared bounded grammar for explicit notice date ranges, with original evidence preserved.
const noticeDraft = (context: ParserContext, name: string | null, title: SourceLine, dates: string[], source: SourceLine[], inferred=false): EventDraft => {
  const event: ParsedMarketEvent = {id:'event-1',label:name??'待確認市集',candidateIds:[],candidates:[]};
  if(name) addCandidate(event,'name','exact',name,[addEvidence(context,title)],'explicit_market_name');
  const ids=source.map(line=>addEvidence(context,line));
  if(inferred) ids.unshift(addReferenceEvidence(context));
  addCandidate<ParsedDateValue>(event,'dates',inferred?'inferable':'exact',{kind:'selected_dates',dates},ids,inferred?'year_inferred':'explicit_event_dates');
  return {event,name,location:null};
};
const tryReceiptSchedule = (context: ParserContext): EventDraft[] | null => {
  const rows=noticeRows(context),title=rows[0];
  if(!title||!/^【匯款成功通知】/.test(title.value)) return null;
  const headers=rows.filter(r=>/^▌\s*市集舉辦時間(?: Event day time)?\s*▌$/i.test(r.value));
  const days=rows.filter(r=>/^當日\s*:/.test(r.value));
  if(headers.length!==1||days.length!==1) return null;
  const m=days[0].value.match(/^當日\s*:\s*(.+?)\s+(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/);
  const heading=title.value.match(/^【匯款成功通知】(20\d{2}[/.]\d{1,2}[/.]\d{1,2}\s*-\s*\d{1,2})\s+(.+)$/);
  if(!m||!heading||!structuredClock(m[2])||!structuredClock(m[3])||m[2]>=m[3]) return null;
  const year=Number(context.referenceDate.slice(0,4)), dates=readNoticeRange(m[1],year);
  if(!dates.length||JSON.stringify(readNoticeRange(heading[1],year))!==JSON.stringify(dates)) return null;
  const draft=noticeDraft(context,null,title.line,dates,[title.line,days[0].line]);
  addFixedHours(context,draft.event,m[2],m[3],[days[0].line]);
  return [draft];
};
const tryLogisticsNotice = (context: ParserContext): EventDraft[] | null => {
  const rows=noticeRows(context),title=rows[0];
  if(!title||!/行前通知/.test(title.value)) return null;
  const dates=rows.filter(r=>/^活動日期\s*[:|]/.test(r.value)),times=rows.filter(r=>/^(?:活動|市集)時間\s*[:|]/.test(r.value)),places=rows.filter(r=>/^(?:活動|市集)地點\s*[:|]/.test(r.value));
  if(dates.length!==1||times.length!==1||places.length!==1||!rows.some(r=>/^(?:餐車進場|一般攤商進場|提前進場)\s*[:|]/.test(r.value))) return null;
  const raw=dates[0].value.replace(/^活動日期\s*[:|]\s*/,'');
  if(!/^20\d{2}\s*[/.]/.test(raw)) return null;
  const selected=readNoticeRange(raw,Number(context.referenceDate.slice(0,4)));
  const name=title.value.replace(/\s*\|\s*行前通知$/,'').trim();
  const location=places[0].line.text.trim().replace(/^(?:活動|市集)地點\s*[：:｜|]\s*/,'');
  if(!selected.length||!name||!location) return null;
  const draft=structuredEvent(context,0,name,[title.line],selected,[dates[0].line],location,places[0].line);
  const m=times[0].value.match(/^(?:活動|市集)時間\s*[:|]\s*(\d{2}:\d{2})\s*[-~]\s*(\d{2}:\d{2})$/);
  if(m&&structuredClock(m[1])&&structuredClock(m[2])&&m[1]<m[2]) addFixedHours(context,draft.event,m[1],m[2],[times[0].line]);
  else addWarning(context,'conditional_schedule_unsupported','warning',[addEvidence(context,times[0].line)],'operatingStartTime');
  const entry=rows.filter(r=>/進場|簽到|撤場/.test(r.value));
  if(entry.length) addWarning(context,'conditional_schedule_unsupported','warning',entry.map(r=>addEvidence(context,r.line)),'checkInTime');
  return [draft];
};
const tryCompactNotice = (context: ParserContext): EventDraft[] | null => {
  const rows=noticeRows(context);
  if(rows.length!==2||!/行前寶典|行前說明/.test(rows[0].value)) return null;
  const m=rows[1].value.match(/^時間\s*[:|]\s*(.+?)\s+(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/);
  if(!m||!structuredClock(m[2])||!structuredClock(m[3])||m[2]>=m[3]) return null;
  const dates=readRecentNoticeRange(context.referenceDate,m[1]);
  if(!dates.length) return null;
  const name=rows[0].value.replace(/\s*⇢\s*(?:行前寶典|行前說明)$/,'').trim();
  const draft=noticeDraft(context,name,rows[0].line,dates,[rows[1].line],true);
  addFixedHours(context,draft.event,m[2],m[3],[rows[1].line]);
  return [draft];
};
const tryBilingualNotice = (context: ParserContext): EventDraft[] | null => {
  const rows=noticeRows(context), title=rows.find(r=>/20\d{2}.*第二週行前通知/.test(r.value));
  const dates=rows.filter(r=>/^日期\s*(?:ᴅᴀᴛᴇ|Date)\s*\|/i.test(r.value)),hours=rows.filter(r=>/^時間\s*(?:ᴛɪᴍᴇ|Time)\s*\|/i.test(r.value)),places=rows.filter(r=>/^地點\s*(?:ᴘʟᴀᴄᴇ|Place)\s*\|/i.test(r.value));
  if(!title||dates.length!==1||hours.length!==1||places.length!==1) return null;
  const raw=dates[0].value.replace(/^日期\s*(?:ᴅᴀᴛᴇ|Date)\s*\|\s*/i,''),pieces=raw.split('、'),y=raw.match(/^(20\d{2})[/.]/)?.[1];
  if(!y||pieces.length!==2) return null;
  const ranges=pieces.map(part=>readNoticeRange(part,Number(y)));
  if(ranges.some(range=>!range.length)||(ranges[0].at(-1)??'')>=ranges[1][0]) return null;
  const h=hours[0].value.match(/\|\s*(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/),location=places[0].value.replace(/^地點\s*(?:ᴘʟᴀᴄᴇ|Place)\s*\|\s*/i,'');
  if(!h||!structuredClock(h[1])||!structuredClock(h[2])||h[1]>=h[2]||!location) return null;
  const draft=structuredEvent(context,0,title.value.replace(/\s*\|\s*第二週行前通知$/,''),[title.line],ranges[1],[title.line,dates[0].line],location,places[0].line);
  reviewOfferedDates(context,draft.event);
  addFixedHours(context,draft.event,h[1],h[2],[hours[0].line]);
  const deposits=rows.filter(r=>/^活動保證金\s*:/.test(r.value));
  if(deposits.length===1&&!rows.some(r=>/(?:部分|部份|僅限|餐飲|食品|餐車).{0,25}保證金/.test(r.value))){
    const m=deposits[0].value.match(/^活動保證金\s*:\s*報到時繳交([\d,]+)元[，,]簽退後退還。?$/);
    const amount=m?Number(m[1].replace(/,/g,'')):NaN;
    if(Number.isSafeInteger(amount)&&amount>=0) addCandidate<ParsedMoneyValue>(draft.event,'deposit','inferable',{amount,currency:'TWD',currencyStatus:'inferable',role:'deposit',unit:'per_event'},[addEvidence(context,deposits[0].line)],'explicit_deposit');
  }
  return [draft];
};
const tryShortAdmission = (context: ParserContext): EventDraft[] | null => {
  const rows=noticeRows(context),title=rows[0];
  if(!title) return null;
  const confirmed=title.value.match(/^(.{2,80}市集)入選通知$/);
  if(confirmed&&rows.some(r=>/以此信(?:件)?通知.{0,12}已入選/.test(r.value))){
    const matches=rows.filter(r=>/^已收到你的報名[，,]\s*日期為/.test(r.value));
    if(matches.length!==1) return null;
    const raw=matches[0].value.replace(/^已收到你的報名[，,]\s*日期為/,'').replace(/[。.]$/,'');
    const dates=readRecentNoticeRange(context.referenceDate,raw);
    if(!dates.length) return null;
    return [noticeDraft(context,confirmed[1],title.line,dates,[matches[0].line],true)];
  }
  const offered=title.value.match(/^【(?:入取|錄取|入選)通知】(.{2,80}市集)\s+(\d{1,2}[/.]\d{1,2}\s*-\s*(?:\d{1,2}[/.])?\d{1,2})\s+(.+)$/);
  if(!offered||!rows.some(r=>/回覆時告知.{0,30}參加的場次日期/.test(r.value))) return null;
  const dates=readRecentNoticeRange(context.referenceDate,offered[2]);
  if(!dates.length) return null;
  const draft=structuredEvent(context,0,offered[1],[title.line],dates,[title.line],offered[3],title.line,true);
  reviewOfferedDates(context,draft.event);
  return [draft];
};
const tryOfferedPriceMenu = (context: ParserContext): EventDraft[] | null => {
  const rows=noticeRows(context),title=rows[0];
  if(!title) return null;
  const heads=rows.filter(r=>/^活動日期\s*\|\s*Date$/i.test(r.value)),hourHeads=rows.filter(r=>/^活動時間\s*\|\s*Hours$/i.test(r.value));
  if(heads.length===1&&hourHeads.length===1&&rows.some(r=>/Choose 1, 2, or 3 days of participation/i.test(r.value))&&rows.some(r=>/^\|\s*Booth Type\s*\|/i.test(r.value))){
    const dateRow=rows[rows.indexOf(heads[0])+1],hourRow=rows[rows.indexOf(hourHeads[0])+1];
    if(!dateRow||!hourRow||!/^20\d{2}[/.]/.test(dateRow.value)) return null;
    const dates=readNoticeRange(dateRow.value,Number(context.referenceDate.slice(0,4)));
    if(!dates.length) return null;
    const draft=noticeDraft(context,title.value,title.line,dates,[heads[0].line,dateRow.line]);
    reviewOfferedDates(context,draft.event);
    const h=hourRow.value.match(/^(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})$/);
    if(h&&structuredClock(h[1])&&structuredClock(h[2])&&h[1]<h[2]) addFixedHours(context,draft.event,h[1],h[2],[hourRow.line]);
    return [draft];
  }
  const m=title.value.match(/^《((20\d{2})\s+[^》]+)》\s*(\d{1,2}[/.]\d{1,2}\s*-\s*(?:\d{1,2}[/.])?\d{1,2})(?:\s*\([^)]*\))?[，,]\s*([^，,]+)[，,]\s*免費入場。?$/);
  if(!m||rows.filter(r=>/(?:空地攤位|全配攤位).{0,30}NT\$\s*[\d,]+/.test(r.value)).length<2) return null;
  const dates=readNoticeRange(m[3],Number(m[2]));
  if(!dates.length) return null;
  const draft=structuredEvent(context,0,m[1],[title.line],dates,[title.line],m[4],title.line);
  reviewOfferedDates(context,draft.event);
  return [draft];
};

// Only an explicitly paid, fully itemized ledger can authorize booth cost.
// Order dates are not event dates, and equipment cost is not booth cost.
const tryPaidBoothLedger = (context: ParserContext): EventDraft[] | null => {
  const rows=noticeRows(context);
  if(!rows[0]||!/^【市集商城】付款狀態\s*:/.test(rows[0].value)) return null;
  // Recognized but incomplete/ambiguous ledgers must not fall back to heuristics.
  const blocked=(): EventDraft[] => {
    const event: ParsedMarketEvent = {id:'event-1',label:'待確認市集',candidateIds:[],candidates:[]};
    const ids=[addEvidence(context,rows[0].line)];
    addWarning(context,'fee_date_mapping_unknown','warning',ids,'boothCost');
    return [{event,name:null,location:null}];
  };
  if(rows.length<7||!/^【市集商城】付款狀態\s*:\s*已付款$/.test(rows[0].value)) return blocked();
  const heads=rows.filter(r=>/^(20\d{2})\s+(\d{1,2})月\s*\|\s*[^|]+攤位費用$/.test(r.value));
  const totals=rows.filter(r=>/^總計\s*NT\$\s*[\d,]+$/.test(r.value));
  if(heads.length!==1||totals.length!==1||rows.at(-1)!==totals[0]) return blocked();
  const h=heads[0].value.match(/^(20\d{2})\s+(\d{1,2})月\s*\|/);
  if(!h||rows.indexOf(heads[0])!==2||!/^訂單日期\s*:/.test(rows[1].value)) return blocked();
  const items=rows.slice(3,-1);
  const dates: string[]=[]; const evidence: SourceLine[]=[]; let booth=0,other=0;
  const amount=(s: string)=>/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(s)?Number(s.replace(/,/g,'')):NaN;
  for(let i=0;i<items.length;i++){
    const row=items[i];
    const selected=row.value.match(/^(?:週([日一二三四五六])\s+)?(\d{1,2})\/(\d{1,2})\s+.{1,30}攤位$/);
    if(selected){
      const price=items[i+1]?.value.match(/^1\s*[x×]\s*NT\$\s*([\d,]+)$/i);
      const date=dateKey(Number(h[1]),Number(selected[2]),Number(selected[3]));
      if(!price||!date||Number(selected[2])!==Number(h[2])||dates.includes(date)||!Number.isSafeInteger(amount(price[1]))) return blocked();
      if(selected[1]&&'日一二三四五六'[new Date(date).getUTCDay()]!==selected[1]) return blocked();
      dates.push(date);booth+=amount(price[1]);evidence.push(row.line,items[i+1].line);i++;
    }else{
      const extra=row.value.match(/^設備加租\s+1\s*[x×]\s*NT\$\s*([\d,]+)$/i);
      if(!extra||!Number.isSafeInteger(amount(extra[1]))) return blocked();
      other+=amount(extra[1]);evidence.push(row.line);
    }
  }
  if(!dates.length||dates.length>14||!Number.isSafeInteger(booth)||!Number.isSafeInteger(other)||!Number.isSafeInteger(booth+other)) return blocked();
  const draft=noticeDraft(context,null,heads[0].line,dates.sort(),[heads[0].line,...evidence]);
  const total=amount(totals[0].value.match(/NT\$\s*([\d,]+)/)?.[1]??'');
  const ids=[addEvidence(context,rows[0].line),addEvidence(context,heads[0].line),...evidence.map(line=>addEvidence(context,line)),addEvidence(context,totals[0].line)];
  if(Number.isSafeInteger(total)&&total===booth+other){
    addCandidate<ParsedMoneyValue>(draft.event,'boothCost','exact',{amount:booth,currency:'TWD',currencyStatus:'exact',role:'selected_booth_total',unit:'per_event',coversDates:dates},ids,'reconciled_selected_booth_items');
  }else addWarning(context,'fee_date_mapping_unknown','warning',ids,'boothCost');
  return [draft];
};

// A notice's title and independent body schedule are separate evidence.
// The following narrowly scoped paths never use logistical clocks as business hours.
const readNoticeHeadingDates = (context: ParserContext, raw: string): string[] => {
  const value=normalizeForMatch(raw).replace(/\s*([/.])\s*/g,'$1');
  const single=value.match(/^(?:(20\d{2})[/.])?(\d{1,2})[/.](\d{1,2})$/);
  if(single) {
    if(single[1]){
      const date=dateKey(Number(single[1]),Number(single[2]),Number(single[3]));
      return date?[date]:[];
    }
    const dateRange=single[2]+'/'+single[3]+'-'+single[3];
    return readRecentNoticeRange(context.referenceDate,dateRange);
  }
  return readRecentNoticeRange(context.referenceDate,value);
};
const tryCrossYearAdmission = (context: ParserContext): EventDraft[] | null => {
  const rows=phase3Rows(context),title=rows[0];
  if(!title||!rows.some(r=>/^收到本信件即代表錄取[。.]?$/.test(r.value))) return null;
  if(rows.some(r=>/未錄取|未完成報名|另行選擇日期|取消錄取/.test(r.value))) return null;
  const m=title.value.match(/^【錄取通知】\s*(\d{1,2}\s*[/.]\s*\d{1,2}\s*-\s*\d{1,2}\s*[/.]\s*\d{1,2})\s+(.{2,80}市集)\s*-\s*(.+)$/);
  if(!m) return null;
  const matches=rows.slice(1).filter(r=>/的場次$/.test(r.value));
  if(matches.length!==1) return null;
  const body=matches[0].value.match(/^(\d{1,2}\s*[/.]\s*\d{1,2}\s*-\s*\d{1,2}\s*[/.]\s*\d{1,2})\s+(.{2,80}市集)的場次$/);
  const dates=readNoticeHeadingDates(context,m[1]);
  if(!body||body[2]!==m[2]||!dates.length||JSON.stringify(dates)!==JSON.stringify(readNoticeHeadingDates(context,body[1]))) return null;
  return [structuredEvent(context,0,m[2],[title.line],dates,[title.line,matches[0].line],m[3],title.line,true)];
};
const tryHeaderBodyNotice = (context: ParserContext): EventDraft[] | null => {
  const rows=phase3Rows(context),title=rows[0];
  if(!title||!/行前通知/.test(title.value)) return null;
  const heading=title.value.match(/^(.{2,80}市集)\s*\|\s*(\d{1,2}[/.]\d{1,2})\s*▸\s*.+行前通知$/);
  const decorated=title.value.match(/^【(?:行前通知異動|[^】]*20\d{2}[^】]*)】\s*(\d{1,2}[/.]\d{1,2}\s*-\s*\d{1,2}[/.]\d{1,2})(?:\s*\([日一二三四五六]{2}\))?\s*(.*)$/);
  if(!heading&&!decorated) return null;
  const dateRows=rows.filter(r=>/^(?:活動|市集)?日期\s*[:|]/.test(r.value));
  const timeRows=rows.filter(r=>/^(?:活動|市集)?時間\s*[:|]/.test(r.value));
  if(dateRows.length!==1||timeRows.length!==1) return null;
  const body=dateRows[0].value.replace(/^(?:活動|市集)?日期\s*[:|]\s*/,'');
  const titleDates=readNoticeHeadingDates(context,heading?heading[2]:decorated![1]);
  const single=body.match(/^(20\d{2})[/.](\d{1,2})[/.](\d{1,2})\s*(?:(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\.?)?$/i);
  let dates=single?readNoticeHeadingDates(context,single[1]+'/'+single[2]+'/'+single[3]):readNoticeRange(body,Number(context.referenceDate.slice(0,4)));
  if(single&&single[4]&&dates.length&&['sun','mon','tue','wed','thu','fri','sat'][new Date(dates[0]).getUTCDay()]!==single[4].toLowerCase()) dates=[];
  const name=heading?heading[1]:null;
  if(!titleDates.length||!dates.length||JSON.stringify(titleDates)!==JSON.stringify(dates)){
    const event: ParsedMarketEvent={id:'event-1',label:name??'待確認市集',candidateIds:[],candidates:[]};
    if(name) addCandidate(event,'name','exact',name,[addEvidence(context,title.line)],'explicit_market_name');
    const ids=[addEvidence(context,title.line),addEvidence(context,dateRows[0].line)];
    addCandidate<ParsedDateValue>(event,'dates','conflict',{kind:'selected_dates',dates:[...new Set([...titleDates,...dates])].sort()},ids,'heading_body_date_conflict');
    addWarning(context,'core_conflict','blocking',ids,'dates');
    return [{event,name,location:null}];
  }
  // Only the decorated logistics document path is handled here when dates agree.
  if(!decorated) return null;
  const draft=noticeDraft(context,null,title.line,dates,[title.line,dateRows[0].line]);
  const time=timeRows[0].value.match(/^(?:活動|市集)?時間\s*[:|]\s*(\d{2}:\d{2})\s*[-~]\s*(\d{2}:\d{2})$/);
  if(time&&structuredClock(time[1])&&structuredClock(time[2])&&time[1]<time[2]&&!rows.some(r=>/營業時間有異動|營業時間另行通知/.test(r.value))) {
    addFixedHours(context,draft.event,time[1],time[2],[timeRows[0].line]);
  }else addWarning(context,'conditional_schedule_unsupported','warning',[addEvidence(context,timeRows[0].line)],'operatingStartTime');
  return [draft];
};
const tryProseNotice = (context: ParserContext): EventDraft[] | null => {
  const rows=phase3Rows(context),title=rows[0];
  if(!title||!/行前(?:通知|重要提醒)/.test(title.value)) return null;
  const prose=rows.filter(r=>/^活動即將於/.test(r.value));
  const m=prose.length===1?prose[0].value.match(/^活動即將於(\d{1,2}[/.]\d{1,2}\s*-\s*\d{1,2}[/.]\d{1,2})在([^，,。]{2,80})登場[，,]活動時間為每日\s*(\d{2}:\d{2})\s*[-~]\s*(\d{2}:\d{2})。?$/):null;
  const headline=title.value.match(/^【行前重要提醒】\s*(\d{1,2}[/.]\d{1,2}\s*-\s*\d{1,2}[/.]\d{1,2})\s*\|\s*(.+市集)$/);
  if(m&&headline){
    const dates=readNoticeHeadingDates(context,m[1]);
    if(!dates.length||JSON.stringify(dates)!==JSON.stringify(readNoticeHeadingDates(context,headline[1]))||!structuredClock(m[3])||!structuredClock(m[4])||m[3]>=m[4]) return null;
    const draft=structuredEvent(context,0,headline[2],[title.line],dates,[title.line,prose[0].line],m[2],prose[0].line,true);
    addFixedHours(context,draft.event,m[3],m[4],[prose[0].line]);
    return [draft];
  }
  // No actual date in this notice: preserve partial fields only.
  if(rows.some(r=>/\d{1,2}[/.月]\s*\d{1,2}/.test(r.value))) return null;
  const times=rows.filter(r=>/^市集時間\s*[:|]/.test(r.value)||/^活動時間由/.test(r.value));
  if(times.length!==1) return null;
  const h=times[0].value.match(/^市集時間\s*[:|]\s*(\d{2}:\d{2})\s*[-~]\s*(\d{2}:\d{2})\s*pm$/i);
  const am=times[0].value.match(/^活動時間由上午(\d{2}:\d{2})開始至下午(\d{2}:\d{2})[。.]?$/);
  const start=h?h[1]:am?am[1]:'',end=h?h[2]:am?am[2]:'';
  if(!structuredClock(start)||!structuredClock(end)||start>=end||(h&&Number(end.slice(0,2))<13)||(am&&(Number(start.slice(0,2))>=12||Number(end.slice(0,2))<13))) return null;
  const place=rows.filter(r=>/^地點\s*[:|]/.test(r.value));
  if(place.length>1) return null;
  const name=title.value.replace(/行前通知$/,'').replace(/^「|」$/g,'').trim();
  const event: ParsedMarketEvent={id:'event-1',label:name,candidateIds:[],candidates:[]};
  addCandidate(event,'name','exact',name,[addEvidence(context,title.line)],'explicit_market_name');
  const location=place[0]?.value.replace(/^地點\s*[:|]\s*/,'')??null;
  if(location) addCandidate(event,'location','exact',location,[addEvidence(context,place[0].line)],'explicit_event_location');
  addFixedHours(context,event,start,end,[times[0].line]);
  return [{event,name,location}];
};

// Administrative outcomes are scoped to a document's heading and explicit
// outcome statements, not generic cancellation/refund policy in a footer.
// Recognize explicitly labelled core fields in prose. Attachment-only setup
// details and deadlines cannot substitute for the operating schedule.
const tryExplicitProseCore = (context: ParserContext): EventDraft[] | null => {
  const rows=phase3Rows(context),title=rows[0];
  if(!title||!/行前通知/.test(title.value)) return null;
  const dates=rows.filter(r=>/^活動日期為\s*[:|]/.test(r.value));
  const hours=rows.filter(r=>/^活動時間為\s*[:|]?\s*\d/.test(r.value));
  const places=rows.filter(r=>/^活動地點\s*[:|]/.test(r.value));
  if(dates.length!==1||hours.length!==1||places.length!==1) return null;
  const raw=dates[0].value.replace(/^活動日期為\s*[:|]\s*/,'');
  if(!/^20\d{2}[/.]/.test(raw)) return null;
  const selected=readNoticeRange(raw,Number(context.referenceDate.slice(0,4)));
  const h=hours[0].value.match(/^活動時間為\s*[:|]?\s*(\d{2}:\d{2})\s*[-~]\s*(\d{2}:\d{2})$/);
  const location=places[0].line.text.trim().replace(/^活動地點\s*[：:｜|]\s*/,'');
  if(!selected.length||!h||!validNoticeHours(h[1],h[2])||!location) return null;
  const name=title.value.replace(/\s*\|\s*(?:品牌)?行前通知$/,'').trim();
  const draft=structuredEvent(context,0,name,[title.line],selected,[dates[0].line],location,places[0].line);
  addFixedHours(context,draft.event,h[1],h[2],[hours[0].line]);
  return [draft];
};

// An explicit instruction to choose attendance days makes all advertised
// dates review-only. Published price menus are not selected vendor costs.
const tryUnselectedWeekendNotice = (context: ParserContext): EventDraft[] | null => {
  const rows=phase3Rows(context),title=rows[0];
  if(!title||!/行前通知/.test(title.value)) return null;
  const selection=rows.filter(r=>/請依各品牌實際錄取場次參與|請依入選確認表選擇實際參加日/.test(r.value));
  if(selection.length!==1||rows.some(r=>/^(?:已選|實際出席|實際參加|入選日期|錄取日期|選擇日期)\s*[:|]\s*\d/.test(r.value))) return null;
  const hours=rows.filter(r=>/^(?:市集活動|活動|市集)?時間\s*[:|]/.test(r.value));
  if(hours.length!==1) return null;
  const h=hours[0].value.match(/^(?:市集活動|活動|市集)?時間\s*[:|]\s*(\d{2}:\d{2})\s*[-~]\s*(\d{2}:\d{2})$/);
  if(!h||!validNoticeHours(h[1],h[2])) return null;
  const dateRows=rows.filter(r=>/^日期\s*[:|]/.test(r.value));
  const heading=title.value.match(/^【行前通知】(.{2,80}市集)\(([^()]*)\)$/);
  let dates: string[]=[]; let dateSource: SourceLine[]=[];
  if(heading&&dateRows.length===0){
    const pieces=heading[2].split('&');
    if(pieces.length<2||pieces.length>4) return null;
    const ranges=pieces.map(piece=>readRecentNoticeRange(context.referenceDate,piece.trim()));
    if(ranges.some(range=>!range.length)) return null;
    dates=ranges.flat();dateSource=[title.line];
  }else if(dateRows.length===1){
    const raw=dateRows[0].value.replace(/^日期\s*[:|]\s*/,'');
    const pieces=raw.split(/、|\s+\/\s+/).map(s=>s.trim());
    if(pieces.length<2||pieces.length>14) return null;
    const values=pieces.map(piece=>{
      const m=piece.match(/^(\d{1,2})\/(\d{1,2})\(([日一二三四五六])\)$/);
      if(!m) return '';
      const ds=readRecentNoticeRange(context.referenceDate,m[1]+'/'+m[2]+'-'+m[2]+'('+m[3]+')');
      return ds.length===1?ds[0]:'';
    });
    if(values.some(value=>!value)) return null;
    dates=values;dateSource=[dateRows[0].line];
  }else return null;
  if(dates.length>14||new Set(dates).size!==dates.length) return null;
  const name=heading?heading[1]:title.value.replace(/\s*行前通知.*$/,'').trim();
  if(!name) return null;
  const draft=noticeDraft(context,name,title.line,dates.sort(),[...dateSource,selection[0].line],true);
  reviewOfferedDates(context,draft.event);
  const places=rows.filter(r=>/^地點\s*[:|]/.test(r.value));
  if(places.length===1){
    const location=places[0].line.text.trim().replace(/^地點\s*[：:｜|]\s*/,'');
    if(location){
      draft.location=location;
      addCandidate(draft.event,'location','exact',location,[addEvidence(context,places[0].line)],'explicit_event_location');
    }
  }
  addFixedHours(context,draft.event,h[1],h[2],[hours[0].line]);
  return [draft];
};

// A confirmed admission can provide dates while payment details remain
// external. Both occurrences must identify the same date range and venue.
const tryExternalPaymentAdmission = (context: ParserContext): EventDraft[] | null => {
  const rows=phase3Rows(context),title=rows[0];
  if(!title) return null;
  const m=title.value.match(/^〔\s*(\d{1,2}[/.]\d{1,2}\s*-\s*\d{1,2}[/.]\d{1,2})\s+([^〕]+?)\s*〕錄取繳款通知$/);
  if(!m||rows.some(r=>/未錄取|取消錄取|候補|另行選擇日期/.test(r.value))) return null;
  const confirms=rows.filter(r=>/提醒您有錄取〔/.test(r.value));
  if(confirms.length!==1) return null;
  const c=confirms[0].value.match(/^這裡是(.{2,80}市集)[，,]提醒您有錄取〔\s*(\d{1,2}[/.]\d{1,2}\s*-\s*\d{1,2}[/.]\d{1,2})\s+([^〕]+?)\s*〕[。.]?$/);
  if(!c||m[2].trim()!==c[3].trim()) return null;
  const dates=readRecentNoticeRange(context.referenceDate,m[1]);
  if(!dates.length||JSON.stringify(dates)!==JSON.stringify(readRecentNoticeRange(context.referenceDate,c[2]))) return null;
  return [structuredEvent(context,0,c[1],[confirms[0].line],dates,[title.line,confirms[0].line],m[2].trim(),title.line,true)];
};

const applyTimeCandidateSafety = (context: ParserContext, drafts: EventDraft[]): void => {
  const fields: MarketFormField[] = ['operatingStartTime','operatingEndTime','checkInTime','earlyEntryTime'];
  for (const { event } of drafts) {
    const usable = event.candidates.filter(c => fields.includes(c.field as MarketFormField)
      && c.applyPolicy === 'eligible');
    const read = (candidate: FieldCandidate<unknown>): string | undefined => {
      const value = candidate.value as ParsedTimeValue | null;
      return value?.kind === 'single' ? (candidate.field === 'operatingEndTime' ? value.end : value.start) : undefined;
    };
    const block = (candidates: FieldCandidate<unknown>[], reason: string) => {
      const ids = [...new Set(candidates.flatMap(c => c.evidenceIds))];
      for (const c of candidates) {
        c.status = 'unsupported'; c.applyPolicy = 'never'; c.reasonCode = reason;
        c.evidenceIds = [...new Set([...c.evidenceIds, ...ids])];
      }
      for (const field of new Set(candidates.map(c => c.field as MarketFormField))) {
        addWarning(context, 'core_conflict', 'blocking', ids, field);
      }
    };
    for (const field of fields) {
      const candidates = usable.filter(c => c.field === field);
      const values = candidates.map(read);
      if (values.some(v => !v || !structuredClock(v)) || new Set(values).size > 1) {
        block(candidates, 'invalid_or_conflicting_clock');
      }
    }
    const operating = usable.filter(c => c.field === 'operatingStartTime' || c.field === 'operatingEndTime');
    const start = operating.find(c => c.field === 'operatingStartTime');
    const end = operating.find(c => c.field === 'operatingEndTime');
    if (start && end) {
      const a = read(start), b = read(end);
      if (start.applyPolicy !== 'eligible' || end.applyPolicy !== 'eligible' || !a || !b || !validNoticeHours(a,b)) {
        block(operating, 'invalid_or_conflicting_operating_range');
      }
    }
  }
};

// Defend against malformed source amounts and unsafe JS numbers in every
// adapter without rewriting the original evidence or discarding price options.
const applyMoneyCandidateSafety = (context: ParserContext, drafts: EventDraft[]): void => {
  const fields: MarketFormField[] = ['boothCost','deposit','tableRental','chairRental','umbrellaRental'];
  const evidence = new Map(context.evidence.map(item => [item.id,item]));
  for (const { event } of drafts) {
    for (const candidate of event.candidates) {
      if (!fields.includes(candidate.field as MarketFormField) ||
        (candidate.applyPolicy !== 'eligible' && candidate.applyPolicy !== 'requires_option')) continue;
      const values = candidate.applyPolicy === 'requires_option'
        ? (candidate.options ?? []).map(option => option.value)
        : [candidate.value];
      const ids = [...new Set([...candidate.evidenceIds,...(candidate.options??[]).flatMap(option=>option.evidenceIds)])];
      const badValue = values.some(value => !value || typeof value !== 'object' || !('amount' in value) || !isSafeMoneyAmount(value.amount));
      const badSource = ids.some(id => {
        const item = evidence.get(id);
        return item?.source === 'input_text' && (hasMalformedYuanAmount(normalizeForMatch(item.text)) || hasMalformedPrefixedAmount(normalizeForMatch(item.text)));
      });
      if (badValue || badSource) {
        candidate.status = 'unsupported'; candidate.applyPolicy = 'never';
        candidate.reasonCode = 'malformed_or_unsafe_money_amount';
        addWarning(context,'unsupported_field','warning',ids,candidate.field as MarketFormField);
      }
    }
  }
};

// Phase 4: normalize decorative row prefixes without changing raw evidence.
const historicalNoticeRows = (context: ParserContext) => phase3Rows(context).map(r=>({
  line:r.line,value:r.value.replace(/^[🚩·▏]\s*/u,''),
}));
const tryInlineNoticeSchedule = (context: ParserContext): EventDraft[] | null => {
  const rows=historicalNoticeRows(context),title=rows[0];
  if(!title||!/行前事項$/.test(title.value)) return null;
  const heading=title.value.match(/^『請詳細閱讀』(.{2,80})\s*-\s*行前事項$/);
  if(!heading) return null;
  const times=rows.filter(r=>/^活動時間\s*[:|]/.test(r.value));
  const places=rows.filter(r=>/^活動地點\s*[:|]/.test(r.value));
  if(times.length!==1||places.length!==1||rows.some(r=>/^(?:活動|市集)?日期\s*[:|]/.test(r.value))) return null;
  const m=times[0].value.match(/^活動時間\s*[:|]\s*(\d{1,2}[/.]\d{1,2}\s*-\s*(?:\d{1,2}[/.])?\d{1,2})\s+(\d{2}:\d{2})\s*[-~]\s*(\d{2}:\d{2})$/);
  if(!m||!validNoticeHours(m[2],m[3])) return null;
  const dates=readRecentNoticeRange(context.referenceDate,m[1]);
  const location=places[0].value.replace(/^活動地點\s*[:|]\s*/,'');
  if(!dates.length||!location) return null;
  const draft=structuredEvent(context,0,heading[1].trim(),[title.line],dates,[times[0].line],location,places[0].line,true);
  addFixedHours(context,draft.event,m[2],m[3],[times[0].line]);
  return [draft];
};
const tryDottedDateNotice = (context: ParserContext): EventDraft[] | null => {
  const rows=historicalNoticeRows(context),title=rows[0];
  if(!title||!/行前通知$/.test(title.value)) return null;
  const dateRows=rows.filter(r=>/^日期\s*[:|]/.test(r.value));
  const times=rows.filter(r=>/^時間\s*[:|]/.test(r.value));
  const places=rows.filter(r=>/^活動地點\s*[:|]/.test(r.value));
  if(dateRows.length!==1||times.length!==1||places.length!==1) return null;
  const dates=readDotDayPair(context.referenceDate,dateRows[0].value.replace(/^日期\s*[:|]\s*/,''));
  const h=times[0].value.match(/^時間\s*[:|]\s*(\d{2}:\d{2})\s*[-~]\s*(\d{2}:\d{2})$/);
  const location=places[0].value.replace(/^活動地點\s*[:|]\s*/,'');
  const name=title.value.replace(/\s*行前通知$/,'').trim();
  if(!dates.length||!h||!validNoticeHours(h[1],h[2])||!location||!name) return null;
  const draft=structuredEvent(context,0,name,[title.line],dates,[dateRows[0].line],location,places[0].line,true);
  addFixedHours(context,draft.event,h[1],h[2],[times[0].line]);
  const check=rows.filter(r=>/^報到時間\s*[:|]/.test(r.value));
  const clock=check.length===1?check[0].value.match(/^報到時間\s*[:|]\s*(\d{2}:\d{2})$/):null;
  if(clock&&structuredClock(clock[1])&&clock[1]<=h[1]) addCandidate<ParsedTimeValue>(draft.event,'checkInTime','exact',{kind:'single',start:clock[1]},[addEvidence(context,check[0].line)],'explicit_check_in_time');
  return [draft];
};

// A dated notice may explicitly reaffirm the event, or give separate labelled
// start/end sentences. Do not use weather policies, refund amounts or check-in.
const tryDatedNoticeProse = (context: ParserContext): EventDraft[] | null => {
  const rows=historicalNoticeRows(context),title=rows[0];
  if(!title) return null;
  const h=title.value.match(/^【(.{2,80}?)(\d{1,2}[/.]\d{1,2}\s*-\s*(?:\d{1,2}[/.])?\d{1,2})行前通知】(市集照常舉辦[！!。]?)?$/);
  if(!h) return null;
  if(rows.slice(1).some(r=>/確定取消|決定取消|已取消|確定延期|改期至/.test(r.value))) return null;
  if(rows.some(r=>/^(?:活動|市集)?日期\s*[:|]/.test(r.value))) return null;
  const dates=readRecentNoticeRange(context.referenceDate,h[2]);
  if(!dates.length) return null;
  const name=h[1].trim();
  if(h[3]){
    if(rows.slice(1).some(r=>/^(?:活動|市集|營業)?時間\s*[:|]/.test(r.value))) return null;
    return [noticeDraft(context,name,title.line,dates,[title.line],true)];
  }
  const starts=rows.filter(r=>/表定活動於\d{2}:\d{2}開始/.test(r.value));
  const ends=rows.filter(r=>/市集活動於\d{2}:\d{2}結束/.test(r.value));
  const places=rows.filter(r=>/^\d+\.\s*市集地點是/.test(r.value));
  if(starts.length!==1||ends.length!==1||places.length!==1) return null;
  const a=starts[0].value.match(/表定活動於(\d{2}:\d{2})開始/);
  const z=ends[0].value.match(/市集活動於(\d{2}:\d{2})結束/);
  const location=places[0].value.replace(/^\d+\.\s*市集地點是/,'').replace(/[。.]$/,'');
  if(!a||!z||!validNoticeHours(a[1],z[1])||!location) return null;
  const draft=structuredEvent(context,0,name,[title.line],dates,[title.line],location,places[0].line,true);
  addFixedHours(context,draft.event,a[1],z[1],[starts[0].line,ends[0].line]);
  return [draft];
};

// Program entries are not a full schedule. Only a separately confirmed
// admission and explicit start sentence, corroborated by the program, apply.
const tryConfirmedProgramNotice = (context: ParserContext): EventDraft[] | null => {
  const rows=historicalNoticeRows(context),title=rows[0];
  if(!title) return null;
  const h=title.value.match(/^【重要行前通知-第[一二三四]則】(.{2,80}市集)$/);
  if(!h||rows.some(r=>/未錄取|取消錄取|尚未確認出席|改期至/.test(r.value))) return null;
  const admissions=rows.filter(r=>/^恭喜您錄取這周末/.test(r.value));
  const starts=rows.filter(r=>/^市集於下午\d{1,2}點開始/.test(r.value));
  const program=rows.filter(r=>/^市集活動流程$/.test(r.value));
  const places=rows.filter(r=>/^【市集地點】$/.test(r.value));
  if(admissions.length!==1||starts.length!==1||program.length!==1||places.length!==1) return null;
  const admission=admissions[0].value.match(/^恭喜您錄取這周末(\d{1,2}[/.]\d{1,2}\s*-\s*(?:\d{1,2}[/.])?\d{1,2})[。.]?$/);
  const hour=Number(starts[0].value.match(/^市集於下午(\d{1,2})點開始/)?.[1]);
  if(!admission||hour<1||hour>11||!Number.isInteger(hour)) return null;
  const dates=readRecentNoticeRange(context.referenceDate,admission[1]);
  const start=String(hour+12)+':00';
  const programStarts=rows.filter(r=>r.line.index>program[0].line.index&&r.line.index<places[0].line.index&&/^\d{2}:?\d{2}\s*市集開始[!！]*$/.test(r.value));
  if(programStarts.length!==1||programStarts[0].value.match(/^\d{2}:?\d{2}/)?.[0].replace(':','')!==start.replace(':','')) return null;
  const place=rows[rows.indexOf(places[0])+1];
  if(!dates.length||!place||!place.value||place.value.length>120||/[:：]|撤攤|報到/.test(place.value)) return null;
  const draft=structuredEvent(context,0,h[1],[title.line],dates,[admissions[0].line],place.value,place.line,true);
  addCandidate<ParsedTimeValue>(draft.event,'operatingStartTime','exact',{kind:'single',start},[addEvidence(context,starts[0].line),addEvidence(context,programStarts[0].line)],'explicit_operating_start');
  return [draft];
};

// An individual stall-type confirmation is independent of attendance.
// Only use corroborated schedule/attendance evidence; leave all pricing out.
const tryVendorRevisionNotice = (context: ParserContext): EventDraft[] | null => {
  const rows=historicalNoticeRows(context),title=rows[0];
  if(!title||!/行前通知$/.test(title.value)||!rows.some(r=>/實際(?:錄取)?攤型.{0,20}(?:個別通知|另行確認|確認單)/.test(r.value))) return null;
  const h=title.value.match(/^【(.{2,80}市集)】\s*(\d{1,2}[/.]\d{1,2}(?:\s*-\s*(?:\d{1,2}[/.])?\d{1,2})?)\s+.+行前通知$/);
  const places=rows.filter(r=>/^活動地點\s*[:|]/.test(r.value));
  if(!h||places.length!==1||rows.some(r=>/未錄取|取消錄取|確定取消|確定延期|^(?:活動|市集)?日期\s*[:|]/.test(r.value))) return null;
  const dates=readNoticeHeadingDates(context,h[2]);
  const location=places[0].value.replace(/^活動地點\s*[:|]\s*/,'');
  if(!dates.length||!location) return null;
  const confirmed=rows.filter(r=>/^收到此封訊息代表已入選/.test(r.value));
  if(confirmed.length===1){
    const m=confirmed[0].value.match(/^收到此封訊息代表已入選(\d{1,2}[/.]\d{1,2}\s*-\s*(?:\d{1,2}[/.])?\d{1,2})全部([二三四五六七八九十\d]+)天[。.]?$/);
    const counts: Record<string,number>={二:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10};
    if(!m||JSON.stringify(readNoticeHeadingDates(context,m[1]))!==JSON.stringify(dates)||(counts[m[2]]??Number(m[2]))!==dates.length) return null;
    return [structuredEvent(context,0,h[1],[title.line],dates,[title.line,confirmed[0].line],location,places[0].line,true)];
  }
  if(confirmed.length||!rows.some(r=>/攤費由\d+降至\d+元/.test(r.value))) return null;
  const schedules=rows.filter(r=>/^\d{1,2}\/\d{1,2}\s*\([日一二三四五六]\)_+/.test(r.value));
  if(schedules.length!==1) return null;
  const m=schedules[0].value.match(/^(\d{1,2})\/(\d{1,2})\s*\(([日一二三四五六])\)_+\s*(\d{2}:\d{2})\s*[-~]\s*(\d{2}:\d{2})$/);
  if(!m||dates.length!==1||!validNoticeHours(m[4],m[5])) return null;
  const checked=readRecentNoticeRange(context.referenceDate,m[1]+'/'+m[2]+'-'+m[2]+'('+m[3]+')');
  if(JSON.stringify(checked)!==JSON.stringify(dates)) return null;
  const draft=structuredEvent(context,0,h[1],[title.line],dates,[title.line,schedules[0].line],location,places[0].line,true);
  addFixedHours(context,draft.event,m[4],m[5],[schedules[0].line]);
  return [draft];
};

// Checked attendance, revised schedule and scoped notice sections. These
// adapters retain only the evidence they recognize, not incidental clocks.
const tryCheckedAttendanceWeeks = (context: ParserContext): EventDraft[] | null => {
  const rows=phase3Rows(context), title=rows[0];
  if(!title||!/^【錄取通知】/.test(title.value)) return null;
  const confirmed=rows.filter(r=>/您的品牌已正式入選/.test(r.value));
  const markers=rows.filter(r=>/您錄取的出攤週次如下/.test(r.value));
  if(confirmed.length!==1||markers.length!==1||rows.some(r=>/選取標記遺失|無勾選|取消錄取|尚未錄取/.test(r.value))) return null;
  const checked=rows.filter(r=>/^☑\uFE0F?\s*/u.test(r.value));
  if(!checked.length||checked.length>8||checked.some(r=>r.line.index<=markers[0].line.index)) return null;
  const groups=checked.map(r=>{
    const m=r.value.match(/^☑\uFE0F?\s*第[一二三四五六七八九十\d]+週\s*\|\s*(.+)$/u);
    return m?readRecentNoticeRange(context.referenceDate,m[1]):[];
  });
  const dates=groups.flat();
  if(groups.some(g=>!g.length)||dates.length>28||new Set(dates).size!==dates.length) return null;
  const name=title.value.replace(/^【錄取通知】\s*/,'').replace(/\s*\|\s*入選品牌通知信$/,'').trim();
  if(!name) return null;
  return [noticeDraft(context,name,title.line,dates.sort(),[confirmed[0].line,markers[0].line,...checked.map(r=>r.line)],true)];
};
const tryExplicitHourRevision = (context: ParserContext): EventDraft[] | null => {
  const rows=phase3Rows(context),title=rows[0];
  if(!title||!/營業時間調整公告/.test(title.value)) return null;
  const headings=rows.filter(r=>/^營業時間調整為\s*[:|]$/.test(r.value));
  const places=rows.filter(r=>/^活動地點\s*[:|]/.test(r.value));
  const h=title.value.match(/^『(.{2,80}市集)\s+(\d{1,2}[/.]\d{1,2}\s*-\s*(?:\d{1,2}[/.])?\d{1,2})\s+.+營業時間調整公告及設備提醒』$/);
  if(!h||headings.length!==1||places.length!==1||rows.some(r=>/取消活動|確定延期|另行公告新時間/.test(r.value))) return null;
  const schedule=rows[rows.indexOf(headings[0])+1];
  const m=schedule?.value.match(/^(\d{1,2}[/.]\d{1,2}\s*-\s*(?:\d{1,2}[/.])?\d{1,2})\s+([日一二三四五六]{2,7})\s+(\d{2}:\d{2})\s*[-~]\s*(\d{2}:\d{2})$/);
  if(!m||!validNoticeHours(m[3],m[4])) return null;
  const dates=readRecentNoticeRange(context.referenceDate,m[1]);
  const titleDates=readRecentNoticeRange(context.referenceDate,h[2]);
  const weekdays=dates.map(date=>'日一二三四五六'[new Date(date).getUTCDay()]).join('');
  if(!dates.length||weekdays!==m[2]||JSON.stringify(dates)!==JSON.stringify(titleDates)) return null;
  const location=places[0].value.replace(/^活動地點\s*[:|]\s*/,'');
  if(!location) return null;
  const draft=structuredEvent(context,0,h[1],[title.line],dates,[title.line,schedule.line],location,places[0].line,true);
  addFixedHours(context,draft.event,m[3],m[4],[headings[0].line,schedule.line]);
  return [draft];
};
const tryExplicitPeriodNotice = (context: ParserContext): EventDraft[] | null => {
  const rows=phase3Rows(context),title=rows[0];
  if(!title||!/市集行前通知$/.test(title.value)) return null;
  const dates=rows.filter(r=>/^活動日期\s*[:|]/.test(r.value));
  const places=rows.filter(r=>/^活動地點\s*[:|]/.test(r.value));
  const times=rows.filter(r=>/^活動時間由/.test(r.value));
  if(dates.length!==1||places.length!==1||times.length!==1) return null;
  const raw=dates[0].value.replace(/^活動日期\s*[:|]\s*/,'');
  if(!/^20\d{2}[/.]\d{1,2}[/.]\d{1,2}$/.test(raw)) return null;
  const selected=readNoticeHeadingDates(context,raw);
  const h=times[0].value.match(/^活動時間由下午(\d{2}:\d{2})開始至晚上(\d{2}:\d{2})(?:[，,]請勿遲到早退)?[。.]?$/);
  if(!h||!validNoticeHours(h[1],h[2])||Number(h[1].slice(0,2))<12||Number(h[1].slice(0,2))>=18||Number(h[2].slice(0,2))<18||!selected.length) return null;
  const location=places[0].value.replace(/^活動地點\s*[:|]\s*/,'');
  const name=title.value.replace(/行前通知$/,'');
  if(!location||!name) return null;
  const draft=structuredEvent(context,0,name,[title.line],selected,[dates[0].line],location,places[0].line);
  addFixedHours(context,draft.event,h[1],h[2],[times[0].line]);
  return [draft];
};
const trySubjectScheduleNotice = (context: ParserContext): EventDraft[] | null => {
  const rows=phase3Rows(context),title=rows[0];
  if(!title) return null;
  const h=title.value.match(/^(\d{1,2}[/.]\d{1,2}\s*-\s*(?:\d{1,2}[/.])?\d{1,2})\s*\|\s*(.{2,80})\s*\|\s*活動行前通知\s*\(\d{4}\)$/);
  if(!h||rows.some(r=>/^(?:活動|市集)?日期\s*[:|]/.test(r.value))) return null;
  const times=rows.filter(r=>/^本次的活動時間為/.test(r.value));
  const places=rows.filter(r=>/^活動地點\s*[:|]/.test(r.value));
  if(times.length!==1||places.length!==1) return null;
  const m=times[0].value.match(/^本次的活動時間為(\d{2}:\d{2})\s*[-~]\s*(\d{2}:\d{2})(?:[，,]請留意)?[。.]?$/);
  const dates=readRecentNoticeRange(context.referenceDate,h[1]);
  const location=places[0].value.replace(/^活動地點\s*[:|]\s*/,'');
  if(!m||!validNoticeHours(m[1],m[2])||!dates.length||!location) return null;
  const draft=structuredEvent(context,0,h[2].trim(),[title.line],dates,[title.line],location,places[0].line,true);
  addFixedHours(context,draft.event,m[1],m[2],[times[0].line]);
  return [draft];
};
const tryScopedCheckInNotice = (context: ParserContext): EventDraft[] | null => {
  const rows=phase3Rows(context),title=rows[0];
  if(!title) return null;
  const h=title.value.match(/^【(.{2,80}市集)】行前通知\s*\|\s*(\d{1,2}[/.]\d{1,2}\s*-\s*(?:\d{1,2}[/.])?\d{1,2})\s+.+$/);
  if(!h) return null;
  const boundaries=rows.filter(r=>/^⚠\uFE0F?\s*報到當日/.test(r.value));
  if(boundaries.length!==1) return null;
  const core=rows.slice(1,rows.indexOf(boundaries[0]));
  const dates=core.filter(r=>/^日期\s*[:|]/.test(r.value));
  const times=core.filter(r=>/^時間\s*[:|]/.test(r.value));
  const places=core.filter(r=>/^地點\s*[:|]/.test(r.value));
  if(dates.length!==1||times.length!==1||places.length!==1) return null;
  const selected=readRecentNoticeRange(context.referenceDate,dates[0].value.replace(/^日期\s*[:|]\s*/,''));
  const headingDates=readRecentNoticeRange(context.referenceDate,h[2]);
  const m=times[0].value.match(/^時間\s*[:|]\s*(\d{2}:\d{2})\s*[-~]\s*(\d{2}:\d{2})$/);
  const location=places[0].value.replace(/^地點\s*[:|]\s*/,'');
  if(!selected.length||JSON.stringify(selected)!==JSON.stringify(headingDates)||!m||!validNoticeHours(m[1],m[2])||!location) return null;
  const draft=structuredEvent(context,0,h[1],[title.line],selected,[title.line,dates[0].line],location,places[0].line,true);
  addFixedHours(context,draft.event,m[1],m[2],[times[0].line]);
  return [draft];
};
const tryDecorativeDateNotice = (context: ParserContext): EventDraft[] | null => {
  const rows=phase3Rows(context),title=rows[0];
  if(!title||!/行前說明$/.test(title.value)) return null;
  const schedule=rows.filter(r=>/^𓏹\s*爬行時間\s*[:|]/u.test(r.value));
  const places=rows.filter(r=>/^活動地點\s*[:|]/.test(r.value));
  if(schedule.length!==1||places.length!==1||!rows.some(r=>/未註明上午或下午|上午下午未註明/.test(r.value))) return null;
  const m=schedule[0].value.match(/^𓏹\s*爬行時間\s*[:|]\s*(.+?)\s+\d{1,2}:(?:oo|00)\s*→\s*\d{1,2}:(?:oo|00)$/iu);
  if(!m) return null;
  const dates=readDecoratedDaySequence(context.referenceDate,m[1]);
  const location=places[0].value.replace(/^活動地點\s*[:|]\s*/,'');
  const name=title.value.replace(/^🐌\s*/u,'').replace(/\s*⇢\s*行前說明$/,'').trim();
  if(!dates.length||!location||!name) return null;
  const draft=structuredEvent(context,0,name,[title.line],dates,[schedule[0].line],location,places[0].line,true);
  addWarning(context,'conditional_schedule_unsupported','warning',[addEvidence(context,schedule[0].line)],'operatingStartTime');
  return [draft];
};

// An explicit selected-order ledger takes precedence over generic price
// extraction, but only in a single-event document with a verified date set.
const applySelectedRegistration = (context: ParserContext, drafts: EventDraft[]): void => {
  const review=readRegistrationSelections(context.inputText);
  const hasSupportedSelection=review.selections.some(s=>['table','chair','umbrella'].includes(s.item));
  const dateCandidates=drafts.length===1?drafts[0].event.candidates.filter(c=>c.field==='dates'&&c.applyPolicy==='eligible'):[];
  const dateValue=dateCandidates.length===1?dateCandidates[0].value:null;
  const dates=dateValue&&typeof dateValue==='object'&&'kind' in dateValue&&dateValue.kind==='selected_dates'&&'dates' in dateValue&&Array.isArray(dateValue.dates)&&dateValue.dates.every((date):date is string=>typeof date==='string'&&isValidDateKey(date))?dateValue.dates:undefined;
  const ledger=linkRegistrationFees(context.inputText,dates?.length);
  const stallConflict=review.conflicts.includes('stall_type');
  if(!ledger.hasLedger&&!hasSupportedSelection&&!stallConflict) return;
  const supported=[['table','tableRental','tableFree'],['chair','chairRental','chairFree'],['umbrella','umbrellaRental','umbrellaFree']] as const;
  const moneyFields:MarketFormField[]=['boothCost','deposit','tableRental','chairRental','umbrellaRental'];
  const block=(event:ParsedMarketEvent,fields:readonly MarketFormField[],ids:string[],reason:string)=>{
    for(const c of event.candidates){
      if(!fields.some(f=>f===c.field)||(c.applyPolicy!=='eligible'&&c.applyPolicy!=='requires_option'))continue;
      c.status='unsupported';c.applyPolicy='never';c.reasonCode=reason;
      c.evidenceIds=[...new Set([...c.evidenceIds,...ids])];
    }
  };
  const allSelectionEvidence=review.selections.flatMap(s=>s.evidence);
  const ids=[...new Set([...ledger.evidence,...allSelectionEvidence].filter(l=>l.text.trim()).map(l=>addEvidence(context,l)))];
  const safeContext=drafts.length===1&&review.status==='confirmed'&&!review.missingMarks&&Boolean(dates?.length)
    && !/確定取消|已取消活動|取消錄取|尚待審核|確定延期/.test(normalizeForMatch(context.inputText));
  for(const {event} of drafts){
    if(ledger.hasLedger)block(event,moneyFields,ids,'selected_ledger_supersedes_generic_fee');
    if(stallConflict){
      const stallIds=review.selections.filter(s=>s.item==='stall_type').flatMap(s=>s.evidence.map(l=>addEvidence(context,l)));
      block(event,['boothCost','deposit'],stallIds,'stall_type_conflict');
    }
    for(const [item,rental,free] of supported){
      const choices=review.selections.filter(s=>s.item===item);
      if(choices.length||ledger.fees.some(f=>f.item===item))block(event,[rental,free],ids,'selected_equipment_supersedes_generic');
    }
    if(!safeContext||!dates)continue;
    if(ledger.hasLedger&&ledger.totalStatus==='matched'){
      for(const fee of ledger.fees){
        if(fee.state!=='verified'||!fee.field||!fee.calculation)continue;
        const evidenceIds=[...new Set([...fee.evidence,...ledger.evidence.filter(l=>/^(?:應繳總額|應付總額|總計)/.test(normalizeForMatch(l.text)))].map(l=>addEvidence(context,l)))];
        addCandidate<ParsedMoneyValue>(event,fee.field,'exact',{
          amount:fee.calculation.total,currency:'TWD',currencyStatus:'exact',
          role:fee.item==='booth'?'selected_booth_total':fee.item==='deposit'?'deposit':'equipment_total',
          unit:'per_event',coversDates:dates,
          ...(fee.calculation.unit==='per_item'||fee.calculation.unit==='per_item_day'?{quantity:fee.calculation.quantity}:{})
        },evidenceIds,'selected_registration_fee');
      }
    }
    for(const [item,,free] of supported){
      const choices=review.selections.filter(s=>s.item===item);
      if(!choices.length||review.conflicts.includes(item)||ledger.fees.some(f=>f.item===item))continue;
      const state=choices[0].state;
      if(state!=='included_free'&&state!=='self_provided')continue;
      if(ledger.hasLedger&&ledger.totalStatus!=='matched')continue;
      addCandidate<ParsedEquipmentValue>(event,free,'exact',{type:item,provision:state,coversDates:dates},
        choices.flatMap(s=>s.evidence.map(l=>addEvidence(context,l))),'selected_registration_equipment');
    }
  }
  if(ledger.hasLedger&&ledger.totalStatus!=='matched'&&ids.length)addWarning(context,'fee_date_mapping_unknown','warning',ids);
};

// Explicit single-event fact sheets can state total fees as NT$ before the
// amount with no trailing 元. Do not widen generic menu/ledger extraction.
const applyLabelledEventFees = (context:ParserContext,drafts:EventDraft[]):void=>{
  if(drafts.length!==1)return;
  const {event}=drafts[0];
  const rows=context.lines.map(line=>({line,value:normalizeForMatch(line.text)})).filter(r=>r.value);
  // Require an explicit labelled event identity/date/place and an eligible date set.
  if(![/^市集名稱\s*[:|]/,/^(?:活動|市集)日期\s*[:|]/,/^(?:活動|市集)地點\s*[:|]/].every(pattern=>rows.filter(r=>pattern.test(r.value)).length===1))return;
  if(!['name','location','dates'].every(field=>event.candidates.filter(c=>c.field===field&&c.applyPolicy==='eligible').length===1))return;
  const dates=selectedDates(event);
  if(!dates?.length)return;
  // Leave selections, orders, public menus, conditional attendance, revisions,
  // and quoted notices to their existing dedicated safety boundaries.
  if(rows.some(r=>/招募|可報名|報名內容|報名選項|報名表|訂單明細|加購明細|設備租借明細|價目表|尚未|尚待|未錄取|候補|取消|延期|更正|作廢|另行|依個別|以下為原信|原始通知|Forwarded message|應繳|應付|總計|攤型|攤位類型|可選|可租|(?:大攤|小攤|半攤|全攤)[:：]|☑|☐|□|✅/.test(r.value)))return;
  const patterns=[['boothCost',/攤位費|攤位租金|攤費/],['deposit',/保證金|押金/],['tableRental',/桌/],['chairRental',/椅/],['umbrellaRental',/傘/]] as const;
  const paired={tableRental:'tableFree',chairRental:'chairFree',umbrellaRental:'umbrellaFree'} as const;
  for(const [field,pattern] of patterns){
    const matches=rows.filter(r=>pattern.test(r.value));
    if(matches.length!==1)continue;
    const row=matches[0],parsed=readLabelledEventFee(row.value);
    if(!parsed||parsed.field!==field)continue;
    if(event.candidates.some(c=>c.field===field&&(c.applyPolicy==='eligible'||c.applyPolicy==='requires_option')))continue;
    if(field!=='boothCost'&&field!=='deposit'&&event.candidates.some(c=>c.field===paired[field]&&c.applyPolicy==='eligible'))continue;
    addCandidate<ParsedMoneyValue>(event,field,'exact',{amount:parsed.amount,currency:'TWD',currencyStatus:'exact',role:field==='boothCost'?'selected_booth_total':field==='deposit'?'deposit':'equipment_total',unit:'per_event',coversDates:[...dates]},[addEvidence(context,row.line)],'explicit_labelled_event_fee');
  }
};

// Full Google Forms receipt: keep published fees and equipment prices review-only.
const parseGoogleFormsReceipt=(context:ParserContext,receipt:NonNullable<ReturnType<typeof readNamedSessionReceipt>>):ParsedMarketDraft=>{
  const event:ParsedMarketEvent={id:'event-1',label:receipt.name,candidateIds:[],candidates:[]};
  const ids=(lines:SourceLine[])=>lines.map(line=>addEvidence(context,line));
  addCandidate(event,'name','exact',receipt.name,ids([receipt.title,receipt.head]),'receipt_market_name');
  addCandidate<ParsedDateValue>(event,'dates',receipt.selected?'exact':'unsupported',{kind:'selected_dates',dates:receipt.dates},ids([receipt.head,...receipt.dateEvidence]),receipt.selected?'receipt_requested_dates':'receipt_date_marks_missing');
  addCandidate(event,'location','exact',receipt.location,ids([receipt.place,...receipt.zoneEvidence]),receipt.selectedZone?'receipt_requested_zone':'receipt_common_venue');
  addCandidate<ParsedTimeValue>(event,'operatingStartTime','exact',{kind:'single',start:receipt.start},ids([receipt.time]),'receipt_uniform_start');
  addCandidate<ParsedTimeValue>(event,'operatingEndTime','unsupported',{kind:'per_date',entries:receipt.entries},ids([receipt.time]),'conditional_schedule_unsupported');
  addWarning(context,'conditional_schedule_unsupported','warning',ids([receipt.time]),'operatingEndTime');
  addWarning(context,'registration_submitted_not_admitted','info',ids([receipt.ack,...receipt.dateEvidence]));
  if(!receipt.selected)addWarning(context,'registration_marks_missing','warning',ids(receipt.dateEvidence),'dates');
  if(!receipt.selectedZone)addWarning(context,'registration_zone_unconfirmed','warning',ids([receipt.place,...receipt.zoneEvidence]),'location');
  for(const p of receipt.prices)addCandidate<ParsedMoneyValue & {detail:string}>(event,'boothCost','unsupported',{amount:p.daily,currency:'TWD',currencyStatus:'inferable',role:'published_booth_price',unit:'per_day',detail:p.zone+'；全檔期估算 '+p.total.toLocaleString('zh-TW')+' 元'},ids([...p.evidence,receipt.head]),'receipt_published_price');
  if(receipt.prices.length===2&&new Set(receipt.prices.map(p=>p.deposit)).size===1)addCandidate<ParsedMoneyValue>(event,'deposit','unsupported',{amount:receipt.prices[0].deposit,currency:'TWD',currencyStatus:'inferable',role:'deposit',unit:'per_event'},ids(receipt.prices.flatMap(p=>p.evidence)),'receipt_published_deposit');
  for(const e of receipt.equipment)addCandidate<ParsedMoneyValue & {detail:string}>(event,e.field,'unsupported',{amount:e.amount,currency:'TWD',currencyStatus:'inferable',role:'equipment_unit_price',unit:'per_item',detail:'每場次／單'+e.unit+'；數量請核對原表單'},ids(e.evidence),'receipt_rental_menu');
  if(receipt.equipment.length)addWarning(context,'registration_marks_missing','warning',ids(receipt.equipment.flatMap(e=>e.evidence)));
  return {schemaVersion:1,disposition:'single_candidate',readiness:determineReadiness('single_candidate',[event]),events:[event],evidence:context.evidence,warnings:context.warnings,ignoreSpans:context.ignoreSpans,sensitiveSpans:context.sensitiveSpans};
};

// Shared labelled-row grammar: identity, date, venue and uniform hours are
// independent. Administrative values remain review-only (no form field).
const tryLabelledFactSheet = (context: ParserContext): EventDraft[] | null => {
  const rows=readLabelledFactSheet(context.lines);
  if(!rows)return null;
  const name=rows.find(row=>row.key==='name')!;
  const event:ParsedMarketEvent={id:'event-1',label:name.value,candidateIds:[],candidates:[]};
  const byKey=(key:typeof name.key)=>rows.filter(row=>row.key===key);
  const ids=(items:typeof rows)=>items.map(row=>addEvidence(context,row.line));
  const conflict=(field:MarketFormField,items:typeof rows,reason:string)=>{
    const evidenceIds=ids(items);
    addCandidate(event,field,'conflict',null,evidenceIds,reason);
    addWarning(context,'core_conflict','blocking',evidenceIds,field);
  };
  addCandidate(event,'name','exact',name.value,ids([name]),'explicit_market_name');
  const places=byKey('location');
  const placeValues=new Set(places.map(row=>row.value));
  const location=placeValues.size===1?places[0].value:null;
  if(location)addCandidate(event,'location','exact',location,ids(places),'explicit_event_location');
  else conflict('location',places,'conflicting_labelled_locations');
  const dateRows=byKey('dates'),dateValues=dateRows.map(row=>readLabelledDateRange(row.value));
  const first=dateValues[0];
  if(!first||!dateValues.every(value=>JSON.stringify(value)===JSON.stringify(first))){
    conflict('dates',dateRows,'invalid_or_conflicting_labelled_dates');
  }else if(first.length>14){
    const candidate=addCandidate<ParsedDateValue>(event,'dates','exact',{kind:'continuous_range',start:first[0],end:first[first.length-1],dayCount:first.length},ids(dateRows),'explicit_event_dates');
    candidate.applyPolicy='requires_extra_confirmation';
    addWarning(context,'date_range_confirmation_required','warning',candidate.evidenceIds,'dates');
  }else{
    addCandidate<ParsedDateValue>(event,'dates','exact',{kind:'selected_dates',dates:first},ids(dateRows),'explicit_event_dates');
  }
  const hourRows=byKey('hours');
  if(hourRows.length){
    const values=hourRows.map(row=>readLabelledHours(row.value)),firstHours=values[0];
    if(firstHours&&values.every(value=>value?.start===firstHours.start&&value.end===firstHours.end)){
      addFixedHours(context,event,firstHours.start,firstHours.end,hourRows.map(row=>row.line));
    }else{
      const evidenceIds=ids(hourRows);
      addCandidate(event,'operatingStartTime','unsupported',null,evidenceIds,'invalid_or_conflicting_labelled_hours');
      addWarning(context,'conditional_schedule_unsupported','warning',evidenceIds,'operatingStartTime');
    }
  }
  for(const row of rows.filter(row=>['payment','deadline','registrationDeadline','registrationLink'].includes(row.key))){
    const evidenceIds=ids([row]);
    addCandidate(event,'warning_only','unsupported',row.label+'：'+row.value,evidenceIds,'administrative_information_review_only');
    addWarning(context,'unsupported_field','info',evidenceIds);
  }
  return [{event,name:name.value,location}];
};

const parseValidated = (request: ParseMarketTextRequest): ParsedMarketDraft => {
  const context: ParserContext = {
    inputText: request.inputText,
    referenceDate: request.referenceDate,
    lines: splitSourceLines(request.inputText),
    evidence: [],
    evidenceKeys: new Map(),
    warnings: [],
    ignoreSpans: [],
    sensitiveSpans: [],
  };
  recordAdministrativeAndSensitiveSpans(context);
  const receipt=readNamedSessionReceipt(context.lines);
  if(receipt)return parseGoogleFormsReceipt(context,receipt);

  if (classifyDocument(request.inputText, context) !== 'candidate_document') {
    return {
      schemaVersion: 1,
      disposition: 'reject',
      readiness: 'blocked',
      events: [],
      evidence: context.evidence,
      warnings: context.warnings,
      ignoreSpans: context.ignoreSpans,
      sensitiveSpans: context.sensitiveSpans,
    };
  }

  const registrationTable = tryParseRegistrationTable(context);
  const structured = registrationTable ? [registrationTable] : tryLabelledFactSheet(context) ?? tryCheckedAttendanceWeeks(context) ?? tryExplicitHourRevision(context) ?? tryExplicitPeriodNotice(context) ?? trySubjectScheduleNotice(context) ?? tryScopedCheckInNotice(context) ?? tryDecorativeDateNotice(context) ?? tryInlineNoticeSchedule(context) ?? tryDottedDateNotice(context) ?? tryDatedNoticeProse(context) ?? tryConfirmedProgramNotice(context) ?? tryVendorRevisionNotice(context) ?? tryExplicitProseCore(context) ?? tryUnselectedWeekendNotice(context) ?? tryExternalPaymentAdmission(context) ?? tryHeaderBodyNotice(context) ?? tryCrossYearAdmission(context) ?? tryProseNotice(context) ?? tryConflictingAdmissionDates(context) ?? tryWeekdayAdmission(context) ?? tryDecoratedDateBlocks(context) ?? tryNamedSessions(context) ?? tryFreeInvitation(context) ?? tryAttendanceReply(context) ?? tryMarketNewsletter(context) ?? tryRocEventSchedule(context) ?? tryReceiptSchedule(context) ?? tryLogisticsNotice(context) ?? tryCompactNotice(context) ?? tryBilingualNotice(context) ?? tryShortAdmission(context) ?? tryOfferedPriceMenu(context) ?? tryPaidBoothLedger(context);
  const parsedEvents = structured ?? mergeRepeatedEvents(
    findEventSegments(context.lines).map((segment, index) => parseEvent(context, segment, index)),
  );
  cleanPreEventNoticeName(context, parsedEvents);
  applyLabelledEventFees(context, parsedEvents);
  applySelectedRegistration(context, parsedEvents);
  applyDocumentSafety(context, parsedEvents);
  applyTimeCandidateSafety(context, parsedEvents);
  applyMoneyCandidateSafety(context, parsedEvents);
  const hasCoreCandidate = parsedEvents.some(({ event }) => event.candidates.some((candidate) => (
    candidate.field === 'name' || candidate.field === 'dates' || candidate.field === 'location'
  )));
  const correctionWithoutIdentity = /(?:更正為|保留).{0,20}\d{1,2}[/.月]\d{1,2}/.test(request.inputText)
    && !parsedEvents.some((event) => event.name);
  const equipmentOnly = /(租借設備|租借器材|申請用電)/.test(request.inputText) && !hasCoreCandidate;
  const onlyName = parsedEvents.length === 1
    && parsedEvents[0].event.candidates.filter((candidate) => ['name', 'dates', 'location'].includes(candidate.field)).every((candidate) => candidate.field === 'name');
  const administrativeOnly = onlyName && /(再次提醒|發票|繳費截止|匯款截止)/.test(request.inputText);
  const insufficient = correctionWithoutIdentity || !hasCoreCandidate || administrativeOnly;
  const events = correctionWithoutIdentity && !equipmentOnly
    ? []
    : parsedEvents.map(({ event }) => event);
  const disposition = insufficient
    ? 'insufficient'
    : events.length > 1
      ? 'event_selection_required'
      : 'single_candidate';
  if (disposition === 'event_selection_required') {
    const firstEvidenceId = events
      .flatMap((event) => event.candidates)
      .flatMap((candidate) => candidate.evidenceIds)[0];
    addWarning(context, 'event_selection_required', 'blocking', firstEvidenceId ? [firstEvidenceId] : []);
  }

  return {
    schemaVersion: 1,
    disposition,
    readiness: determineReadiness(disposition, events),
    events,
    evidence: context.evidence,
    warnings: context.warnings,
    ignoreSpans: context.ignoreSpans,
    sensitiveSpans: context.sensitiveSpans,
  };
};

export const parseMarketText = (request: ParseMarketTextRequest): ParseMarketTextResponse => {
  if (Array.from(request.inputText.trim()).length === 0) return { ok: false, error: { code: 'empty_input' } };
  const length=Array.from(request.inputText).length;
  if(length>60_000)return {ok:false,error:{code:'input_too_long'}};
  if (!isValidDateKey(request.referenceDate)) return { ok: false, error: { code: 'invalid_reference_date' } };
  try {
    if(length>MAX_INPUT_CODE_POINTS&&!readNamedSessionReceipt(splitSourceLines(request.inputText)))return {ok:false,error:{code:'input_too_long'}};
    return { ok: true, draft: parseValidated(request) };
  } catch {
    return { ok: false, error: { code: 'internal_error' } };
  }
};
