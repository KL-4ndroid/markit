'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { MarketEquipmentDraftLab } from './MarketEquipmentDraftLab';
import { selectEquipmentImportRows, type EquipmentImportReview } from '@/lib/market-text-import/equipment-draft-bridge';
import { PROVISION_LABELS, type EquipmentDraftLine } from '@/lib/markets/market-equipment-draft';

const reasons:Record<EquipmentImportReview['reason'],string>={
  ready:'',
  event_or_dates_unconfirmed:'單一活動及日期尚未確認，暫不帶入設備。',
  registration_unconfirmed:'錄取狀態、勾選記號或報名選項尚未確認，暫不帶入設備。',
  ledger_unconfirmed:'費用明細尚未完整核對，暫不帶入設備。',
  no_supported_items:'沒有可安全帶入的設備項目。',
};
export function MarketEquipmentImportReview({review}:{review:EquipmentImportReview}){
  const [selected,setSelected]=useState<string[]>([]);
  const [seed,setSeed]=useState<EquipmentDraftLine[]|null>(null);
  const [revision,setRevision]=useState(0);
  return <section className="space-y-3 rounded-2xl border border-primary/15 bg-atelier-paper p-4" aria-label="設備解析與草稿帶入">
    <h2 className="font-semibold">設備與加購｜解析結果審核</h2>
    {review.blocked?<p role="status" className="text-sm text-status-warning-text">{reasons[review.reason]}</p>:<>
      <p className="text-sm text-muted-foreground">請勾選已核對的項目，預設不選取。來源金額僅作草稿；計價單位、數量與逐日日期不會由總額反推。未選取的項目不帶入。</p>
      {review.omittedCount>0?<p className="text-sm text-muted-foreground">另有 {review.omittedCount} 類未選取或需人工確認的項目。</p>:null}
      <div className="space-y-2">{review.rows.map(row=><label key={row.id} className="flex min-h-11 items-center gap-3 rounded-control border border-primary/15 p-3">
        <input type="checkbox" checked={selected.includes(row.id)} onChange={e=>setSelected(old=>e.target.checked?[...old,row.id]:old.filter(id=>id!==row.id))}/>
        <span className="min-w-0 flex-1 text-sm">{row.label} · {PROVISION_LABELS[row.provision]} <span className="block text-xs text-muted-foreground">{row.provision==='included_free'||row.provision==='self_provided'?'NT$ 0':row.amountText===''?'費用待確認':'原文總額 NT$ '+Number(row.amountText).toLocaleString('zh-TW')}</span></span>
      </label>)}</div>
      {seed?<p className="text-sm text-status-warning-text">再次帶入會替換目前這份設備草稿；不會改動合成示例或任何市集資料。</p>:null}
      <Button variant="secondary" disabled={!selected.length} onClick={()=>{const rows=selectEquipmentImportRows(review,selected);if(rows.length){setSeed(rows);setRevision(old=>old+1);}}}>{seed?'重新帶入並替換草稿':'帶入已選設備草稿'}</Button>
      {seed?<MarketEquipmentDraftLab key={revision} seed={{dates:review.dates,rows:seed}}/>:null}
    </>}
  </section>;
}
