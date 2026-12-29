'use client';

import { AlertTriangle, Check, ClipboardPaste, Search, ShieldCheck } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { readMarketPaste, type ClipboardStructure } from '@/lib/platform/market-paste';
import { buildReceiptReview, buildConfirmedReceiptPatch, canConfirmReceiptCore, type ReceiptReview, type ReceiptAnswers } from '@/lib/market-text-import/smart-receipt-review';
import { SmartReceiptReview } from './SmartReceiptReview';

import { Button } from '@/components/ui/Button';
import { type MarketTextImportPatch } from '@/lib/market-text-import/merge';
import type {
  EvidenceSpan,
  FieldCandidate,
  MarketFormField,
  ParsedMarketDraft,
  ParsedMarketEvent,
} from '@/lib/market-text-import/types';
import type { LongMarketFocus } from '@/lib/market-text-import/long-document';
import { cn } from '@/lib/utils';


interface MarketTextImportPanelProps {
  inputText: string;
  currentValues: Partial<Record<MarketFormField, unknown>>;
  disabled?: boolean;
  onInputTextChange: (value: string) => void;
  onApply: (patch: MarketTextImportPatch, review: {selectedCount:number; feePending:MarketFormField[]}) => void;
}

import { DIRECT_SELECTION, groupImportCandidates, previewImportSelection, buildRegistrationPreview, hasCurrentValue, pairedCurrentValue, defaultSelections, buildPresentationSummary, IMPORT_FIELD_LABELS as FIELD_LABELS } from '@/lib/market-text-import/registration-review-view';

const STATUS_LABELS: Record<FieldCandidate<unknown>['status'], string> = {
  exact: '已找到明確資訊',
  inferable: '請確認推算結果',
  choice_required: '需要選擇',
  conflict: '資訊衝突',
  not_present: '尚未找到資訊',
  unsupported: '請確認後手動填寫',
  ignore: '不會填入',
};

const WARNING_LABELS: Record<string, string> = {
  registration_submitted_not_admitted: '這是報名回覆，尚未確認錄取；日期為報名場次，費用請以錄取通知為準。',
  registration_marks_missing: '原文的選擇可能沒有保留勾選記號，請核對原表單。',
  registration_zone_unconfirmed: '已找到活動共同場地，但攤位區域未確認，請核對原表單。',
  event_selection_required: '原文包含多個活動，請先選擇一場。',
  choice_required: '有欄位需要你選擇正確方案。',
  core_conflict: '重要資訊互相衝突，請依原文確認。',
  external_value_unavailable: '部分資訊只存在外部連結，無法從貼上的文字判定。',
  conditional_schedule_unsupported: '日期相依或條件式時間無法安全填入單一欄位。',
  date_range_confirmation_required: '日期範圍較長，套用前請再次確認。',
  currency_unknown: '幣別無法確認，因此金額不會直接套用。',
  fee_date_mapping_unknown: '費用、參加日期或報名明細尚未確認，請核對後填寫。',
  private_content_detected: '原文可能包含私人資訊；系統只在此裝置分析。',
  unsupported_field: '部分資訊需要你核對原文後處理，不會自動填入。',
};

const localReferenceDate = (): string => {
  const date = new Date();
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((value, index) => String(value).padStart(index === 0 ? 4 : 2, '0'))
    .join('-');
};

const formatValue = (value: unknown): string => {
  if (value === null || value === undefined) return '沒有可直接套用的單一值';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (Array.isArray(value)) return value.map(formatValue).join('、');
  if (typeof value !== 'object') return String(value);

  const record = value as Record<string, unknown>;
  if (typeof record.amount === 'number') {
    const unit = record.unit === 'per_day' ? '／日' : record.unit === 'per_item' ? '／件' : '';
    return `${record.amount.toLocaleString('zh-TW')} ${record.currency === 'TWD' ? '元' : '（幣別未確認）'}${unit}${typeof record.detail==='string'?' · '+record.detail:''}`;
  }
  if (record.kind === 'selected_dates' && Array.isArray(record.dates)) return record.dates.join('、');
  if (record.kind === 'single') return String(record.start ?? record.end ?? '');
  if (record.kind === 'per_date' && Array.isArray(record.entries)) {
    return record.entries.map((entry: { date?: string; start?: string; end?: string }) => {
      const end = entry.end?.startsWith('24:') ? '翌日 00:' + entry.end.slice(3) : entry.end;
      return [entry.date, [entry.start, end].filter(Boolean).join('－')].filter(Boolean).join(' ');
    }).join('；');
  }
  if (typeof record.provision === 'string') {
    const quantity = typeof record.quantity === 'number' ? ` × ${record.quantity}` : '';
    const provision=record.provision==='included_free'?'主辦免費提供':record.provision==='self_provided'?'需自備':String(record.detail ?? record.type ?? '設備');
    return `${provision}${quantity}`;
  }
  if (typeof record.start === 'string' && typeof record.end === 'string') return `${record.start}－${record.end}`;
  return '保留原文供人工確認';
};

