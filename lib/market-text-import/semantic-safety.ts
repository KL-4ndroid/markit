import { dateKey, readRecentNoticeRange } from './date-grammar';
import { phase3Rows, type SourceLine } from './document-grammar';
import type { MarketFormField } from './types';

type Document = { lines: SourceLine[]; referenceDate: string };
type Row = { line: SourceLine; value: string };
type Finding = { fields: MarketFormField[]; lines: SourceLine[]; reason: string; singleEventOnly: boolean };
const schedule: MarketFormField[] = ['dates','operatingStartTime','operatingEndTime'];
const fees: MarketFormField[] = ['boothCost','deposit','tableRental','chairRental','umbrellaRental'];

// Newer cancellation takes priority over a quoted original. A refund
// policy or weather contingency is not itself a cancellation.
export const isConfirmedCancellation = (lines: SourceLine[]): boolean => {
  const rows=phase3Rows({lines}), title=rows[0]?.value??'';
  const quote=rows.findIndex(r=>/^[-=]+\s*(?:以下為原信|原始通知|原信)\s*[-=]+$/.test(r.value));
  const current=rows.slice(1,quote<0?undefined:quote).map(r=>r.value).join('\n');
  if (/取消通知作廢|恢復舉辦|改為正常舉辦/.test(current)) return false;
  return /(?:取消(?:\d{1,2}[/.]\d{1,2})?場次通知|取消通知|市集已取消)/.test(title)
    && /(?:均確定取消|本次活動確定取消|市集確定取消|已取消.{0,25}照常.{0,30}請勿把本通知當成新活動)/.test(current);
};

// Retain original lines as evidence. Local conflicts do not apply across
// independent events in a multi-event document.
export const findSemanticSafetyIssues = (context: Document): Finding[] => {
  const rows=phase3Rows(context), title=rows[0]?.value??'';
  const findings: Finding[]=[];
  const emit=(fields: MarketFormField[], evidence: Row[], reason: string, singleEventOnly=true) => {
    if(evidence.length) findings.push({fields,lines:evidence.map(r=>r.line),reason,singleEventOnly});
  };
  const body=rows.slice(1);
  const quote=body.findIndex(r=>/^[-=]+\s*(?:以下為原信|原始通知|原信)\s*[-=]+$/.test(r.value));
  const current=quote<0?body:body.slice(0,quote);
  const confirmed=current.some(r=>/^(?:您已錄取|您的品牌已正式入選|收到此封訊息代表已入選|候補已正式轉正|已錄取本次)/.test(r.value));
  const pending=current.filter(r=>/報名不代表入選|(?:填單完成|填寫)不代表錄取|尚待錄取|尚待審核|待錄取後再填寫|尚未報名|尚未申請/.test(r.value));
  if(/報名表|攤位報名|活動招募/.test(title)&&!confirmed) emit(['dates',...fees],pending,'attendance_not_confirmed',false);
  emit(['dates',...fees],current.filter(r=>/候補尚未轉正/.test(r.value)),'waitlist_not_confirmed',false);
  emit(['dates',...fees],current.filter(r=>/日期與天數不一致|錄取天數與日期不一致/.test(r.value)),'selected_day_count_conflict');
  emit([...schedule,...fees],current.filter(r=>/請勿把本通知當成新活動/.test(r.value)),'not_a_new_activity');
  const stallUnconfirmed=current.filter(r=>/實際(?:錄取)?攤型(?:尚)?未確認/.test(r.value));
  if(stallUnconfirmed.length){
    emit(fees,stallUnconfirmed,'stall_type_not_confirmed');
    const vendorClocks=current.filter(r=>/(?:餐車|一般攤商|文創攤商)(?:進場|報到)時間/.test(r.value));
    if(vendorClocks.length) emit(['earlyEntryTime','checkInTime'],[...stallUnconfirmed,...vendorClocks],'vendor_arrival_not_confirmed');
  }
  emit(['operatingStartTime','operatingEndTime'],current.filter(r=>/未註明上午或下午|上午下午未註明/.test(r.value)),'ambiguous_meridiem');
  const labeledDates=current.filter(r=>/^(?:活動|市集)日期\s*[:|]/.test(r.value));
  const wrongWeekday=labeledDates.filter(r=>Array.from(r.value.matchAll(/(20\d{2})[/.](\d{1,2})[/.](\d{1,2})\s*\(([日一二三四五六])\)/g)).some(m=>{
    const key=dateKey(Number(m[1]),Number(m[2]),Number(m[3]));
    return !key||'日一二三四五六'[new Date(key).getUTCDay()]!==m[4];
  }));
  emit(['dates'],wrongWeekday,'explicit_weekday_mismatch');
  const heading=title.match(/^.{2,80}市集\s+(\d{1,2}[/.]\d{1,2}\s*-\s*(?:\d{1,2}[/.])?\d{1,2})\s+行前通知$/);
  if(heading&&labeledDates.length===1&&!current.some(r=>/更正|改期|已作廢/.test(r.value))){
    const first=readRecentNoticeRange(context.referenceDate,heading[1]);
    const second=readRecentNoticeRange(context.referenceDate,labeledDates[0].value.replace(/^(?:活動|市集)日期\s*[:|]\s*/,''));
    if(first.length&&second.length&&JSON.stringify(first)!==JSON.stringify(second)) emit(schedule,[rows[0],labeledDates[0]],'heading_body_date_conflict');
  }
  const places=current.filter(r=>/^(?:活動|市集)地點\s*[:|]/.test(r.value));
  const pendingPlace=current.filter(r=>/兩地尚待主辦確認|活動地點尚未確認|新場地未定/.test(r.value));
  const oldPlace=current.filter(r=>/^原(?:活動|市集)地點\s*[:|].*已作廢/.test(r.value));
  if(pendingPlace.length&&(oldPlace.length||new Set(places.map(r=>r.value.replace(/^(?:活動|市集)地點\s*[:|]\s*/,''))).size>1)){
    emit(['location'],[...places,...oldPlace,...pendingPlace],'venue_not_confirmed');
  }
  return findings;
};
