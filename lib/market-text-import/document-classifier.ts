import { isConfirmedCancellation } from './semantic-safety';
import { normalizeForMatch } from './date-grammar';
import { phase3Rows, type SourceLine } from './document-grammar';

type SourceDocument = { lines: SourceLine[] };

// Classification rejects only known administrative document shapes; all
// other documents still proceed through existing event adapters.
const isRejectInput = (text: string): boolean => {
  const normalized = normalizeForMatch(text);
  if (/(撤回報名|無法前往.{0,20}(?:取消|放棄)|需向您取消|取消參加)/.test(normalized)) return true;
  if (/(?:行李)?包車意願登記/.test(normalized) && !/(?:活動|市集)(?:日期|時間|地點)\s*[：:｜|]/.test(normalized)) return true;
  if (/(IG|限時動態).{0,30}(合作|報價)|單篇圖文合作/.test(normalized)) return true;
  if (/快閃櫃/.test(normalized) && /[2二]\s*[~～至-]\s*[3三]\s*個月/.test(normalized)) return true;
  if (/品牌徵選/.test(normalized) && /有機會參與/.test(normalized)) return true;
  if (/(月結\s*50\s*天|品牌需排班|百貨抽成)/.test(normalized) && /(?:28天|進駐|檔期)/.test(normalized)) return true;
  return false;
};

const isAdministrativeOnlyNotice = (context: SourceDocument): boolean => {
  const rows = context.lines.map(line => normalizeForMatch(line.text)).filter(Boolean);
  const title = rows[0] ?? '';
  const body = rows.slice(1);
  const explicitCore = body.some(line => /^(?:[◟✸✱★▪▩]\s*)?(?:活動|市集)(?:日期|時間|地點)\s*[:|]/.test(line));
  if (explicitCore) return false;
  if (/^【(?:取消|調整|更改)提前進場】/.test(title) && body.some(line => /提前進場.{0,20}(?:取消|改為|調整)/.test(line))) return true;
  if (/車輛(?:放行|通行|進出).{0,12}(?:公告|通知)/.test(title) && body.some(line => /進撤場|車輛/.test(line))) return true;
  if (/^【已收到款項通知】/.test(title) && body.some(line => /(?:已收到|收到您的)款項/.test(line))) return true;
  if (/錄取通知/.test(title) && body.some(line => /(?:回報|確認|回覆)截止/.test(line)) &&
    body.some(line => /(?:確認市集日期|確認表|確認場次)/.test(line)) &&
    !body.some(line => /^(?:日期|入選日期|錄取日期|參加日期)\s*[:|]/.test(line))) return true;
  return false;
};

