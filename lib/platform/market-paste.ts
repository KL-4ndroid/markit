// Platform boundary for a user-initiated paste. No clipboard permission prompt,
// DOM insertion, HTML parsing into a document, external resource loads or persistence.
export interface PasteDataPort {
  getData(type:'text/plain'|'text/html'):string;
}
export interface ClipboardCell { text:string; selected:boolean; ambiguous:boolean }
export interface ClipboardTable { rows:ClipboardCell[][] }
export interface ClipboardStructure { tables:ClipboardTable[]; visibleText:string }
export interface ClipboardPaste { text:string; structure:ClipboardStructure|null }

const decode=(text:string)=>text.replace(/&(?:#(x[0-9a-f]+|\d+)|nbsp|amp|lt|gt|quot|apos);/gi,(raw,n:string|undefined)=>{
  if(n){const cp=n[0].toLowerCase()==='x'?parseInt(n.slice(1),16):Number(n);return Number.isInteger(cp)&&cp>=32&&cp<=0x10ffff&&!(cp>=0xd800&&cp<=0xdfff)?String.fromCodePoint(cp):' ';}
  return (({'&nbsp;':' ','&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"} as Record<string,string>)[raw.toLowerCase()])??raw;
});
const compact=(s:string)=>decode(s).normalize('NFKC').replace(/\s+/g,' ').trim();
const voidTags=new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
const skipTags=new Set(['script','style','template','noscript','iframe','object','embed','svg','math','head']);
const attrs=(raw:string)=>{
  const out=new Map<string,string>();
  const pattern=/([^\s=/"'<>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+)))?/g;
  for(const m of raw.matchAll(pattern)){const k=m[1].toLowerCase();if(out.has(k))return null;out.set(k,compact(m[2]??m[3]??m[4]??''));}
  return out;
};
export function extractClipboardStructure(html:string):ClipboardStructure|null{
  if(!html||html.length>250_000)return null;
  const tokens=html.match(/<!--[\s\S]*?-->|<![^>]*>|<\/?[a-z][a-z0-9:-]*(?:\s+(?:"[^"]*"|'[^']*'|[^'">])*)?\s*\/?>|[^<]+|</gi);
  if(!tokens||tokens.join('')!==html||tokens.length>30_000)return null;
  const tables:ClipboardTable[]=[], visible:string[]=[];
  const stack:Array<{tag:string;hidden:boolean;table?:ClipboardTable;row?:ClipboardCell[];cell?:ClipboardCell}>=[];
  const nearest=(key:'table'|'row'|'cell')=>[...stack].reverse().find(s=>s[key]!==undefined);
  for(const token of tokens){
    if(token.startsWith('<!'))continue;
    if(!token.startsWith('<')){
      if(stack.at(-1)?.hidden)continue;
      visible.push(token);const cell=nearest('cell')?.cell;if(cell)cell.text+=token;continue;
    }
    const closing=token.match(/^<\/([a-z][a-z0-9:-]*)\s*>$/i);
    if(closing){
      const tag=closing[1].toLowerCase();
      if(stack.at(-1)?.tag!==tag)return null;
      stack.pop();continue;
    }
    const open=token.match(/^<([a-z][a-z0-9:-]*)([\s\S]*?)\/?>$/i);
    if(!open)return null;
    const tag=open[1].toLowerCase(),a=attrs(open[2]);
    if(!a)return null;
    const hidden=Boolean(stack.at(-1)?.hidden)||skipTags.has(tag)||a.has('hidden')||a.get('aria-hidden')==='true'||/(?:display\s*:\s*none|visibility\s*:\s*hidden)/i.test(a.get('style')??'');
    const frame:{tag:string;hidden:boolean;table?:ClipboardTable;row?:ClipboardCell[];cell?:ClipboardCell}={tag,hidden};
    if(!hidden){
      if(tag==='table'){frame.table={rows:[]};tables.push(frame.table);}
      if(tag==='tr'){const table=nearest('table')?.table;if(!table)return null;frame.row=[];table.rows.push(frame.row);}
      if(tag==='td'||tag==='th'){
        const row=nearest('row')?.row;if(!row)return null;
        if((a.has('colspan')&&a.get('colspan')!=='1')||(a.has('rowspan')&&a.get('rowspan')!=='1'))frame.cell={text:'',selected:false,ambiguous:true};
        else frame.cell={text:'',selected:false,ambiguous:false};
        row.push(frame.cell);
      }
      const cell=frame.cell??nearest('cell')?.cell;
      if(cell){
        const role=a.get('role'),type=a.get('type');
        const state=a.get('aria-checked');
        const control=(tag==='input'&&(type==='radio'||type==='checkbox'))||role==='radio'||role==='checkbox';
        const alt=a.get('alt')??'';
        const checked=(control&&(a.has('checked')||state==='true'))||(tag==='img'&&/^(?:checked|selected|已選取|已勾選|✓|☑|✅)$/i.test(alt));
        const unchecked=(control&&state==='false')||(tag==='img'&&/^(?:unchecked|not selected|未選取|未勾選)$/i.test(alt));
        if(checked&&(cell.selected||unchecked))cell.ambiguous=true;
        if(checked)cell.selected=true;
        if(control&&state!==undefined&&state!=='true'&&state!=='false')cell.ambiguous=true;
        if(tag==='br')cell.text+=' ';
      }
      if(tag==='br'||tag==='p'||tag==='div'||tag==='tr'||tag==='td'||tag==='th')visible.push(' ');
    }
    if(!voidTags.has(tag)&&!token.endsWith('/>')){stack.push(frame);if(stack.length>100)return null;}
  }
  if(stack.length)return null;
  const clean=tables.map(t=>({rows:t.rows.map(row=>row.map(c=>({...c,text:compact(c.text)})))})).filter(t=>t.rows.length&&t.rows.length<=250);
  return {tables:clean,visibleText:compact(visible.join(''))};
}
export function readMarketPaste(port:PasteDataPort):ClipboardPaste{
  const text=port.getData('text/plain');
  try{return {text,structure:extractClipboardStructure(port.getData('text/html'))};}
  catch{return {text,structure:null};}
}
