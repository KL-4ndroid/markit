import type { ParsedMoneyValue, ParsedEquipmentValue } from './types';

// Pure money and equipment lexical helpers; no evidence or application side effects.
export const parseAmount = (value: string): number | null => {
  const match = value.match(/([\d,]+)\s*元/);
  if (!match) return null;
  const amount = Number(match[1].replace(/,/g, ''));
  return Number.isFinite(amount) ? amount : null;
};

export const splitClauses = (value: string): string[] => value
  .replace(/(\d),(?=\d{3}\b)/g, '$1__THOUSANDS__')
  .split(/[；;,、。+]/)
  .map((part) => part.replace(/__THOUSANDS__/g, ',').trim())
  .filter(Boolean);

export const moneyUnit = (value: string): ParsedMoneyValue['unit'] => (
  /[／/]\s*(?:日|天)|每天|每日/.test(value)
    ? 'per_day'
    : /[／/]\s*(?:張|支|座|組|個|台)|每\s*(?:張|支|座|組|個|台)/.test(value)
      ? 'per_item'
      : /(?:整場|本次|本場|活動\s*\d*\s*天|\d+\s*日.*(?:攤位費|攤位租金))/.test(value)
        ? 'per_event'
        : 'unknown'
);

export const equipmentType = (value: string): ParsedEquipmentValue['type'] | null => {
  if (/(?:桌|table)/i.test(value)) return 'table';
  if (/(?:椅|chair)/i.test(value)) return 'chair';
  if (/(?:傘|陽傘|遮陽傘|umbrella|parasol)/i.test(value)) return 'umbrella';
  if (/(?:帳篷|歐帳|棚|tent)/i.test(value)) return 'tent';
  if (/(?:電力|供電|用電|插座|發電機|power)/i.test(value)) return 'power';
  return null;
};

export const equipmentQuantity = (value: string, type: ParsedEquipmentValue['type']): number | undefined => {
  const noun = type === 'table'
    ? '(?:長桌|桌子|桌)'
    : type === 'chair'
      ? '(?:折疊椅|塑膠椅|PE ?椅|椅子|椅)'
      : type === 'umbrella'
        ? '(?:遮陽傘|陽傘|傘)'
        : type === 'tent'
          ? '(?:帳篷|歐帳|棚)'
          : '(?:電力|供電|用電)';
  const match = value.match(new RegExp(`${noun}\\s*([0-9]+|一|兩|二|三|四)\\s*(?:張|支|座|頂|組|台)`, 'i'))
    ?? value.match(new RegExp(`(一|兩|二|三|四)\\s*${noun}`, 'i'));
  if (!match) return undefined;
  const chinese: Record<string, number> = { 一: 1, 兩: 2, 二: 2, 三: 3, 四: 4 };
  return chinese[match[1]] ?? Number(match[1]);
};

export const currencyFor = (documentText: string, value: string): Pick<ParsedMoneyValue, 'currency' | 'currencyStatus'> => {
  if (/\b(?:USD|EUR|JPY|HKD|CNY|RMB|GBP|KRW|SGD|AUD|CAD)\b|US\$|HK\$|人民幣|港幣|日圓|美元|歐元/i.test(value)) return { currency: null, currencyStatus: 'unknown' };
  if (/(?:新[台臺]幣|NTD|TWD|NT\$)/i.test(value)) return { currency: 'TWD', currencyStatus: 'exact' };
  if (/(?:台北|新北|桃園|新竹|台中|彰化|嘉義|台南|高雄|屏東|宜蘭|花蓮|台東|澎湖|金門|連江|大港開唱|駁二|松山文創|衛武營|南紡|愛河|新光三越)/.test(documentText)) {
    return { currency: 'TWD', currencyStatus: 'inferable' };
  }
  return { currency: null, currencyStatus: 'unknown' };
};

// Integer TWD amounts only. Never round or reinterpret malformed text.
export const isSafeMoneyAmount = (amount: unknown): amount is number =>
  typeof amount === 'number' && Number.isSafeInteger(amount) && amount >= 0;

export const readUnsignedAmount = (token: string): number | null => {
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)$/.test(token)) return null;
  const amount = Number(token.replace(/,/g, ''));
  return isSafeMoneyAmount(amount) ? amount : null;
};

// Check the entire amount token in source evidence before a partial capture
// can be promoted. A range/negative/decimal or invalid grouping needs review.
// A plus sign is commonly a component separator, not a negative value.
export const hasMalformedYuanAmount = (value: string): boolean =>
  Array.from(value.matchAll(/(?:負\s*|-\s*)?\d[\d,]*(?:\.\d+)?\s*元/g))
    .some(match => readUnsignedAmount(match[0].replace(/\s*元$/, '').trim()) === null);

// Explicit currency tokens do not need a city name as corroboration.
// A malformed prefixed amount must not be recovered as a partial number.
export const hasMalformedPrefixedAmount = (value: string): boolean =>
  Array.from(value.matchAll(/(?:NT\$|TWD|NTD|新[台臺]幣)\s*([+-]?\s*\d[\d,]*(?:\.\d+)?)/gi))
    .some(match=>readUnsignedAmount(match[1].trim())===null);

export const readExplicitTwdBoothFee = (value: string): number | null => {
  if (/^主辦確認本品牌攤位免費[，,]無須繳交攤位費[。.]?$/.test(value)) return 0;
  const m=value.match(/^(?:已確認)?攤位費(?:用)?(?:合計|總額)?\s*[:|]?\s*(?:NT\$|TWD|NTD|新[台臺]幣)\s*([\d,]+)\s*元?[。.]?$/i);
  return m?readUnsignedAmount(m[1]):null;
};
