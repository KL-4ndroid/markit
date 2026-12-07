'use client';

import { changedRegistrationConditions, type MarketRegistrationConditions, type EquipmentAvailability } from '@/lib/markets/market-registration-conditions';
import { useSubscriptionExperience } from '@/components/subscription/SubscriptionExperienceProvider';

import { getMarketBoothFee, resolveMarketBoothFee } from '@/lib/markets/market-booth-fee';
import { MarketFeeConflictNotice } from './MarketFeeConflictNotice';
import { Clock, DollarSign, FileText, Package } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import {
  MarketBasicFields,
  MarketCostFields,
  MarketEquipmentFields,
  MarketNotesField,
  MarketTimelineFields,
  type MarketEquipmentField,
  type MarketEquipmentFreeField,
  type MarketTimelineField,
} from '@/components/markets/MarketFormFields';
import { Button } from '@/components/ui/Button';
import { FormSectionDisclosure } from '@/components/ui/FormSectionDisclosure';
import { FullScreenForm } from '@/components/ui/FullScreenForm';
import { updateMarket } from '@/lib/db/hooks';
import {
  calculateMarketDurationLabel,
  calculateMarketFixedCost,
  changedMarketFeeFields,
  deriveMarketDateBounds,
  getFirstMarketCoreError,
  hasMarketFormChanges,
  validateMarketCoreForm,
  type MarketCoreFormErrors,
} from '@/lib/markets/market-form';
import type { Market } from '@/types/db';
import type { MarketRegionCode } from '@/lib/markets/market-region';
import { MarketPaymentDeadlineFields } from './MarketPaymentDeadlineFields';
import { normalizePaymentDeadline, type MarketPaymentDeadline } from '@/lib/markets/market-payment-deadline';

interface EditMarketFormProps {
  isOpen: boolean;
  onClose: () => void;
  market: Market;
  onSuccess?: () => void;
  mode?: 'owner' | 'manager';
  markScheduleOverride?: boolean;
}

interface EditMarketFormValues {
  name: string;
  location: string;
  regionCode: MarketRegionCode | null;
  paymentDeadline: MarketPaymentDeadline | null;
  dates: string[];
  startDate: string;
  endDate: string;
  earlyEntryTime: string;
  checkInTime: string;
  operatingStartTime: string;
  operatingEndTime: string;
  boothCost: number;
  deposit: number;
  tableRental: number;
  chairRental: number;
  umbrellaRental: number;
  commissionRate: number;
  registrationConditions?: MarketRegistrationConditions;
  notes: string;
}

const FORM_ID = 'edit-market-form';
const FIELD_PREFIX = 'edit-market';

function getMarketDates(market: Market): string[] {
  if (market.dates?.length) return market.dates;
  return Array.from(new Set([market.startDate, market.endDate].filter(Boolean)));
}

function createEditMarketFormValues(market: Market): EditMarketFormValues {
  return {
    name: market.name,
    location: market.location,
    regionCode: market.regionCode ?? null,
    paymentDeadline: normalizePaymentDeadline(market.paymentDeadline) ?? null,
    dates: getMarketDates(market),
    startDate: market.startDate,
    endDate: market.endDate,
    earlyEntryTime: market.earlyEntryTime || '',
    checkInTime: market.checkInTime || '',
    operatingStartTime: market.operatingStartTime || '',
    operatingEndTime: market.operatingEndTime || '',
    boothCost: getMarketBoothFee(market),
    deposit: Number(market.deposit || 0),
    tableRental: Number(market.tableRental || 0),
    chairRental: Number(market.chairRental || 0),
    umbrellaRental: Number(market.umbrellaRental || 0),
    commissionRate: Number(market.commissionRate || 0),
    registrationConditions: market.registrationConditions,
    notes: market.notes || '',
  };
}

