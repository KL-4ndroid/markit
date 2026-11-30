import { normalizeForMatch } from './date-grammar';
import { splitSourceLines, type SourceLine } from './document-grammar';

export type RegistrationStatus = 'confirmed' | 'submitted' | 'pending' | 'unknown';
export type SelectionState = 'selected' | 'not_selected' | 'self_provided' | 'included_free' | 'unknown';
export type RegistrationItem = 'table' | 'chair' | 'umbrella' | 'tablecloth' | 'tent' | 'power' | 'lighting' | 'stall_type' | 'other';
export interface RegistrationSelection {
  item: RegistrationItem;
  state: SelectionState;
  label: string;
  answer?: string;
  evidence: SourceLine[];
}
export interface RegistrationSelectionReview {
  status: RegistrationStatus;
  selections: RegistrationSelection[];
  conflicts: RegistrationItem[];
  missingMarks: boolean;
}

const ITEM = '(?:桌布|會議長桌|長桌|桌子|桌|折疊椅|塑膠椅|椅子|椅|遮陽傘|陽傘|傘|帳篷|歐帳|電力|用電|插座|照明|燈具|攤位類型|攤型|便當)';
const itemFor = (label: string): RegistrationItem => {
  if (/^(?:攤位類型|攤型)/.test(label)) return 'stall_type';
  if (/桌布/.test(label)) return 'tablecloth';
  if (/桌/.test(label)) return 'table';
  if (/椅/.test(label)) return 'chair';
  if (/傘/.test(label)) return 'umbrella';
  if (/帳篷|歐帳/.test(label)) return 'tent';
  if (/電力|用電|插座/.test(label)) return 'power';
  if (/照明|燈具/.test(label)) return 'lighting';
  return 'other';
};
export const startsSection = (value: string): boolean =>
  /^(?:#{1,6}\s*)?(?:報名內容|報名選項|已選報名項目|設備租借選項|設備租借明細|加購明細|已選設備|訂單明細)\s*[:|]?$/.test(value);
export const endsSection = (value: string): boolean =>
  /^(?:#{1,6}\s*)?(?:發票資訊|付款資訊|匯款資訊|聯絡資訊|個人資料|品牌資料|活動資訊|市集資訊|注意事項|隱私聲明|招募資訊|公開價目表|總計|應繳總額)(?:\s*[:|].*)?$/.test(value)
  || /^#{1,6}\s/.test(value);
export const quoteBoundary = (value: string): boolean =>
  /^(?:[-=]+\s*(?:以下為原信|原始通知|原信)\s*[-=]+|[-=]+\s*Forwarded message\s*[-=]+)$/i.test(value);

const readState = (value: string): SelectionState => {
  if (/^(?:是|有|需要|租借|已選|已勾選|已租借|yes)$/i.test(value)) return 'selected';
  if (/^(?:否|無|不需要|不租|不租借|未選|未勾選|no)$/i.test(value)) return 'not_selected';
  if (/^(?:自備|自行準備|自行攜帶)$/.test(value)) return 'self_provided';
  if (/^(?:主辦免費提供|免費提供)$/.test(value)) return 'included_free';
  return 'unknown';
};

// Recognize only a bounded answer row, not any mention of an item. Raw
// source coordinates remain intact after NFKC and Markdown normalization.
const readRow = (value: string): { label: string; state: SelectionState; answer?: string } | null => {
  const checkbox = value.match(/^[-*]?\s*(☑\uFE0F?|✅\uFE0F?|✓|\[x\]|☐\uFE0F?|□|\[ \])\s*(.+)$/iu);
  if (checkbox) {
    const raw=checkbox[2].trim();
    const prefix=raw.match(/^(?:額外)?(不租借|不需要|不租|自行準備|自行攜帶|自備|主辦免費提供|免費提供|租借|加租|加購|需要)\s*/);
    const label=prefix?raw.slice(prefix[0].length):raw;
    if (!new RegExp('^'+ITEM+'(?:\\s|$|[:|（(]|\\d|[一兩二三四五六七八九十])').test(label)) return null;
    const unchecked=/^(?:☐|□|\[ \])/.test(checkbox[1]);
    if(unchecked) return {label,state:prefix&&/不租|不需要|自備|自行|免費/.test(prefix[1])?'unknown':'not_selected'};
    if(prefix&&/不租|不需要/.test(prefix[1])) return {label,state:'not_selected'};
    if(prefix&&/自備|自行/.test(prefix[1])) return {label,state:'self_provided'};
    if(prefix&&/免費/.test(prefix[1])) return {label,state:'included_free'};
    if(/不租|不需要|未選|尚未|自備|自行準備/.test(label)) return {label,state:'unknown'};
    const stall=label.match(/^(?:攤位類型|攤型)\s*[:|]\s*(大攤|小攤|半攤|全攤|傘攤|一般傘攤|帳篷攤|餐車攤|一般攤)$/);
    if(itemFor(label)==='stall_type'&&!stall) return {label,state:'unknown'};
    return {label,state:'selected',...(stall?{answer:stall[1]}:{})};
  }
  const cells = value.match(/^\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|$/);
  const qa = cells ? [cells[1],cells[2]] : (() => {
    const m=value.match(/^([^:|]+?)\s*[:|]\s*(.*)$/);
    return m?[m[1],m[2]]:null;
  })();
  if (qa) {
    const key=qa[0].trim(),answer=qa[1].trim();
    if (/^(?:攤位類型|攤型)$/.test(key)) {
      return /^(?:大攤|小攤|半攤|全攤|傘攤|一般傘攤|帳篷攤|餐車攤|一般攤)$/.test(answer)?{label:key,state:'selected',answer}:{label:key,state:'unknown'};
    }
    const q=key.match(new RegExp('^(?:是否)?(?:需要|租借|加租|加購)?\\s*('+ITEM+')\\s*(?:是否租借|是否需要|租借|加購|需求)?$'));
    if(q) return {label:q[1],state:readState(answer)};
  }
  const explicit=value.match(new RegExp('^(已選|已勾選|已租借|已加租|未選|未勾選|不租借|自行準備|自備|主辦免費提供)\\s*('+ITEM+')(?:\\s*[一兩二三四五六七八九十\\d]+\\s*(?:張|支|座|頂|組|台|份))?\\s*[。.]?$'));
  if(explicit){
    const states: Record<string,SelectionState>={'已選':'selected','已勾選':'selected','已租借':'selected','已加租':'selected','未選':'not_selected','未勾選':'not_selected','不租借':'not_selected','自行準備':'self_provided','自備':'self_provided','主辦免費提供':'included_free'};
    return {label:explicit[2],state:states[explicit[1]]};
  }
  return null;
};

export const readRegistrationSelections = (inputText: string): RegistrationSelectionReview => {
  const rows=splitSourceLines(inputText).map(line=>({line,value:normalizeForMatch(line.text).replace(/\*\*/g,'')}));
  const boundary=rows.findIndex(r=>quoteBoundary(r.value));
  const current=boundary<0?rows:rows.slice(0,boundary);
  const text=current.map(r=>r.value).join('\n');
  const negative=/(?:尚未錄取|尚待錄取|尚待審核|候補尚未轉正|未錄取|取消錄取|報名已取消|報名不代表錄取|填寫不代表錄取)/.test(text);
  const confirmed=current.some(r=>/^(?:您已錄取|您的品牌已正式入選|收到此封訊息代表已入選|候補已正式轉正|已確認錄取|已錄取本次)/.test(r.value));
  const submitted=current.some(r=>/^(?:已收到您的報名資訊|已提交報名|報名成功通知|報名回函)/.test(r.value));
  const status:RegistrationStatus=negative?'pending':confirmed?'confirmed':submitted?'submitted':'unknown';
  const missingMarks=/(?:無標色|無勾選記號|選取標記遺失|勾選標記遺失|遺失勾選)/.test(text);
  const selections: RegistrationSelection[]=[];
  let inSection=false;
  let inLedger=false;
  for(const {line,value} of current){
    if(startsSection(value)){
      inSection=true;
      inLedger=/^(?:#{1,6}\s*)?(?:設備租借明細|加購明細|訂單明細)\s*[:|]?$/.test(value);
      continue;
    }
    if(endsSection(value)){inSection=false;inLedger=false;continue;}
    if(!inSection||!value) continue;
    // Ledger price rows are not selection answers, even if the item name
    // is written without a fee suffix. Selection evidence is separate.
    if(inLedger)continue;
    const answer=readRow(value);
    if(!answer) continue;
    selections.push({item:itemFor(answer.label),state:missingMarks?'unknown':answer.state,label:answer.label,...(!missingMarks&&answer.answer?{answer:answer.answer}:{}),evidence:[line]});
  }
  const conflicts:RegistrationItem[]=[];
  for(const item of new Set(selections.map(s=>s.item))){
    const states=new Set(selections.filter(s=>s.item===item).map(s=>s.state));
    const answers=new Set(selections.filter(s=>s.item===item&&s.answer).map(s=>s.answer));
    if(states.size>1||answers.size>1) conflicts.push(item);
  }
  return {status,selections,conflicts,missingMarks};
};
