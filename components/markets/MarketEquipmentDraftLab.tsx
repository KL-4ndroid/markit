'use client';

import { useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import { EQUIPMENT_LIMITS, type EquipmentCategory, type EquipmentProvision, type EquipmentPricingBasis, type EquipmentUnit } from '@/lib/markets/market-equipment-details';
import { CATEGORY_LABELS, PROVISION_LABELS, BASIS_LABELS, UNIT_LABELS, newEquipmentDraftLine, changeDraftLine, suggestDraftAmount, evaluateEquipmentDraft, type EquipmentDraftLine } from '@/lib/markets/market-equipment-draft';

const demoDates=['2026-12-05','2026-12-06'];
const demoContext={dates:demoDates,boothCost:1600,deposit:500};
const money=(n:number|null|undefined)=>n==null?'待確認':'NT$ '+n.toLocaleString('zh-TW');
const control='min-h-11 w-full min-w-0 rounded-control border border-primary/15 bg-atelier-paper px-3 py-2 text-sm text-foreground';
const issueLabels:Record<string,string>={invalid_number_input:'請輸入有效的整數',invalid_label:'請確認設備名稱',missing_priced_quantity:'請確認計價數量',invalid_billed_dates:'請選擇計費日期',date_scope_unconfirmed:'計費日期不屬於本場次',arithmetic_conflict:'金額與計算結果不符',invalid_amount:'金額超出範圍',invalid_quantity:'數量超出範圍'};
function example():EquipmentDraftLine[]{
  return [
    {...newEquipmentDraftLine('demo-free-table','table'),provision:'included_free',basis:'flat_total',quantityText:'1'},
    {...newEquipmentDraftLine('demo-rental-table','table'),provision:'rental',basis:'flat_total',quantityText:'1',amountText:'200'},
    {...newEquipmentDraftLine('demo-rental-chair','chair'),provision:'rental',basis:'per_item_day',quantityText:'2',unitPriceText:'50',amountText:'200',billedDates:[...demoDates]},
    {...newEquipmentDraftLine('demo-power','power'),provision:'purchase',basis:'flat_total',amountText:''},
  ];
}

// Memory-only lab. The imported mode deliberately hides all market-level
// totals because selected equipment rows are not the full registration ledger.
export function MarketEquipmentDraftLab({seed}:{seed?:{dates:string[];rows:EquipmentDraftLine[]}}={}){
  const heading=useId();
  const dates=seed?.dates??demoDates;
  const context=seed?{dates}:demoContext;
  const initialRows=()=>seed?seed.rows.map(row=>({...row,billedDates:[...row.billedDates]})):example();
  const [rows,setRows]=useState<EquipmentDraftLine[]>(initialRows);
  const serial=useRef(0);
  const [category,setCategory]=useState<EquipmentCategory>('table');
  const preview=evaluateEquipmentDraft(rows,context);
  const update=(id:string,patch:Partial<Omit<EquipmentDraftLine,'id'>>)=>setRows(old=>old.map(r=>r.id===id?changeDraftLine(r,patch):r));
  return <section aria-labelledby={heading} className="mx-auto max-w-3xl space-y-4 px-4 py-8">
    <header className="space-y-2">
      <h2 id={heading} className="text-xl font-semibold text-foreground">設備與加購｜草稿實驗室</h2>
      <p className="text-sm leading-6 text-muted-foreground">{seed?'來自本次勾選的解析項目；僅在頁面記憶體編輯，不會儲存或修改任何市集。':'合成市集示例：12/05、12/06；攤位費 NT$ 1,600，保證金 NT$ 500。僅供操作驗證，不會儲存或修改任何市集。'}</p>
      {seed?<p className="break-words text-xs text-muted-foreground">本次活動日期：{dates.join('、')}</p>:null}
      <Button variant="secondary" onClick={()=>setRows(initialRows())}>{seed?'重設為本次帶入項目':'重設示例'}</Button>
    </header>
    {rows.map((row,index)=>{
      const paid=row.provision==='rental'||row.provision==='purchase';
      const day=row.basis==='per_day'||row.basis==='per_item_day';
      const computed=paid&&row.basis!=='flat_total'&&row.basis!=='unknown';
      const suggestion=suggestDraftAmount(row,dates);
      const issues=preview.issues.filter(issue=>issue.path==='items.'+index||issue.path.startsWith('items.'+index+'.'));
      const rowHeading=heading+'-'+row.id;
      const errorId=rowHeading+'-issues';
      const labelLength=Array.from(row.label.trim()).length;
      const labelInvalid=issues.some(issue=>issue.path==='items.'+index+'.label');
      return <article key={row.id} aria-labelledby={rowHeading} aria-describedby={issues.length?errorId:undefined} className="min-w-0 space-y-3 rounded-2xl border border-primary/15 bg-atelier-paper p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0 flex-1"><h3 id={rowHeading} className="break-words font-semibold">{index+1}. {row.label||'新設備'}</h3><p className="text-xs text-muted-foreground">{PROVISION_LABELS[row.provision]}</p></div>
          <Button variant="ghost" aria-label={'移除第 '+(index+1)+' 項設備'} onClick={()=>setRows(old=>old.filter(r=>r.id!==row.id))}>移除</Button>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-sm">類型<select className={control} value={row.category} onChange={e=>update(row.id,{category:e.target.value as EquipmentCategory})}>{Object.entries(CATEGORY_LABELS).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
          <label className="min-w-0 space-y-1 text-sm">名稱<input className={control} value={row.label} maxLength={EQUIPMENT_LIMITS.label*2} aria-invalid={labelInvalid||undefined} aria-describedby={labelInvalid?errorId:undefined} onChange={e=>update(row.id,{label:e.target.value})}/><span className="block text-xs text-muted-foreground">{labelLength} / {EQUIPMENT_LIMITS.label} 字</span></label>
          <label className="space-y-1 text-sm">取得方式<select className={control} value={row.provision} onChange={e=>update(row.id,{provision:e.target.value as EquipmentProvision})}>{Object.entries(PROVISION_LABELS).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
          <label className="space-y-1 text-sm">數量（空白＝未知）<input className={control} inputMode="numeric" value={row.quantityText} onChange={e=>update(row.id,{quantityText:e.target.value})}/></label>
          <label className="space-y-1 text-sm">單位<select className={control} value={row.unit} onChange={e=>update(row.id,{unit:e.target.value as EquipmentUnit})}>{Object.entries(UNIT_LABELS).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
          {paid?<label className="space-y-1 text-sm">計價方式<select className={control} value={row.basis} onChange={e=>update(row.id,{basis:e.target.value as EquipmentPricingBasis})}>{Object.entries(BASIS_LABELS).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>:null}
          {computed?<label className="space-y-1 text-sm">單價（NT$）<input className={control} inputMode="numeric" value={row.unitPriceText} onChange={e=>update(row.id,{unitPriceText:e.target.value})}/></label>:null}
          {paid&&row.basis!=='unknown'?<label className="space-y-1 text-sm">已確認總額（空白＝未知）<input className={control} inputMode="numeric" value={row.amountText} onChange={e=>update(row.id,{amountText:e.target.value})}/></label>:null}
        </div>
        {day&&paid?<fieldset className="space-y-1"><legend className="text-sm font-medium">計費日期</legend><div className="flex flex-wrap gap-2">{dates.map(date=><label key={date} className="flex min-h-11 items-center gap-2 rounded-control border border-primary/15 px-3 text-sm"><input type="checkbox" checked={row.billedDates.includes(date)} onChange={e=>update(row.id,{billedDates:e.target.checked?[...row.billedDates,date]:row.billedDates.filter(d=>d!==date)})}/>{date.slice(5)}</label>)}</div></fieldset>:null}
        {computed?<div className="space-y-2 border-t border-primary/10 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm">試算金額：{money(suggestion)}</p><Button variant="secondary" disabled={suggestion===null} onClick={()=>{if(suggestion!==null)update(row.id,{amountText:String(suggestion)});}}>確認試算金額</Button></div>
          <p className="text-xs text-muted-foreground" aria-live="polite">{row.amountText===''?'尚未確認總額；修改類型、數量、單位、單價或日期後須重新確認。':suggestion!==null&&Number(row.amountText)===suggestion&&!issues.length?'已確認本項試算金額。':'請核對已輸入總額與試算結果。'}</p>
        </div>:null}
        {row.provision==='included_free'||row.provision==='self_provided'?<p className="text-sm">費用：NT$ 0</p>:null}
        {issues.length?<div id={errorId} role="status" className="text-sm text-status-warning-text">{Array.from(new Set(issues.map(i=>issueLabels[i.code]??'請核對本項資料'))).join('、')}</div>:null}
      </article>;
    })}
    <div className="flex flex-col gap-2 sm:flex-row">
      <label className="flex-1 text-sm">新增設備<select className={control} value={category} onChange={e=>setCategory(e.target.value as EquipmentCategory)}>{Object.entries(CATEGORY_LABELS).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <Button className="self-end" variant="secondary" disabled={rows.length>=EQUIPMENT_LIMITS.items} onClick={()=>{const id='draft-'+(++serial.current);setRows(old=>old.length>=EQUIPMENT_LIMITS.items?old:[...old,newEquipmentDraftLine(id,category)]);}}>新增項目</Button>
    </div>
    <section aria-live="polite" className="space-y-2 rounded-2xl border border-primary/15 bg-atelier-paper p-4">
      <h3 className="font-semibold">即時費用預覽</h3>
      <p className="text-sm">設備與加購已知小計：{money(preview.cost?.knownEquipmentAmount)}</p>
      {seed?<p className="text-sm text-muted-foreground">僅計算已帶入／手動新增的設備；未帶入項目、攤位費及保證金不在此預覽，不能視為整場固定成本或應繳金額。</p>:<>
        <p className="text-sm">市集已知固定成本：{money(preview.cost?.knownFixedCost)}</p>
        <p className="text-sm">完整固定成本（不含保證金）：{money(preview.cost?.fixedCost)}</p>
        <p className="text-sm">可退還保證金：{money(demoContext.deposit)}</p>
        <p className="font-semibold">完整應繳金額：{money(preview.cost?.payableAmount)}</p>
      </>}
      {preview.issues.length?<p className="text-sm text-status-warning-text">草稿含有無效欄位，請修正後再確認費用。</p>:preview.cost?.status!=='complete'?<p className="text-sm text-status-warning-text">仍有未確認費用，不會視為零元或完整成本。{preview.cost?.unresolvedItemIds.length?`（${preview.cost.unresolvedItemIds.length} 項）`:null}</p>:<p className="text-sm text-success">{seed?'目前草稿內的設備金額已確認（不代表整場費用完整）':'明細費用已確認（僅草稿）'}</p>}
    </section>
  </section>;
}
