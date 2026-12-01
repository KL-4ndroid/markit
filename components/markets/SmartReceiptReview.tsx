'use client';

import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';
import { calculateReceiptEstimate, type ReceiptReview, type ReceiptAnswers } from '@/lib/market-text-import/smart-receipt-review';

type Props={model:ReceiptReview;answers:ReceiptAnswers;onChange:(answers:ReceiptAnswers)=>void;confirmed:boolean;onConfirm:(value:boolean)=>void;disabled:boolean;canApply:boolean;onApply:()=>void;preservesExisting:boolean};
const money=(n:number)=>'NT$ '+n.toLocaleString('zh-TW');

export function SmartReceiptReview({model,answers,onChange,confirmed,onConfirm,disabled,canApply,onApply,preservesExisting}:Props){
  const estimate=calculateReceiptEstimate(model,answers);
  const done=(answers.zone?1:0)+model.equipment.filter(e=>answers.quantities[e.field]!==undefined).length+(model.requiresDateConfirmation&&answers.confirmDates?1:0);
  const totalQuestions=model.equipment.length+1+(model.requiresDateConfirmation?1:0);
  const change=(next:ReceiptAnswers)=>{onConfirm(false);onChange(next);};
  return <section className="min-w-0 space-y-4 rounded-2xl border border-primary/15 bg-atelier-paper p-3 sm:p-4" aria-label="快速確認報名資訊">
    <div>
      <h4 className="font-semibold text-foreground">只需確認報名選項</h4>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">{model.name}・{model.dates.length} 天。這是報名預估，尚未確認錄取。</p>
      <p className="mt-2 text-xs text-muted-foreground" role="status">已確認 {done} / {totalQuestions} 項</p>
      <progress aria-label="報名選項確認進度" value={done} max={totalQuestions} className="mt-1 h-2 w-full accent-primary"/>
    </div>
    {model.requiresDateConfirmation?<label className="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border border-primary/15 p-3 text-sm leading-6"><input type="checkbox" checked={Boolean(answers.confirmDates)} disabled={disabled} onChange={e=>change({...answers,confirmDates:e.target.checked})} className="mt-1 h-5 w-5 shrink-0 accent-primary"/><span><strong>確認全程報名 {model.dates.length} 天</strong><br/>{model.dates[0]} 至 {model.dates.at(-1)}<br/><span className="text-xs text-muted-foreground">原文勾選未保留。若不是全程，請跳過費用並手動填寫日期。</span></span></label>:null}
    <fieldset className="space-y-2" disabled={disabled}>
      <legend className="text-sm font-semibold">你報名的是哪個攤位？</legend>
      {model.zones.map(z=><label key={z.id} className={cn('flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border p-3',answers.zone===z.id?'border-primary bg-soft-green/35':'border-primary/15')}>
        <input type="radio" name="smart-receipt-zone" value={z.id} checked={answers.zone===z.id} onChange={()=>change({...answers,zone:z.id})} className="h-5 w-5 shrink-0 accent-primary"/>
        <span className="min-w-0 flex-1"><span className="block font-medium">{z.label}</span><span className="block text-xs leading-5 text-muted-foreground">{money(z.daily)}／日 × {model.dates.length} 天{model.zoneHint?.id===z.id?'・'+(model.zoneHint.source==='structure'?'原文專屬區段指向此區':'原文或剪貼簿有勾選線索')+'，請確認':''}</span></span>
        <span className="shrink-0 text-sm font-semibold tabular-nums">{money(z.daily*model.dates.length)}</span>
      </label>)}
    </fieldset>
    <div className="space-y-3 border-t border-primary/10 pt-3">
      <h5 className="text-sm font-semibold">你租借了哪些設備？</h5>
      <p className="text-xs leading-5 text-muted-foreground">點選實際數量。0 代表不租借，尚未選擇不等於 0。</p>
      {model.equipment.map(e=><fieldset key={e.field} disabled={disabled} className="min-w-0 space-y-2">
        <legend className="text-sm font-medium">{e.label} <span className="font-normal text-muted-foreground">{money(e.price)}／{e.unit}／場</span></legend>
        {e.hint?<p className="text-xs leading-5 text-muted-foreground">找到數量 {e.hint.value} 的線索，請核對後點選。</p>:null}
        <div className="flex flex-wrap gap-1.5">
          {e.options.map(n=><button key={n} type="button" aria-label={e.label+' '+n+e.unit} aria-pressed={answers.quantities[e.field]===n} onClick={()=>change({...answers,quantities:{...answers.quantities,[e.field]:n}})} className={cn('min-h-11 min-w-11 flex-1 rounded-xl border px-2 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-primary',answers.quantities[e.field]===n?'border-primary bg-primary text-white':'border-primary/20 bg-atelier-paper text-foreground')}>{n}</button>)}
        </div>
      </fieldset>)}
    </div>
    <dl className="space-y-2 rounded-xl border border-primary/15 p-3 text-sm">
      <div className="flex justify-between gap-2"><dt>攤位費</dt><dd className="tabular-nums">{estimate?money(estimate.booth):'請選擇攤位'}</dd></div>
      <div className="flex justify-between gap-2"><dt>設備租金</dt><dd className="tabular-nums">{estimate?.equipmentTotal!=null?money(estimate.equipmentTotal):'尚待確認'}</dd></div>
      <div className="flex justify-between gap-2"><dt>保證金</dt><dd className="tabular-nums">{estimate?money(estimate.deposit):'尚待確認'}</dd></div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-primary/15 pt-2"><dt className="font-medium">預估應繳（尚未錄取）</dt><dd className="text-xl font-semibold tabular-nums">{estimate?.total!=null?money(estimate.total):'尚待確認'}</dd></div>
    </dl>
    {preservesExisting?<p className="text-xs leading-5 text-muted-foreground">表單已填寫的費用或設備設定會保留；試算仍顯示本次報名方案。</p>:null}
    <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm leading-6"><input type="checkbox" checked={confirmed} disabled={disabled||!estimate?.complete} onChange={e=>onConfirm(e.target.checked)} className="mt-1 h-5 w-5 shrink-0 accent-primary"/><span>我已核對報名選項，確認將這些預估費用填入市集草稿。建立市集後會依原有費用欄位記錄，錄取後需重新核對。</span></label>
    {!canApply?<p className="text-xs leading-5 text-muted-foreground">請先確認市集名稱及完整報名日期，才能帶入本次費用。</p>:null}
    <Button type="button" disabled={disabled||!canApply||!confirmed||!estimate?.complete} onClick={onApply} className="w-full">確認並帶入預估費用</Button>
    <p className="text-xs leading-5 text-muted-foreground">也可跳過費用，使用畫面底部按鈕只帶入已確認的基本資訊。</p>
  </section>;
}