export function EditMarketForm({
  isOpen,
  onClose,
  market,
  onSuccess,
  mode = 'owner',
  markScheduleOverride = false,
}: EditMarketFormProps) {
  const { canRecord, isLoading: isPlanLoading } = useSubscriptionExperience();
  const isManagerMode = mode === 'manager';
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feeConfirmed, setFeeConfirmed] = useState(false);
  const feeConflict = resolveMarketBoothFee(market).conflict;
  const [tableFree, setTableFree] = useState(Boolean(market.tableFree));
  const [chairFree, setChairFree] = useState(Boolean(market.chairFree));
  const [umbrellaFree, setUmbrellaFree] = useState(Boolean(market.umbrellaFree));
  const [noEarlyEntry, setNoEarlyEntry] = useState(!market.earlyEntryEnabled);
  const [formData, setFormData] = useState<EditMarketFormValues>(() => createEditMarketFormValues(market));
  const [errors, setErrors] = useState<MarketCoreFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const hasChanges = (!isManagerMode && feeConflict && feeConfirmed) || hasMarketFormChanges({
    ...createEditMarketFormValues(market),
    tableFree: Boolean(market.tableFree), chairFree: Boolean(market.chairFree),
    umbrellaFree: Boolean(market.umbrellaFree), noEarlyEntry: !market.earlyEntryEnabled,
  }, { ...formData, tableFree, chairFree, umbrellaFree, noEarlyEntry });

  useEffect(() => {
    setFormData(createEditMarketFormValues(market));
    setFeeConfirmed(false);
    setTableFree(Boolean(market.tableFree));
    setChairFree(Boolean(market.chairFree));
    setUmbrellaFree(Boolean(market.umbrellaFree));
    setNoEarlyEntry(!market.earlyEntryEnabled);
    setErrors({});
    setSubmitError(null);
  }, [isOpen, market]);

  const handleChange = (
    field: keyof EditMarketFormValues,
    value: string | number | string[] | MarketPaymentDeadline | null,
  ) => {
    setFormData(previous => {
      const updated = { ...previous, [field]: value } as EditMarketFormValues;
      if (field === 'dates' && Array.isArray(value)) {
        Object.assign(updated, deriveMarketDateBounds(value));
      }
      return updated;
    });
    if (field === 'name' || field === 'location' || field === 'dates' || field === 'regionCode' || field === 'paymentDeadline') {
      setErrors(previous => {
        const next = { ...previous };
        delete next[field];
        return next;
      });
    }
    setSubmitError(null);
  };

  const handleEquipmentStatusChange = (field: MarketEquipmentFreeField, rentalField: MarketEquipmentField, status: EquipmentAvailability) => {
    if (field === 'tableFree') setTableFree(status === 'free');
    if (field === 'chairFree') setChairFree(status === 'free');
    if (field === 'umbrellaFree') setUmbrellaFree(status === 'free');
    setFormData(previous => ({
      ...previous,
      ...(status !== 'rental' ? { [rentalField]: 0 } : {}),
      registrationConditions: { ...previous.registrationConditions, [field]: status },
    }));
    setSubmitError(null);
  };

  const focusFirstError = (nextErrors: MarketCoreFormErrors) => {
    const firstError = getFirstMarketCoreError(nextErrors);
    if (!firstError) return;
    window.requestAnimationFrame(() => {
      document.getElementById(`${FIELD_PREFIX}-${firstError}`)?.focus();
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!hasChanges || isSubmitting) return;
    if (!isManagerMode && feeConflict && !feeConfirmed) {
      setSubmitError('舊報名費與攤位費金額不同，請先確認正確的攤位費金額。');
      return;
    }
    const nextErrors = validateMarketCoreForm(formData, { requireIdentity: !isManagerMode });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors);
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const managerUpdates = {
        dates: formData.dates,
        startDate: formData.startDate,
        endDate: formData.endDate,
        earlyEntryEnabled: !noEarlyEntry,
        earlyEntryTime: formData.earlyEntryTime,
        checkInTime: formData.checkInTime,
        operatingStartTime: formData.operatingStartTime,
        operatingEndTime: formData.operatingEndTime,
        notes: formData.notes.trim(),
      };
      const ownerUpdates = {
        name: formData.name.trim(),
        location: formData.location.trim(),
        ...(formData.regionCode !== (market.regionCode ?? null) ? { regionCode: formData.regionCode } : {}),
        ...(JSON.stringify(normalizePaymentDeadline(formData.paymentDeadline) ?? null) !== JSON.stringify(normalizePaymentDeadline(market.paymentDeadline) ?? null)
          ? { paymentDeadline: formData.paymentDeadline } : {}),
        dates: formData.dates,
        startDate: formData.startDate,
        endDate: formData.endDate,
        earlyEntryEnabled: !noEarlyEntry,
        earlyEntryTime: formData.earlyEntryTime,
        checkInTime: formData.checkInTime,
        operatingStartTime: formData.operatingStartTime,
        operatingEndTime: formData.operatingEndTime,
        ...changedMarketFeeFields(market, { ...formData, tableFree, chairFree, umbrellaFree }, feeConfirmed),
        ...changedRegistrationConditions(market.registrationConditions, formData.registrationConditions),
        notes: formData.notes.trim(),
        ...(markScheduleOverride ? { isScheduleOverride: true } : {}),
      };

      await updateMarket(market.id!, isManagerMode ? managerUpdates : ownerUpdates);
      toast.success('變更已保存在這台裝置', { description: '雲端送達狀態請查看同步提示。' });
      onClose();
      onSuccess?.();
    } catch (error) {
      console.error('更新市集失敗：', error);
      setSubmitError('變更尚未儲存，請確認連線後再試一次。');
    } finally {
      setIsSubmitting(false);
    }
  };

  const fixedCostTotal = canRecord && !isPlanLoading ? calculateMarketFixedCost({
    boothCost: formData.boothCost,
    tableRental: formData.tableRental,
    chairRental: formData.chairRental,
    umbrellaRental: formData.umbrellaRental,
    tableclothRental: market.tableclothRental,
    tableclothFree: market.tableclothFree,
    tableFree,
    chairFree,
    umbrellaFree,
  }) : undefined;
  const totalStartTime = noEarlyEntry ? formData.checkInTime : formData.earlyEntryTime;
  const operatingDuration = formData.operatingStartTime && formData.operatingEndTime
    ? calculateMarketDurationLabel(formData.operatingStartTime, formData.operatingEndTime)
    : '尚未設定';
  const totalDuration = totalStartTime && formData.operatingEndTime
    ? calculateMarketDurationLabel(totalStartTime, formData.operatingEndTime)
    : '尚未設定';

  return (
    <FullScreenForm
      fitVisibleViewport
      open={isOpen}
      desktopWidth="workspace"
      onClose={onClose}
      eyebrow="市集管理"
      title="編輯市集"
      description={isManagerMode ? '可調整營業日期、時間與現場備註。' : undefined}
      dismissible={!isSubmitting}
      footer={(
        <>
          <Button variant="secondary" onClick={onClose} disabled={isSubmitting}>
            取消
          </Button>
          <Button type="submit" form={FORM_ID} isLoading={isSubmitting} disabled={!hasChanges}>
            儲存變更
          </Button>
        </>
      )}
    >
      <form id={FORM_ID} onSubmit={handleSubmit} noValidate>
        {!isManagerMode && feeConflict && <div className="mb-4">
          <MarketFeeConflictNotice market={market} />
          <label className="flex min-h-11 items-start gap-3 text-sm leading-6"><input type="checkbox" checked={feeConfirmed} onChange={event => setFeeConfirmed(event.target.checked)} className="mt-1 h-5 w-5" />已確認攤位費金額，儲存時合併舊欄位</label>
        </div>}
        {!hasChanges && <p className="mb-3 text-sm text-muted-foreground">目前沒有變更；修改欄位後即可儲存。</p>}
        <div className="japanese-surface-card p-5 sm:p-6">
          <MarketBasicFields
            idPrefix={FIELD_PREFIX}
            name={formData.name}
            location={formData.location}
            regionCode={formData.regionCode}
            onRegionChange={value => handleChange('regionCode', value)}
            dates={formData.dates}
            errors={errors}
            mode={mode}
            disabled={isSubmitting}
            onNameChange={value => handleChange('name', value)}
            onLocationChange={value => handleChange('location', value)}
            onDatesChange={value => handleChange('dates', value)}
          />
          {!isManagerMode && market.sessionOrigin !== 'schedule' ? (
            <MarketPaymentDeadlineFields id={`${FIELD_PREFIX}-paymentDeadline`} value={formData.paymentDeadline}
              onChange={value => handleChange('paymentDeadline', value)} disabled={isSubmitting} error={errors.paymentDeadline} />
          ) : null}
        </div>

        <div className="mt-6">
          <div className="mb-3 px-1">
            <p className="text-sm font-semibold text-foreground">細節設定</p>
          </div>

          <div className="space-y-3">

          {!isManagerMode && (
            <>
              <FormSectionDisclosure
                title="費用與抽成條件"
                description="攤位費、保證金與營業額抽成比例"
                icon={DollarSign}
                tone="yellow"
              >
                <MarketCostFields
                  idPrefix={FIELD_PREFIX}
                  boothCost={formData.boothCost}
                  deposit={formData.deposit}
                  commissionRate={formData.commissionRate ?? 0}
                  fixedCostTotal={fixedCostTotal}
                  registrationTerms
                  disabled={isSubmitting}
                  onChange={(field, value) => handleChange(field, value)}
                />
              </FormSectionDisclosure>

              <FormSectionDisclosure
                title="設備"
                description="免費提供、租用或自備桌椅與傘具"
                icon={Package}
                tone="green"
              >
                <MarketEquipmentFields
                  idPrefix={FIELD_PREFIX}
                  registrationTerms
                  rentals={{
                    tableRental: formData.tableRental,
                    chairRental: formData.chairRental,
                    umbrellaRental: formData.umbrellaRental,
                  }}
                  free={{ tableFree, chairFree, umbrellaFree }}
                  disabled={isSubmitting}
                  onRentalChange={(field, value) => handleChange(field, value)}
                  conditions={formData.registrationConditions}
                  onStatusChange={handleEquipmentStatusChange}
                />
              </FormSectionDisclosure>
            </>
          )}

          <FormSectionDisclosure
            title="時間軸"
            description="進場、報到與營業起訖時間"
            icon={Clock}
            tone="blue"
          >
            <MarketTimelineFields
              idPrefix={FIELD_PREFIX}
              noEarlyEntry={noEarlyEntry}
              earlyEntryTime={formData.earlyEntryTime}
              checkInTime={formData.checkInTime}
              operatingStartTime={formData.operatingStartTime}
              operatingEndTime={formData.operatingEndTime}
              operatingDuration={operatingDuration}
              totalDuration={totalDuration}
              disabled={isSubmitting}
              onNoEarlyEntryChange={setNoEarlyEntry}
              onChange={(field: MarketTimelineField, value) => handleChange(field, value)}
            />
          </FormSectionDisclosure>

          <FormSectionDisclosure
            title="主辦／場地備註"
            description="整場市集共用的固定資訊"
            icon={FileText}
            tone="pink"
          >
            <MarketNotesField
              idPrefix={FIELD_PREFIX}
              value={formData.notes}
              disabled={isSubmitting}
              onChange={value => handleChange('notes', value)}
            />
          </FormSectionDisclosure>
          </div>
        </div>

        {submitError && (
          <p className="mt-5 rounded-control border border-status-danger-border bg-status-danger-bg p-3 text-sm text-status-danger-text" role="alert">
            {submitError}
          </p>
        )}
      </form>
    </FullScreenForm>
  );
}
