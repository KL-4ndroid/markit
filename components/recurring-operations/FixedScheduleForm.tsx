'use client';

import { MapPin, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { focusFirstInvalidField } from '@/components/ui/focusFirstInvalidField';
import { Button } from '@/components/ui/Button';
import { DatePicker } from '@/components/ui/DatePicker';
import { FormField } from '@/components/ui/FormField';
import { FormSectionDisclosure } from '@/components/ui/FormSectionDisclosure';
import { WeekdaySelector } from './WeekdaySelector';
import { FullScreenForm } from '@/components/ui/FullScreenForm';
import { TimePicker } from '@/components/ui/TimePicker';
import { MarketRegionField } from '@/components/markets/MarketRegionField';
import { CreationDraftClose } from '@/components/ui/CreationDraftClose';
import { useCreationDraft } from '@/hooks/useCreationDraft';
import { emptyWeeklyDraft, isWeeklyDraft } from '@/lib/creation-drafts';
import {
  createOperationSchedule,
  createVenue,
  ensureScheduledMarkets,
  toDateKeyInTimeZone,
} from '@/lib/recurring-operations';
import { useRoleContext } from '@/lib/role-context';
import { DraftSubmit } from '@/components/auth/DraftSubmit';
import { useAuth } from '@/lib/supabase/auth-context';

interface FixedScheduleFormProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

type FieldErrors = Partial<Record<'venueName' | 'weekdays' | 'startTime' | 'endTime' | 'startDate' | 'endDate', string>>;

const inputClass = 'min-h-12 w-full min-w-0 max-w-full rounded-2xl border border-primary/15 bg-atelier-paper px-4 text-foreground shadow-sm outline-none transition hover:border-primary/30 focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:bg-muted/40';
const numberFields = [
  ['boothCost', '攤位費'], ['deposit', '保證金'],
  ['tableRental', '桌子租金'], ['chairRental', '椅子租金'], ['umbrellaRental', '傘具租金'],
  ['tableclothRental', '桌巾租金'], ['commissionRate', '營業額抽成（%）'],
] as const;

export function FixedScheduleForm(props: FixedScheduleFormProps) {
  const { user } = useAuth();
  const { isOwner, roleRefreshState } = useRoleContext();
  if (!roleRefreshState.shouldMountProtectedChildren || !isOwner) return null;
  if (!props.open || !user?.id) return null;
  return <WeeklyEditor key={user.id} {...props} ownerId={user.id} />;
}

function WeeklyEditor({ open, onClose, onSuccess, ownerId }: FixedScheduleFormProps & { ownerId: string }) {
  const { user } = useAuth();
  const { isOwner, roleRefreshState } = useRoleContext();
  const canSubmit = Boolean(user?.id && roleRefreshState.isAuthorizationFresh && roleRefreshState.permissions.isOwner);
  const timezone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Taipei', []);
  const today = useMemo(() => toDateKeyInTimeZone(new Date(), timezone), [timezone]);
  const draft = useCreationDraft('weekly-schedule', ownerId, () => emptyWeeklyDraft(today), isWeeklyDraft);
  const { venueName, address, regionCode, weekdays, startTime, endTime, startDate, endDate, defaults } = draft.values;
  const update = (patch: Partial<typeof draft.values>) => draft.setValues(current => ({ ...current, ...patch }));
  const updateDefaults = (patch: Partial<typeof defaults>) =>
    draft.setValues(current => ({ ...current, defaults: { ...current.defaults, ...patch } }));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // Run after React commits the inline validation messages and aria-invalid.
  useEffect(() => {
    if (Object.keys(errors).length > 0) focusFirstInvalidField(formRef.current);
  }, [errors]);

  const handleClose = () => {
    if (isSubmitting) return;
    if (draft.dirty) draft.setConfirmClose(true);
    else onClose();
  };

  const validate = (): FieldErrors => {
    const next: FieldErrors = {};
    if (!venueName.trim()) next.venueName = '請輸入營業據點名稱';
    if (weekdays.length === 0) next.weekdays = '請至少選擇一個星期';
    if (!/^\d{2}:\d{2}$/.test(startTime)) next.startTime = '請選擇開始時間';
    if (!/^\d{2}:\d{2}$/.test(endTime)) next.endTime = '請選擇結束時間';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) next.startDate = '請選擇起始日期';
    if (endDate && endDate < startDate) next.endDate = '結束日期不可早於起始日期';
    return next;
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit || isSubmitting) return;
    const nextErrors = validate();
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;
    if (roleRefreshState.stage !== 'ready' || !isOwner || !user?.id) {
      setSubmitError('權限狀態已變更，請重新整理後再試。');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const venueId = await createVenue({
        name: venueName.trim(),
        address: address.trim() || undefined,
        ...(regionCode ? { regionCode } : {}),
        status: 'active',
      });
      await createOperationSchedule({
        venueId,
        name: `${venueName.trim()}固定營業`,
        timezone,
        recurrence: {
          frequency: 'weekly', interval: 1, weekdays: [...weekdays].sort((a, b) => a - b),
          startDate, endDate: endDate || undefined,
        },
        startTime,
        endTime,
        endsNextDay: endTime <= startTime,
        defaults,
        status: 'active',
      });
      draft.complete();
      try {
        await ensureScheduledMarkets({ ownerId: user.id, isOwner: true });
      } catch (materializationError) {
        console.error('固定安排已建立，但場次尚待自動補齊：', materializationError);
      }
      onClose();
      onSuccess?.();
    } catch (error) {
      console.error('建立固定安排失敗：', error);
      setSubmitError('固定安排尚未建立，請確認連線與權限後再試一次。');
    } finally {
      setIsSubmitting(false);
    }
  };

  return <>
    <FullScreenForm
      fitVisibleViewport
      open={open}
      desktopWidth="focused"
      onClose={handleClose}
      eyebrow="固定營業"
      title="設定每週固定安排"
      dismissible={!isSubmitting}
      footer={(
        <>
          <Button variant="secondary" onClick={handleClose} disabled={isSubmitting} data-dialog-dismiss="">取消</Button>
          <DraftSubmit form="fixed-schedule-form" busy={isSubmitting} enabled={canSubmit} label="建立固定安排" />
        </>
      )}
    >
      <form ref={formRef} id="fixed-schedule-form" onSubmit={submit} noValidate data-local-draft="">
        {draft.failed ? <p role="alert">草稿暫時無法儲存，請先留在此頁。</p>
          : draft.restored && <p role="status">已恢復固定營業草稿，請確認起始日期與時間。</p>}
        <section className="japanese-surface-card space-y-5 p-5 sm:p-6" aria-labelledby="fixed-required-heading">
          <div className="flex items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-soft-pink text-primary">
              <MapPin className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 id="fixed-required-heading" className="font-semibold text-foreground">固定營業資訊</h3>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="fixed-venue-name" label="營業據點名稱" required error={errors.venueName}>
              {props => <input {...props} className={inputClass} value={venueName} onChange={event => update({ venueName: event.target.value })} disabled={isSubmitting} />}
            </FormField>
            <MarketRegionField id="fixed-regionCode" value={regionCode} onChange={regionCode => update({ regionCode })} disabled={isSubmitting} />
            <div className="sm:col-span-2">
              <FormField id="fixed-address" label="地點（選填）" hint="地標或地址皆可。">
                {props => <input {...props} className={inputClass} value={address} onChange={event => update({ address: event.target.value })} disabled={isSubmitting} />}
              </FormField>
            </div>
          </div>

          <FormField id="fixed-weekdays" label="每週星期" required error={errors.weekdays}>
            {props => (
              <WeekdaySelector fieldProps={props} label="每週營業日" weekdays={weekdays} disabled={isSubmitting}
                onToggle={day => update({ weekdays: weekdays.includes(day) ? weekdays.filter(value => value !== day) : [...weekdays, day] })} />
            )}
          </FormField>

          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="fixed-start-time" label="開始時間" required error={errors.startTime}>
              {props => <TimePicker {...props} value={startTime} onChange={startTime => update({ startTime })} className={inputClass} disabled={isSubmitting} />}
            </FormField>
            <FormField id="fixed-end-time" label="結束時間" required error={errors.endTime} hint={endTime <= startTime ? '將視為隔日結束。' : undefined}>
              {props => <TimePicker {...props} value={endTime} onChange={endTime => update({ endTime })} className={inputClass} disabled={isSubmitting} />}
            </FormField>
            <FormField id="fixed-start-date" label="起始日期" required error={errors.startDate}>
              {props => <DatePicker {...props} minDate={today} value={startDate} onChange={startDate => update({ startDate })} className={inputClass} disabled={isSubmitting} />}
            </FormField>
            <FormField id="fixed-end-date" label="結束日期" error={errors.endDate} hint="選填；留空表示持續進行。">
              {props => <DatePicker {...props} minDate={startDate} value={endDate} onChange={endDate => update({ endDate })} className={inputClass} disabled={isSubmitting} />}
            </FormField>
          </div>
        </section>

        <div className="mt-5">
          <FormSectionDisclosure title="更多預設" description="費用、設備與每次共用的備註" icon={SlidersHorizontal} tone="yellow">
            <div className="grid gap-4 sm:grid-cols-2">
              {numberFields.map(([field, label]) => (
                <FormField key={field} id={`fixed-${field}`} label={label}>
                  {props => <input {...props} type="number" inputMode="decimal" min="0" step={field === 'commissionRate' ? '0.1' : '1'} value={Number(defaults[field] || 0)} onChange={event => updateDefaults({ [field]: Number(event.target.value) })} className={inputClass} disabled={isSubmitting} />}
                </FormField>
              ))}
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {([['tableFree', '免費提供桌子'], ['chairFree', '免費提供椅子'], ['umbrellaFree', '免費提供傘具'], ['tableclothFree', '免費提供桌巾']] as const).map(([field, label]) => (
                <label key={field} className="flex min-h-11 items-center gap-3 rounded-xl border border-primary/10 bg-white/45 px-3 text-sm text-foreground">
                  <input type="checkbox" checked={Boolean(defaults[field])} onChange={event => updateDefaults({ [field]: event.target.checked })} disabled={isSubmitting} className="h-4 w-4 accent-primary" />
                  {label}
                </label>
              ))}
            </div>
            <FormField id="fixed-notes" label="備註模板">
              {props => <textarea {...props} rows={3} value={String(defaults.notes || '')} onChange={event => updateDefaults({ notes: event.target.value })} className={`${inputClass} mt-5 py-3`} disabled={isSubmitting} placeholder="每次營業都需要記得的事項" />}
            </FormField>
          </FormSectionDisclosure>
        </div>

        {submitError && <p className="mt-5 rounded-control border border-status-danger-border bg-status-danger-bg p-3 text-sm text-status-danger-text" role="alert">{submitError}</p>}
      </form>
    </FullScreenForm>
    <CreationDraftClose draft={draft} onClose={onClose} />
  </>;
}