const isUnconfirmedAcknowledgement = (context: SourceDocument): boolean => {
  const rows=phase3Rows(context), title=rows[0]?.value??'';
  const body=rows.slice(1);
  if(body.some(r=>/^(?:活動|市集)(?:日期|時間|地點)\s*[:|]/.test(r.value))) return false;
  if(/^自動回覆\s*:/.test(title)&&body.some(r=>/已收到.{0,15}來信.{0,15}回覆/.test(r.value))) return true;
  if(/自動回覆信件.*(?:Re:|報名)/i.test(title)&&body.some(r=>/自動回覆信件/.test(r.value)&&/已收到.{0,15}來信/.test(r.value))) return true;
  return /^【尚未完成報名】/.test(title)&&body.some(r=>/尚未完成報名|未完成不代表錄取/.test(r.value));
};
const isClosedOrUnselectedNotice = (context: SourceDocument): boolean => {
  const rows=phase3Rows(context),title=rows[0]?.value??'',body=rows.slice(1).map(r=>r.value);
  const joined=body.join('\n');
  if(/^(?:【活動取消通知】|取消通知\s*\|)/.test(title)&&
    /確定取消本次活動|市集.{0,12}確認取消辦理/.test(joined)&&
    !/取消通知作廢|恢復舉辦|改為正常舉辦/.test(joined)) return true;
  if(/場次取消聲明|活動取消公告/.test(title)&&
    /(?:確定取消|活動取消|活動合作決定暫停)/.test(joined)&&
    !/取消通知作廢|恢復舉辦|改為正常舉辦/.test(joined)) return true;
  if(/^【延期公告】/.test(title)&&/活動確定延期/.test(joined)&&
    /新日期尚未確認|新日期另行通知/.test(joined)&&
    !/新日期\s*[:|]\s*\d|改期至\s*\d/.test(joined)) return true;
  if(/^SurveyCake\s*\|\s*謝謝您填寫了/.test(title)&&
    /本次沒有參與任何場次/.test(joined)){
    const choices=body.filter(value=>/場次\s*[:|]/.test(value));
    if(choices.length&&choices.every(value=>/場次\s*[:|]\s*不申請此場次$/.test(value))) return true;
  }
  return /市集攤位招募結果通知$/.test(title)&&
    body.some(value=>/^錄取\s*[:|]/.test(value))&&
    body.some(value=>/^未錄取\s*[:|]/.test(value))&&
    /請自行確認名單內是否有自己的品牌/.test(joined)&&
    !/您已錄取|您已入選|您的品牌已錄取/.test(joined);
};
// Distinguish the purpose of a document from the words inside it.
// A title AND matching body evidence are required, so a normal event
// mentioning a training session or a fraud policy does not get rejected.
const isAncillaryNotice = (context: SourceDocument): boolean => {
  const rows=phase3Rows(context), title=rows[0]?.value??'';
  const body=rows.slice(1).map(r=>r.value), joined=body.join('\n');
  const explicitEvent=body.some(r=>/^(?:活動|市集)(?:日期|時間|地點)\s*[:|]/.test(r));
  if (/行前說明會|食品安全課程/.test(title) &&
      /(?:不是市集出攤日|市集營業日期另依錄取信|是否出席課程)/.test(joined) && !explicitEvent) return true;
  if (/適用範圍調整通知/.test(title) && /藝文點數|文化幣/.test(title) &&
      /適用範圍/.test(joined) && /不得用於|消費點/.test(joined)) return true;
  if (/詐騙(?:手法)?提醒/.test(title) && /假招募|並未透過非官方/.test(joined) &&
      /請勿付款|提高警覺/.test(joined)) return true;
  if (/匯款確認表單/.test(title) && /僅供核對款項/.test(joined) && !explicitEvent) return true;
  if (/進撤場.{0,12}提醒/.test(title) && /活動日期與營業時間請依原錄取通知/.test(joined) && !explicitEvent) return true;
  if (/垃圾清理公告/.test(title) && /分類垃圾|收垃圾/.test(joined) && !explicitEvent) return true;
  if (/進出車輛與證件提醒/.test(title) && /攤商證|車輛/.test(joined) && !explicitEvent) return true;
  if (/配置圖.*出攤須知/.test(title) && /實際錄取週次與營業時間見附件/.test(joined) && !explicitEvent) return true;
  if (/過夜寄物/.test(title) && /僅為倉儲服務補充/.test(joined) && /參展場次不變/.test(joined)) return true;
  return false;
};

export type DocumentDisposition = 'reject' | 'administrative_only' | 'unconfirmed_acknowledgement' | 'closed_or_unselected' | 'candidate_document';

export const classifyDocument = (inputText: string, context: SourceDocument): DocumentDisposition => {
  if (isRejectInput(inputText)) return 'reject';
  if (isAncillaryNotice(context)) return 'administrative_only';
  if (isAdministrativeOnlyNotice(context)) return 'administrative_only';
  if (isUnconfirmedAcknowledgement(context)) return 'unconfirmed_acknowledgement';
  if (isConfirmedCancellation(context.lines)) return 'closed_or_unselected';
  if (isClosedOrUnselectedNotice(context)) return 'closed_or_unselected';
  return 'candidate_document';
};
