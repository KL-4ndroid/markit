import { normalizeForMatch } from './date-grammar';
import { readUnsignedAmount, isSafeMoneyAmount } from './money-grammar';

// Pure ledger grammar. Input must be an isolated line-item value.
export type SelectedFeeUnit = 'per_event' | 'per_day' | 'per_item' | 'per_item_day';
export interface SelectedFeeCalculation {
  unit: SelectedFeeUnit;
  unitPrice: number;
  quantity: number;
  days: number;
  total: number;
}
export type FeeReview =
  | { state: 'verified'; calculation: SelectedFeeCalculation }
  | { state: 'review'; reason: string };

export const readSelectedFee = (raw: string, selectedDays?: number): FeeReview => {
  const value=normalizeForMatch(raw);
  if(!/^(?:NT\$|TWD|NTD|新[台臺]幣)\s*/i.test(value)) return {state:'review',reason:'unknown_currency'};
  const m=value.match(/^(?:NT\$|TWD|NTD|新[台臺]幣)\s*([\d,]+)(?:\s*元)?(?:\s*(\/(?:場|次|日|天|張|支|頂|組|台)(?:\/(?:場|日|天))?))?(?:\s*[×xX*]\s*(\d+)\s*(張|支|頂|組|台|日|天))?(?:\s*[×xX*]\s*(\d+)\s*(日|天))?(?:\s*[,，]?\s*(?:合計|小計)\s*[:：]?\s*(?:NT\$|TWD|NTD|新[台臺]幣)?\s*([\d,]+)\s*元?)?$/i);
  if(!m) return {state:'review',reason:'unsupported_format'};
  const unitPrice=readUnsignedAmount(m[1]);
  if(unitPrice===null) return {state:'review',reason:'invalid_amount'};
  const label=m[2]??'';
  if(label && !/^\/(?:場|次|日|天|(?:張|支|頂|組|台)(?:\/(?:場|日|天))?)$/.test(label)) return {state:'review',reason:'unsupported_format'};
  const perItem=/\/(?:張|支|頂|組|台)/.test(label);
  const perDay=/\/(?:日|天)/.test(label);
  const unit:SelectedFeeUnit=perItem?(perDay?'per_item_day':'per_item'):perDay?'per_day':'per_event';
  const first=Number(m[3]??1),second=Number(m[5]??1);
  if(!isSafeMoneyAmount(first)||!isSafeMoneyAmount(second)||first<1||second<1||first>1000||second>31) return {state:'review',reason:'invalid_amount'};
  if(perItem&&(!m[3]||!/^(?:張|支|頂|組|台)$/.test(m[4])||!label.startsWith('/'+m[4]))) return {state:'review',reason:'unsupported_format'};
  if(!perItem&&m[3]&&!/^(?:日|天)$/.test(m[4])) return {state:'review',reason:'unsupported_format'};
  if((!perDay&&(!perItem&&m[3]||m[5]))||(perDay&&!perItem&&m[5])) return {state:'review',reason:'unsupported_format'};
  const quantity=perItem?first:1;
  const days=perDay?(perItem?(m[5]?second:undefined):(m[3]?first:undefined)):1;
  if(days===undefined||(perDay&&(!Number.isSafeInteger(selectedDays)||selectedDays!==days))) return {state:'review',reason:'missing_or_conflicting_days'};
  const total=unitPrice*quantity*days;
  if(!isSafeMoneyAmount(total)) return {state:'review',reason:'invalid_amount'};
  if(m[7]&&readUnsignedAmount(m[7])!==total) return {state:'review',reason:'arithmetic_conflict'};
  return {state:'verified',calculation:{unit,unitPrice,quantity,days,total}};
};

export const reconcileSelectedFees = (amounts: readonly number[], declaredTotal: number): boolean => {
  if(!amounts.length||!amounts.every(isSafeMoneyAmount)||!isSafeMoneyAmount(declaredTotal)) return false;
  const total=amounts.reduce((a,b)=>a+b,0);
  return isSafeMoneyAmount(total)&&total===declaredTotal;
};
