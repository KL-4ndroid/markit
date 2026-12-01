import { dateKey, normalizeForMatch, shortStructuredRange } from './date-grammar';
import { structuredClock, validNoticeHours } from './time-grammar';
import { readUnsignedAmount } from './money-grammar';
import type { SourceLine } from './document-grammar';

const clean=(text:string)=>normalizeForMatch(text.replace(/&#(?:x([0-9a-f]+)|(\d+));/gi,(_m,h:string|undefined,d:string|undefined)=>{
  const n=h?parseInt(h,16):Number(d);
  return Number.isInteger(n)&&n>=32&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):' ';
}).replace(/&nbsp;/gi,' ').replace(/\*\*/g,'').replace(/\\_/g,'_').replace(/^[\s▩▪★]+|[\s\\]+$/g,''));
const heading=(v:string)=>v.replace(/^#{1,6}\s*/,'').replace(/\s*\\?\*\s*$/,'').trim();
const mark=(v:string)=>v.match(/^\|\s*(?:✓|☑|✅)\s*\|\s*\|\s*(.+?)\s*\|$/u)?.[1]?.trim()??v.match(/^(?:✓|☑|✅)\s+(.+)$/u)?.[1]?.trim();
export function readNamedSessionReceipt(lines:SourceLine[]){
  const rows=lines.map(line=>({line,value:clean(line.text)})).filter(r=>r.value);
  const ack=rows.filter(r=>/^以下是我們收到的回覆[。.]?$/.test(r.value));
  if(ack.length!==1||!rows.some(r=>/感謝你填寫這份表單/.test(r.value)))return null;
  if(rows.some(r=>/^(?:您已取消報名|報名已取消|撤回報名|取消錄取|確定取消本次活動|更正報名日期|更正攤位區域)/.test(heading(r.value))))return null;
  const titles=rows.filter(r=>r.line.index>ack[0].line.index&&/^(?:#\s*)?20\d{2}[^|]{2,70}\|[^|]+場次\|[^|]+\|報名表單$/.test(r.value));
  if(titles.length!==1)return null;
  const title=titles[0],parts=heading(title.value).split('|').map(x=>x.trim());
  const pattern=/^([^:|]{1,24}場次)\s*:\s*(20\d{2})[/.](\d{1,2})[/.](\d{1,2})\s*\([^)]*\)\s*-\s*(?:(20\d{2})[/.])?(\d{1,2})[/.](\d{1,2})\s*\([^)]*\)\s*活動共計(\d+)天$/;
  const heads=rows.flatMap(row=>{const m=row.value.match(pattern);return m?[{row,m}]:[];});
  const matches=heads.filter(h=>h.m[1]===parts[1]);
  if(matches.length!==1||heads.length<2||new Set(heads.map(h=>h.m[1])).size!==heads.length)return null;
  const {row,m}=matches[0];
  if(row.line.index<=title.line.index)return null;
  const dates=shortStructuredRange(dateKey(+m[2],+m[3],+m[4]),dateKey(+(m[5]??m[2]),+m[6],+m[7]));
  if(!dates.length||dates.length!==+m[8])return null;
  const at=rows.indexOf(row);
  const time=rows[at+1],place=rows[at+2];
  if(!time||!place)return null;
  const clock=time.value.match(/^活動時間\s*:\s*(\d{2}:\d{2})\s*-\s*(\d{2}:\d{2})\s*\/\s*活動最後一日\s*-\s*(\d{2}:\d{2})止$/);
  const venue=place.value.match(/^活動地點\s*:\s*(.{2,60}?)\s+([^\s/]+區[^/]*)\s*\/\s*([^\s/]+區[^/]*)$/);
  if(!clock||!venue||!clock.slice(1).every(structuredClock)||!validNoticeHours(clock[1],clock[2])||!validNoticeHours(clock[1],clock[3]))return null;
  const section=(key:RegExp)=>{
    const found=rows.filter(r=>key.test(heading(r.value)));
    if(found.length!==1)return null;
    const i=rows.indexOf(found[0]);
    const next=rows.findIndex((r,j)=>j>i&&(/^#{2,6}\s/.test(r.value)||/^(?:額外設備租借|〄\s*設備租借費用:?|參與品牌基本資訊|報名日期|欲報名攤位類型)$/.test(heading(r.value))));
    return {head:found[0],body:rows.slice(i+1,next<0?Math.min(i+25,rows.length):next)};
  };
  const ds=section(/^報名日期$/),zs=section(/^欲報名攤位類型$/);
  if(!ds||!zs||zs.head.line.index<=place.line.index||ds.head.line.index<=zs.head.line.index)return null;
  const dm=ds.body.flatMap(r=>{const v=mark(r.value);return v?[{...r,value:v}]:[];});
  const selected=dm.length===1&&new RegExp('^'+dates.length+'天全程參與活動[。.]?$').test(dm[0].value);
  const zones=[venue[2].trim(),venue[3].trim()].map(detail=>({detail,zone:detail.match(/^(.+?區)/)?.[1]??''}));
  if(zones.some(z=>!z.zone)||new Set(zones.map(z=>z.zone)).size!==2)return null;
  const zm=zs.body.flatMap(r=>{const v=mark(r.value);return v?[{...r,value:v}]:[];});
  const selectedZone=zm.length===1?zones.find(z=>zm[0].value.startsWith(z.zone+'_')||zm[0].value.startsWith(z.zone+' ')):undefined;
  const priceRows=rows.filter(r=>r.line.index<zs.head.line.index);
  const prices=zones.flatMap(z=>{
    const h=priceRows.filter(r=>r.value.startsWith('【'+z.zone+'】')&&/手作攤位/.test(r.value));
    if(h.length!==1)return [];
    const i=priceRows.indexOf(h[0]);
    const p=priceRows.slice(i+1,i+8).filter(r=>/^活動參與費用\s*:/.test(r.value));
    if(p.length!==1)return [];
    const v=p[0].value.match(/^活動參與費用\s*:\s*([\d,]+)元\s*\/日\s*[,，]\s*保證金\s*:\s*([\d,]+)元$/);
    if(!v)return [];
    const daily=readUnsignedAmount(v[1]),deposit=readUnsignedAmount(v[2]);
    return daily===null||deposit===null||!Number.isSafeInteger(daily*dates.length)?[]:[{zone:z.zone,daily,deposit,total:daily*dates.length,evidence:[h[0].line,p[0].line]}];
  });
  const es=section(/^〄\s*設備租借費用\s*:?$/);
  const equipment=es?([
    ['umbrellaRental','遮陽傘','支'],['tableRental','長桌','張'],['chairRental','折疊椅','張']
  ] as const).flatMap(([field,label,unit])=>{
    const p=es.body.filter(r=>new RegExp('^'+label+'[\\d,]+元/單'+unit+'(?:/|$)').test(r.value));
    const per=es.body.filter(r=>/皆為每場次租借之價格/.test(r.value));
    if(p.length!==1||per.length!==1)return [];
    const v=p[0].value.match(/^[^\d]+([\d,]+)元/),amount=v?readUnsignedAmount(v[1]):null;
    return amount===null?[]:[{field,amount,unit,evidence:[p[0].line,per[0].line]}];
  }):[];
  return {name:parts[0]+'｜'+parts[1],title:title.line,head:row.line,dates,selected,dateEvidence:[ds.head.line,...(selected?[dm[0].line]:[])],place:place.line,location:venue[1].trim()+(selectedZone?' '+selectedZone.detail:''),zoneEvidence:[zs.head.line,...(selectedZone?[zm[0].line]:[])],selectedZone:selectedZone?.zone,time:time.line,start:clock[1],entries:dates.map((date,i)=>({date,start:clock[1],end:i===dates.length-1?clock[3]:clock[2]})),prices,equipment,ack:ack[0].line};
}