interface CandidateReviewCardProps {
  candidate: FieldCandidate<unknown>;
  evidence: EvidenceSpan[];
  currentValue: unknown;
  selectedValue?: string;
  disabled: boolean;
  onToggleDirect: (candidateId: string, checked: boolean) => void;
  onChooseOption: (candidate: FieldCandidate<unknown>, optionId: string, optionIndex: number) => void;
}

function CandidateReviewCard({
  candidate,
  evidence,
  currentValue,
  selectedValue,
  disabled,
  onToggleDirect,
  onChooseOption,
}: CandidateReviewCardProps) {
  const canApplyDirectly = candidate.applyPolicy === 'eligible';
  const needsChoice = candidate.applyPolicy === 'requires_option';
  const hasExisting = hasCurrentValue(currentValue);

  return (
    <article className={cn(
      'min-w-0 rounded-2xl border p-3 sm:p-4',
      candidate.applyPolicy === 'never' ? 'border-primary/10 bg-muted/25' : 'border-primary/15 bg-atelier-paper',
    )}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-foreground">
            {FIELD_LABELS[candidate.field] ?? '提醒'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{candidate.field==='notes'&&candidate.applyPolicy==='never'&&candidate.status==='unsupported'?'僅供參考，請核對原文':STATUS_LABELS[candidate.status]}</p>
        </div>
        {candidate.applyPolicy === 'requires_extra_confirmation' ? (
        <p className="mt-2 text-xs leading-5 text-muted-foreground">這些日期是可參加的場次，尚未確認實際出席日期，請手動選擇。</p>
      ) : null}

      {hasExisting && (canApplyDirectly || needsChoice) ? (
          <span className="rounded-full bg-soft-yellow px-2.5 py-1 text-[11px] font-medium text-secondary">
            保留原有內容（除非你勾選）
          </span>
        ) : null}
      </div>

      {needsChoice && candidate.options ? (
        <fieldset className="mt-3 space-y-2">
          <legend className="sr-only">選擇{FIELD_LABELS[candidate.field] ?? '候選值'}</legend>
          {candidate.options.map((option, index) => (
            <label key={option.id} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl border border-primary/10 px-3 py-2.5 hover:border-primary/30">
              <input
                type="radio"
                name={candidate.id}
                value={option.id}
                checked={selectedValue === option.id}
                onChange={() => onChooseOption(candidate, option.id, index)}
                disabled={disabled}
                className="mt-0.5 h-4 w-4 border-primary/30 text-primary focus:ring-primary/40"
              />
              <span className="min-w-0 break-words text-sm leading-5 text-foreground">{formatValue(option.value)}</span>
            </label>
          ))}
          {selectedValue ? (
            <button type="button" disabled={disabled} className="min-h-11 px-2 text-sm font-medium text-primary underline underline-offset-4" onClick={()=>onToggleDirect(candidate.id,false)}>
              不帶入此方案
            </button>
          ) : null}
        </fieldset>
      ) : canApplyDirectly ? (
        <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-3 rounded-xl py-2">
          <input
            type="checkbox"
            aria-label={`套用${FIELD_LABELS[candidate.field] ?? '候選值'}`}
            checked={selectedValue === DIRECT_SELECTION}
            onChange={event => onToggleDirect(candidate.id, event.target.checked)}
            disabled={disabled}
            className="mt-0.5 h-5 w-5 shrink-0 rounded border-primary/30 text-primary focus:ring-primary/40"
          />
          <span className="min-w-0 break-words text-sm leading-6 text-foreground">{formatValue(candidate.value)}</span>
        </label>
      ) : (
        <div className="mt-3 flex min-h-11 items-start gap-3 py-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-secondary" aria-hidden="true" />
          <p className="min-w-0 break-words text-sm leading-6 text-foreground">{formatValue(candidate.value)}</p>
        </div>
      )}

      {hasExisting && candidate.applyPolicy !== 'never' ? (
        <p className="mt-3 rounded-xl bg-soft-yellow/55 px-3 py-2 text-xs leading-5 text-secondary">
          若勾選帶入，將取代目前的「{formatValue(currentValue)}」。
        </p>
      ) : null}

      {evidence.length > 0 ? (
        <details className="mt-3 text-xs text-muted-foreground">
          <summary className="min-h-11 cursor-pointer py-3 font-medium text-primary">查看資訊來源</summary>
          <div className="mt-1 space-y-1 border-l-2 border-primary/15 pl-3">
            {evidence.map(item => <p key={item.id} className="whitespace-pre-wrap break-words leading-5">{item.text}</p>)}
          </div>
        </details>
      ) : null}
    </article>
  );
}

export function MarketTextImportPanel({
  inputText,
  currentValues,
  disabled = false,
  onInputTextChange,
  onApply,
}: MarketTextImportPanelProps) {
  const [draft, setDraft] = useState<ParsedMarketDraft | null>(null);
  const sourceInputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const reviewHeadingRef = useRef<HTMLHeadingElement>(null);
  const analysisLock = useRef(false);
  const savedReviewScroll = useRef(0);
  const resetReviewScroll = useRef(true);
  const [sourceExpanded,setSourceExpanded]=useState(true);
  const [clipboard,setClipboard]=useState<{text:string;structure:ClipboardStructure}|null>(null);
  const [receiptReview,setReceiptReview]=useState<ReceiptReview|null>(null);
  const [receiptAnswers,setReceiptAnswers]=useState<ReceiptAnswers>({zone:null,quantities:{}});
  const [receiptConfirmed,setReceiptConfirmed]=useState(false);
  const resetReceipt=()=>{setReceiptReview(null);setReceiptAnswers({zone:null,quantities:{}});setReceiptConfirmed(false);};
  const [analyzedText, setAnalyzedText] = useState('');
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [diagnostic, setDiagnostic] = useState<string | null>(null);
  const [suggestedFocus, setSuggestedFocus] = useState<{ source: string; range: LongMarketFocus } | null>(null);
  const [focusedResult, setFocusedResult] = useState(false);
  const [registrationPreview, setRegistrationPreview] = useState<ReturnType<typeof buildRegistrationPreview> | null>(null);

  const selectedEvent = useMemo(
    () => draft?.events.find(event => event.id === selectedEventId) ?? null,
    [draft, selectedEventId],
  );
  const evidenceById = useMemo(
    () => new Map(draft?.evidence.map(evidence => [evidence.id, evidence]) ?? []),
    [draft],
  );
  const resultIsStale = Boolean(draft && analyzedText !== inputText);
  const showMobileReview = Boolean(draft?.events.length && !sourceExpanded && !resultIsStale && !isAnalyzing);
  useEffect(() => {
    if (!showMobileReview) return;
    // Only move the local scroll surface, never the background page.
    if (scrollRef.current) scrollRef.current.scrollTop = resetReviewScroll.current ? 0 : savedReviewScroll.current;
    if (resetReviewScroll.current) reviewHeadingRef.current?.focus({ preventScroll: true });
    resetReviewScroll.current = false;
  }, [showMobileReview]);
  const toggleSource = () => {
    if (showMobileReview) {
      savedReviewScroll.current = scrollRef.current?.scrollTop ?? 0;
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
      setSourceExpanded(true);
    } else {
      sourceInputRef.current?.blur();
      setSourceExpanded(false);
    }
  };
  const groups = selectedEvent ? groupImportCandidates(selectedEvent) : null;
  const selectionPreview = selectedEvent && !resultIsStale && !isAnalyzing ? previewImportSelection(selectedEvent,selections,currentValues) : null;

  const reviewSummary = selectedEvent ? buildPresentationSummary(selectedEvent,currentValues,selectionPreview?.patch.appliedCandidateIds??[],!resultIsStale?registrationPreview?.pendingFields:[]) : null;

  const selectEvent = (event: ParsedMarketEvent) => {
    if (disabled || isAnalyzing || resultIsStale) return;
    setSelectedEventId(event.id);
    setSelections(focusedResult ? {} : defaultSelections(event, currentValues));
    setMessage(null);
  };

  const handleAnalyze = async (focus?: LongMarketFocus) => {
    if (disabled || isAnalyzing || analysisLock.current) return;
    if (!inputText.trim()) {
      setMessage('請先貼上市集資訊。');
      return;
    }
    // Dismiss the soft keyboard before changing the layout or disabling the input.
    analysisLock.current = true;
    resetReviewScroll.current = true;
    savedReviewScroll.current = 0;
    sourceInputRef.current?.blur();
    setSourceExpanded(true);
    setIsAnalyzing(true);
    setMessage(null);
    setDiagnostic(null);
    setSuggestedFocus(null);
    setFocusedResult(false);
    setRegistrationPreview(null);
    resetReceipt();
    setDraft(null);
    setSelectedEventId(null);
    setSelections({});
    let stage: '載入解析器' | '核心分析' | '欄位確認' | '補充報名資訊' = '載入解析器';
    try {
      const { parseMarketText } = await import('@/lib/market-text-import/parser');
      stage = '核心分析';
      const request = { inputText, referenceDate: localReferenceDate(), locale: 'zh-TW' as const };
      const response = focus
        ? (await import('@/lib/market-text-import/long-document')).parseFocusedMarketText(request, focus)
        : parseMarketText(request);
      if (response.ok === false) {
        setDraft(null);
        setDiagnostic('核心分析／'+response.error.code);
        if (!focus && response.error.code === 'input_too_long') {
          const { findLongMarketFocus } = await import('@/lib/market-text-import/long-document');
          const range = findLongMarketFocus(inputText);
          if (range) {
            setSuggestedFocus({ source: inputText, range });
            setMessage('原文較長，已找到一段可能的活動資訊。請先核對再分析。');
            return;
          }
        }
        setMessage(response.error.code === 'input_too_long' ? '貼上的內容過長或無法安全分段，請只保留本次市集資訊。' : '目前無法分析這段文字。');
        return;
      }
      stage = '欄位確認';
      setDraft(response.draft);
      setSourceExpanded(response.draft.events.length===0);
      setFocusedResult(Boolean(focus));
      setAnalyzedText(inputText);
      const event = response.draft.events.length === 1 ? response.draft.events[0] : null;
      // Core review must remain available if optional supplemental analysis fails.
      // Never preselect a financial/equipment candidate on a failed supplement.
      const isCore = (field:string) => ['name','location','dates','operatingStartTime','operatingEndTime','earlyEntryTime','checkInTime'].includes(field);
      const defaults=event && !focus ? defaultSelections(event,currentValues) : {};
      setSelectedEventId(event?.id ?? null);
      setSelections(event ? Object.fromEntries(Object.entries(defaults).filter(([id])=>event.candidates.some(c=>c.id===id&&isCore(c.field)))) : {});
      setDiagnostic('核心分析／'+response.draft.disposition+'／'+response.draft.readiness+'／'+Object.keys(defaults).length+' 個可預選欄位');
      setMessage(response.draft.disposition === 'reject'
        ? '這段文字看起來不是可新增的市集，沒有產生可套用欄位。'
        : response.draft.events.length===0?'目前未找到可套用的活動，請核對原文。':null);
      stage = '補充報名資訊';
      if(event && !focus && response.draft.disposition==='single_candidate'&&response.draft.warnings.some(w=>w.code==='registration_submitted_not_admitted')){
        setReceiptReview(buildReceiptReview(inputText,clipboard?.text===inputText?clipboard.structure:null));
      } else if(event && !focus && response.draft.disposition==='single_candidate'){
        const { readRegistrationSelections }=await import('@/lib/market-text-import/selected-registration');
        const { linkRegistrationFees }=await import('@/lib/market-text-import/linked-registration-fees');
        const dateCandidates=event.candidates.filter(c=>c.field==='dates'&&c.applyPolicy==='eligible');
        const dateValue=dateCandidates.length===1?dateCandidates[0].value:null;
        const days=dateValue&&typeof dateValue==='object'&&'kind' in dateValue&&dateValue.kind==='selected_dates'&&'dates' in dateValue&&Array.isArray(dateValue.dates)?dateValue.dates.length:undefined;
        const selected=readRegistrationSelections(inputText);
        const ledger=linkRegistrationFees(inputText,days);
        if(selected.selections.length||ledger.hasLedger)setRegistrationPreview(buildRegistrationPreview(selected,ledger,event));
      }
      setSelections(defaults);
    } catch {
      console.error('分析市集文字失敗。',stage);
      setDiagnostic(stage+'／處理失敗');
      if(stage==='補充報名資訊'){
        setRegistrationPreview(null);
        resetReceipt();
        setMessage('基本欄位已分析；補充報名資訊未完成，請先核對基本欄位。費用與設備請勿依未完成的分析套用。');
        // Remove all non-core candidates from the failed review, including
        // manual selection, rather than merely clearing default selections.
        setDraft(previous=>previous?{...previous,events:previous.events.map(event=>{
          const candidates=event.candidates.map(c=>['name','location','dates','operatingStartTime','operatingEndTime','earlyEntryTime','checkInTime'].includes(c.field)?c:{...c,applyPolicy:'never' as const,status:'unsupported' as const});
          return {...event,candidates};
        })}:null);
      }else{
        setMessage('分析沒有完成，原文與表單內容都已保留，請再試一次。');
      }
    } finally {
      analysisLock.current = false;
      setIsAnalyzing(false);
    }
  };

  const handleChooseOption = (
    candidate: FieldCandidate<unknown>,
    optionId: string,
    optionIndex: number,
  ) => {
    if (!selectedEvent) return;
    setSelections(previous => {
      const next = { ...previous, [candidate.id]: optionId };
      const option = candidate.options?.[optionIndex];
      for (const linkedCandidateId of option?.linkedCandidateIds ?? []) {
        if (linkedCandidateId === candidate.id) continue;
        const linkedCandidate = selectedEvent.candidates.find(item => item.id === linkedCandidateId);
        const linkedOption = linkedCandidate?.options?.[optionIndex];
        if (linkedCandidate && linkedOption) next[linkedCandidate.id] = linkedOption.id;
      }
      return next;
    });
    setMessage(null);
  };

  const handleApply = () => {
    if (disabled || isAnalyzing || !selectedEvent || resultIsStale) return;
    if (!selectionPreview || selectionPreview.blockedIds.length) {
      setMessage('部分勾選項目與場次或其他選項不一致，請取消不適用的項目或調整選擇。');
      return;
    }
    const patch=selectionPreview.patch;
    if (patch.appliedCandidateIds.length === 0) {
      setMessage('請至少勾選一個可套用欄位。');
      return;
    }
    onApply(patch,{selectedCount:reviewSummary?.selectedCount??0,feePending:reviewSummary?.feePending??[]});
  };

  const smartPatch=receiptReview&&!resultIsStale&&selectionPreview&&!selectionPreview.blockedIds.length?buildConfirmedReceiptPatch(receiptReview,receiptAnswers,selectionPreview.patch,currentValues,receiptConfirmed):null;
  const smartCoreReady=Boolean(receiptReview&&!resultIsStale&&selectionPreview&&!selectionPreview.blockedIds.length&&canConfirmReceiptCore(receiptReview,receiptAnswers,selectionPreview.patch,currentValues));
  const handleSmartApply=()=>{
    if(!smartPatch||resultIsStale||disabled||isAnalyzing)return;
    const pending=(reviewSummary?.feePending??[]).filter(field=>!smartPatch.resolved.includes(field));
    onApply(smartPatch.patch,{selectedCount:(reviewSummary?.selectedCount??0)+smartPatch.fields.length,feePending:pending});
  };
  const selectedCount = reviewSummary?.selectedCount ?? 0;
  const warnings = draft?.warnings ?? [];
  const sensitiveSpanCount = draft?.sensitiveSpans.length ?? 0;

  const renderCandidates = (candidates: FieldCandidate<unknown>[]) => (
    candidates.map(candidate => (
            <CandidateReviewCard
              key={candidate.id}
              candidate={candidate}
              evidence={candidate.evidenceIds.map(id => evidenceById.get(id)).filter((item): item is EvidenceSpan => Boolean(item))}
              currentValue={candidate.field === 'warning_only' ? undefined : pairedCurrentValue(candidate.field,currentValues)}
              selectedValue={selections[candidate.id]}
              disabled={disabled || isAnalyzing || resultIsStale}
              onToggleDirect={(candidateId, checked) => {
                setSelections(previous => {
                  const next = { ...previous };
                  if (checked) next[candidateId] = DIRECT_SELECTION;
                  else {
                    delete next[candidateId];
                    const current=selectedEvent?.candidates.find(c=>c.id===candidateId);
                    const option=current?.options?.find(o=>o.id===previous[candidateId]);
                    for(const id of option?.linkedCandidateIds??[]) {
                      if(id===candidateId)continue;
                      delete next[id];
                    }
                  }
                  return next;
                });
                setMessage(null);
              }}
              onChooseOption={handleChooseOption}
            />
          ))
  );

  return (
    <section className="market-import-workspace min-w-0" aria-labelledby="market-text-import-heading" data-mobile-stage={showMobileReview ? "review" : "source"} data-local-draft="">
      <div ref={scrollRef} className="market-import-scroll min-w-0 space-y-4">
      <div className="market-import-intro flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-atelier-paper text-primary shadow-sm">
          <ClipboardPaste className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id="market-text-import-heading" className="text-base font-semibold text-foreground">從市集資訊帶入</h3>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            貼上本次市集的招募、報名或錄取資訊，確認結果後即可填入表單。
          </p>
        </div>
      </div>

      <ol className="grid grid-cols-3 gap-2 rounded-xl border border-primary/10 p-3 text-xs leading-5 sm:text-sm" aria-label="帶入市集資訊步驟">
        <li aria-current={!showMobileReview?'step':undefined} className={!showMobileReview?'font-semibold text-primary':'text-muted-foreground'}>1. 貼上資訊</li>
        <li aria-current={showMobileReview?'step':undefined} className={showMobileReview?'font-semibold text-primary':'text-muted-foreground'}>2. 確認結果</li>
        <li className="text-muted-foreground">3. 帶入表單</li>
      </ol>
      <div className={cn('grid min-w-0 gap-4',draft&&'lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start')}>
        <aside className="market-import-source min-w-0 rounded-2xl border border-primary/10 bg-atelier-paper p-3 sm:p-4 lg:sticky lg:top-0">
          {draft?.events.length?<button type="button" disabled={disabled||isAnalyzing||resultIsStale} aria-expanded={sourceExpanded||resultIsStale} aria-controls="market-import-source" className="flex min-h-11 w-full items-center justify-between gap-2 text-sm font-semibold text-primary lg:hidden" onClick={toggleSource}>{resultIsStale?'原文已修改，請重新分析':sourceExpanded?'返回解析結果':'查看或修改原始資訊'}<span aria-hidden="true">{sourceExpanded||resultIsStale?'−':'+'}</span></button>:null}
          <div id="market-import-source" className={cn(showMobileReview?'hidden lg:block':'block')}>
      <label htmlFor="market-text-import-input" className="mt-4 block text-sm font-medium text-foreground">
        市集原文
      </label>
      <textarea
        id="market-text-import-input"
        ref={sourceInputRef}
        value={inputText}
        onPaste={event=>{
          const paste=readMarketPaste(event.clipboardData);
          const allSelected=event.currentTarget.selectionStart===0&&event.currentTarget.selectionEnd===inputText.length;
          if(!paste.structure||!paste.text||(!allSelected&&inputText.length>0)){setClipboard(null);return;}
          event.preventDefault();
          onInputTextChange(paste.text);
          setClipboard({text:paste.text,structure:paste.structure});
          resetReceipt();setSuggestedFocus(null);setMessage('已取得剪貼簿文字與表格線索，分析後請核對實際選項。');
        }}
        onChange={event => {
          setClipboard(null);resetReceipt();
          onInputTextChange(event.target.value);
          setSuggestedFocus(null);
          setMessage(null);
          setDiagnostic(null);
        }}
        disabled={disabled || isAnalyzing}
        rows={8}
        placeholder="貼上招募資訊、錄取通知或報名資訊……"
        className="market-import-input mt-2 min-h-40 w-full max-w-full resize-y rounded-2xl border border-primary/15 bg-atelier-paper px-3 py-3 text-base leading-6 text-foreground shadow-sm outline-none placeholder:text-muted-foreground/65 focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:bg-muted/40"
      />
      <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-center gap-2 text-xs leading-5 text-muted-foreground">
          <ShieldCheck className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          原文只在此裝置分析，未完成草稿最多保留 30 分鐘；不會傳給 LLM、寫入市集或分析紀錄。
        </p>
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          {inputText ? (
            <Button
              variant="ghost"
              size="compact"
              disabled={disabled || isAnalyzing}
              onClick={() => {
                sourceInputRef.current?.blur();
                setSourceExpanded(true);
                setDiagnostic(null);
                setClipboard(null);resetReceipt();
                onInputTextChange('');
                setSuggestedFocus(null);
                setFocusedResult(false);
                setRegistrationPreview(null);
                setDraft(null);
                setSelectedEventId(null);
                setSelections({});
                setMessage(null);
              }}
            >
              清除原文
            </Button>
          ) : null}
          <Button
            variant="secondary"
            size="compact"
            leadingIcon={<Search className="h-4 w-4" aria-hidden="true" />}
            isLoading={isAnalyzing}
            disabled={disabled || isAnalyzing || !inputText.trim()}
            className="market-import-inline-analyze min-w-0 flex-1 sm:flex-none"
            onClick={() => handleAnalyze()}
          >
            {draft?'重新分析':'分析資訊'}
          </Button>
        </div>
      </div>

      {suggestedFocus && suggestedFocus.source === inputText ? (
        <div className="mt-4 space-y-3 rounded-2xl border border-primary/15 bg-atelier-paper p-4">
          <p className="text-sm font-semibold text-foreground">已找到可能的活動資訊區段</p>
          <p className="text-xs leading-5 text-muted-foreground">原文完整保留。這只是部分內容，其他段落的費用、設備或更正資訊不會自動帶入，請先核對。</p>
          <pre className="max-h-60 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-muted/25 p-3 text-xs leading-5 text-foreground">{suggestedFocus.range.text}</pre>
          <Button variant="secondary" size="compact" disabled={disabled || isAnalyzing} onClick={() => handleAnalyze(suggestedFocus.range)}>確認並分析此區段</Button>
        </div>
      ) : null}

          </div>
        </aside>
        <div className="market-import-review min-w-0 space-y-4" aria-busy={isAnalyzing}>
      <h3 ref={reviewHeadingRef} tabIndex={-1} className="sr-only">解析結果</h3>
      {focusedResult && draft ? (
        <p className="mt-4 rounded-xl bg-soft-yellow/55 p-3 text-sm leading-6 text-secondary">本次僅分析你確認的活動區段。請核對整份原文後手動勾選欄位，費用與設備需另外確認。</p>
      ) : null}

      {draft?.events.length && draft.events.length > 1 ? (
        <fieldset className="mt-5 rounded-2xl border border-primary/15 bg-atelier-paper p-4">
          <legend className="px-1 text-sm font-semibold text-foreground">這段文字包含多個活動，請選擇本次要新增的市集</legend>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {draft.events.map(event => (
              <label key={event.id} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-primary/10 px-3 py-2.5 hover:border-primary/30">
                <input
                  type="radio"
                  name="market-text-import-event"
                  checked={selectedEventId === event.id}
                  onChange={() => selectEvent(event)}
                  disabled={disabled||isAnalyzing||resultIsStale}
                  className="h-5 w-5 shrink-0 border-primary/30 text-primary focus:ring-primary/40"
                />
                <span className="min-w-0 break-words text-sm text-foreground">{event.label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}

      {selectedEvent ? (
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-foreground">確認要帶入的欄位</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">勾選正確資訊；未勾選的欄位會保留原本內容。</p>
              {!resultIsStale&&reviewSummary?<div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-xl border border-primary/10 p-3"><p className="text-xl font-semibold tabular-nums text-primary">{selectedCount}</p><p className="text-xs text-muted-foreground">本次帶入欄位</p></div>
                <div className="rounded-xl border border-primary/10 p-3"><p className="text-xl font-semibold tabular-nums text-secondary">{reviewSummary.pendingCount}</p><p className="text-xs text-muted-foreground">需自行確認欄位</p></div>
              </div>:null}
            </div>
            {sensitiveSpanCount > 0 ? (
              <span className="rounded-full bg-soft-yellow px-2.5 py-1 text-[11px] font-medium text-secondary">偵測到可能的私人內容</span>
            ) : null}
          </div>

          {reviewSummary && reviewSummary.missingCore.length > 0 && (
            <p className="rounded-xl bg-soft-yellow/55 p-3 text-sm leading-6 text-secondary">
              尚未找到可帶入的必填資訊：{reviewSummary.missingCore.map(field => FIELD_LABELS[field]).join('、')}。目前沒有可直接帶入的值，請核對原文或手動填寫。
            </p>
          )}

          {resultIsStale ? (
            <p className="rounded-xl border border-status-warning-border bg-status-warning-bg p-3 text-sm text-status-warning-text" role="status">
              原文已變更，請重新分析後再套用。
            </p>
          ) : null}

          {!resultIsStale&&warnings.some(w=>w.code==='registration_submitted_not_admitted')?<div className="rounded-xl border border-status-warning-border bg-status-warning-bg p-3 text-sm leading-6 text-status-warning-text" role="status"><strong>這是報名回覆，尚未確認錄取</strong><p>已勾選的報名日期可帶入；費用為公開價目，請以錄取通知為準。{warnings.some(w=>w.code==='registration_zone_unconfirmed')?' 攤位區域尚未確認。':''}{warnings.some(w=>w.code==='registration_marks_missing')?' 請核對原表單的勾選及設備數量。':''}</p></div>:null}
          {receiptReview&&!resultIsStale?<SmartReceiptReview model={receiptReview} answers={receiptAnswers} onChange={setReceiptAnswers} confirmed={receiptConfirmed} onConfirm={setReceiptConfirmed} disabled={disabled||isAnalyzing||resultIsStale} canApply={smartCoreReady&&!isAnalyzing} onApply={handleSmartApply} preservesExisting={(['boothCost','deposit','umbrellaRental','tableRental','chairRental'] as const).some(f=>hasCurrentValue(pairedCurrentValue(f,currentValues)))}/>:null}
          {groups?.basic.length ? (
            <section className="space-y-2" aria-label="市集基本資訊">
              <h4 className="pt-2 text-sm font-semibold text-foreground">可帶入的市集基本資訊</h4>
              <div className="grid gap-2 sm:grid-cols-2">{renderCandidates(groups.basic)}</div>
            </section>
          ) : null}
          {!resultIsStale && registrationPreview ? (
            <section className="space-y-3 rounded-2xl border border-primary/15 bg-atelier-paper p-4" aria-labelledby="registration-preview-heading">
              <div>
                <h4 id="registration-preview-heading" className="text-sm font-semibold text-foreground">實際報名與勾選項目</h4>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">{registrationPreview.status} · 以下是原文的報名內容，只有你勾選的欄位才會帶入。</p>
              </div>
              {registrationPreview.missingMarks ? <p className="text-sm text-secondary">原文勾選標記不完整，請核對報名表。</p> : null}
              {registrationPreview.rows.map(row=>(
                <div key={row.item} className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 border-t border-primary/10 pt-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium text-foreground">{row.label}{row.answer?' · '+row.answer:''}</p>
                    <p className="mt-1 text-xs leading-5 text-muted-foreground">{row.disposition}</p>
                  </div>
                  <span className="text-sm text-foreground">{row.state}</span>
                </div>
              ))}
              {registrationPreview.hasLedger ? (
                <div className="space-y-3 border-t border-primary/15 pt-3" aria-label="費用核對結果">
                  <div className={cn('rounded-xl border p-3 text-sm leading-6',registrationPreview.totalStatus==='matched'?'border-primary/15 bg-muted/25':'border-status-warning-border bg-status-warning-bg text-status-warning-text')} role="status">
                    <p className="flex items-center gap-2 font-semibold">{registrationPreview.totalStatus==='matched'?<Check className="h-4 w-4 shrink-0" aria-hidden="true"/>:<AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true"/>}{registrationPreview.heading}</p>
                    <p className="mt-1">{registrationPreview.explanation}</p>
                  </div>
                  <h5 className="text-sm font-semibold text-foreground">已辨識的費用明細</h5>
                  {registrationPreview.fees.map(fee=>(
                    <div key={fee.item} className="flex items-start justify-between gap-3 border-b border-primary/10 pb-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-foreground">{fee.label}</p>
                        {fee.unitPrice!==undefined&&fee.unit!=='per_event'?<p className="text-xs leading-5 text-muted-foreground">NT$ {fee.unitPrice.toLocaleString('zh-TW')}{fee.quantity?' × '+fee.quantity+' 件':''}{fee.days?' × '+fee.days+' 天':''}</p>:null}
                        {registrationPreview.totalStatus==='matched'||fee.total===undefined||!fee.field?<p className="text-xs leading-5 text-muted-foreground">{fee.disposition}</p>:null}
                      </div>
                      <span className="shrink-0 tabular-nums">{fee.total===undefined?'未確認':'NT$ '+fee.total.toLocaleString('zh-TW')}</span>
                    </div>
                  ))}
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between gap-2"><dt>系統計算合計</dt><dd className="font-medium tabular-nums">{registrationPreview.calculatedTotal===undefined?'無法完整計算':'NT$ '+registrationPreview.calculatedTotal.toLocaleString('zh-TW')}</dd></div>
                    <div className="flex justify-between gap-2"><dt>原文應繳金額</dt><dd className="font-medium tabular-nums">{registrationPreview.declaredTotal===undefined?'未確認':'NT$ '+registrationPreview.declaredTotal.toLocaleString('zh-TW')}</dd></div>
                    {registrationPreview.mismatch&&registrationPreview.difference!==undefined?<div className="flex items-center justify-between gap-2 border-t border-primary/15 pt-2 font-semibold text-status-warning-text"><dt>金額差異</dt><dd className="text-lg tabular-nums">NT$ {registrationPreview.difference.toLocaleString('zh-TW')}</dd></div>:null}
                  </dl>
                  {registrationPreview.totalStatus!=='matched'?<p className="border-t border-primary/10 pt-3 text-sm leading-6"><strong>接下來怎麼做？</strong> 請核對主辦方的明細，再於新增市集表單手動填寫。其他已確認的資訊仍可帶入。</p>:null}
                </div>
              ) : null}
            </section>
          ) : null}

          {groups?.fees.length ? (
            <section className="space-y-2" aria-label="設備租借與費用">
              <h4 className="pt-2 text-sm font-semibold text-foreground">設備租借與費用</h4>
              <div className="grid gap-2 sm:grid-cols-2">{renderCandidates(groups.fees)}</div>
            </section>
          ) : null}
          {groups?.review.length ? (
            <details open={!receiptReview&&!resultIsStale&&warnings.some(w=>w.code==='registration_submitted_not_admitted')||undefined} className="rounded-2xl border border-primary/10 bg-atelier-paper p-3">
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold text-foreground">其他需要確認的資訊</summary>
              <div className="space-y-2">{renderCandidates(groups.review)}</div>
            </details>
          ) : null}


          {warnings.length > 0 ? (
            <details className="rounded-2xl border border-primary/10 bg-atelier-paper p-4">
              <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium text-foreground">
                查看 {warnings.length} 項分析提醒
              </summary>
              <ul className="mt-2 space-y-2 text-xs leading-5 text-muted-foreground">
                {warnings.map(warning => (
                  <li key={warning.id}>• {WARNING_LABELS[warning.code] ?? '請依原文確認這項資訊。'}</li>
                ))}
              </ul>
            </details>
          ) : null}

          {selectionPreview && selectionPreview.blockedIds.length>0 ? (
            <div className="rounded-xl border border-status-warning-border bg-status-warning-bg p-3 text-sm text-status-warning-text" role="status">
              <p>有 {selectionPreview.blockedIds.length} 個已勾選項目不能套用：{selectedEvent.candidates.filter(c=>selectionPreview.blockedIds.includes(c.id)).map(c=>FIELD_LABELS[c.field]).join('、')}。請核對場次、取消衝突選項，或取消這些勾選。</p>
              <Button variant="secondary" size="compact" disabled={disabled || isAnalyzing || resultIsStale} onClick={()=>{
                setSelections(previous=>Object.fromEntries(Object.entries(previous).filter(([id])=>!selectionPreview.blockedIds.includes(id))));
                setMessage(null);
              }}>取消衝突的勾選</Button>
            </div>
          ) : null}
        </div>
      ) : null}
        </div>
      </div>

      <p className="text-xs leading-5 text-muted-foreground" role="status">文字解析 V2.4.1{diagnostic?' · '+diagnostic:''}</p>
      {message ? (
        <p className="rounded-xl bg-atelier-paper px-3 py-2 text-sm leading-6 text-foreground" role="status" aria-live="polite">
          {message}
        </p>
      ) : null}
      </div>
      {!showMobileReview ? <div className="market-import-source-actions border-t border-primary/15 bg-atelier-paper" aria-label="分析操作">
        <Button type="button" isLoading={isAnalyzing} disabled={disabled || isAnalyzing || !inputText.trim()} onClick={() => handleAnalyze()} leadingIcon={<Search className="h-4 w-4" aria-hidden="true"/>}>
          {isAnalyzing?'正在分析…':draft?'重新分析':'分析資訊'}
        </Button>
      </div> : null}
      {selectedEvent?<div className="market-import-actions sticky bottom-0 z-10 flex flex-col gap-2 border-t border-primary/15 bg-atelier-paper px-3 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs leading-5 text-muted-foreground">{resultIsStale?'請先重新分析':`本次帶入 ${selectedCount} 個欄位`}。帶入後仍可修改，不會直接建立市集。</p>
        <Button type="button" onClick={handleApply} disabled={disabled||isAnalyzing||resultIsStale||selectedCount===0||Boolean(selectionPreview?.blockedIds.length)} leadingIcon={<Check className="h-4 w-4" aria-hidden="true"/>}>{receiptReview?'只帶入基本資訊':'帶入已確認的資訊'}</Button>
      </div>:null}
    </section>
  );
}
