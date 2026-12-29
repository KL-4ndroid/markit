'use client';

import { type EquipmentAvailability } from '@/lib/markets/market-registration-conditions';
import { useSubscriptionExperience } from '@/components/subscription/SubscriptionExperienceProvider';

import { Clock, DollarSign, FileText, Package } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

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
import { MarketTextImportPanel } from '@/components/markets/MarketTextImportPanel';
import { AppDialog } from '@/components/ui/AppDialog';
import { Button } from '@/components/ui/Button';
import { FormSectionDisclosure } from '@/components/ui/FormSectionDisclosure';
import { FullScreenForm } from '@/components/ui/FullScreenForm';
import { createMarket } from '@/lib/db/hooks';
import { clearFormData, loadFormData, saveFormData } from '@/lib/form-autosave';
import { scheduleFormDraftSave } from '@/lib/form-draft-scheduler';
import { getLifecyclePort } from '@/lib/platform/lifecycle-capability';
import { applyMarketTextImportFormData, type MarketTextImportPatch } from '@/lib/market-text-import/merge';
import { IMPORT_FIELD_LABELS } from '@/lib/market-text-import/registration-review-view';
import type { MarketFormField } from '@/lib/market-text-import/types';
import { isMarketTextImportEnabled } from '@/lib/market-text-import/release-gate';
import {
  calculateMarketDurationLabel,
  calculateMarketFixedCost,
  deriveMarketDateBounds,
  getFirstMarketCoreError,
  validateMarketCoreForm,
  type MarketCoreFormErrors,
} from '@/lib/markets/market-form';
import { loadDefaultSalesPhotoEvidenceRequired } from '@/lib/sales/photo-evidence-settings';
import { MarketPaymentDeadlineFields } from './MarketPaymentDeadlineFields';
import type { MarketPaymentDeadline } from '@/lib/markets/market-payment-deadline';
import { useAuth } from '@/lib/supabase/auth-context';
import { useRoleContext } from '@/lib/role-context';
import { DraftSubmit } from '@/components/auth/DraftSubmit';
import type { MarketCreatedPayload } from '@/types/db';

interface AddMarketFormProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const DEFAULT_NO_EARLY_ENTRY = true;
const DEFAULT_TABLE_FREE = false;
const DEFAULT_CHAIR_FREE = false;
const DEFAULT_UMBRELLA_FREE = false;
const FORM_ID = 'add-market-form';
const FIELD_PREFIX = 'add-market';
const MARKET_TEXT_IMPORT_ENABLED = isMarketTextImportEnabled();

function createDefaultMarketFormData(): MarketCreatedPayload {
  return {
    name: '',
    location: '',
    dates: [],
    startDate: '',
    endDate: '',
    earlyEntryEnabled: false,
    earlyEntryTime: '',
    checkInTime: '',
    operatingStartTime: '',
    operatingEndTime: '',
    registrationFee: 0,
    boothCost: 0,
    deposit: 0,
    tableRental: 0,
    chairRental: 0,
    umbrellaRental: 0,
    commissionRate: 0,
    tableFree: false,
    chairFree: false,
    umbrellaFree: false,
    salesPhotoEvidenceRequired: false,
    notes: '',
  };
}

interface AddMarketDraft {
  formData: MarketCreatedPayload;
  noEarlyEntry: boolean;
  tableFree: boolean;
  chairFree: boolean;
  umbrellaFree: boolean;
  marketTextImportInput?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isAddMarketDraft(value: unknown): value is AddMarketDraft {
  if (!isRecord(value) || !isRecord(value.formData)) return false;
  return typeof value.noEarlyEntry === 'boolean'
    && typeof value.tableFree === 'boolean'
    && typeof value.chairFree === 'boolean'
    && typeof value.umbrellaFree === 'boolean';
}

function hasMeaningfulMarketDraft(draft: AddMarketDraft): boolean {
  const defaults = createDefaultMarketFormData();
  const data = draft.formData;
  const hasText = [data.name, data.location, data.notes, data.regionCode]
    .some(value => String(value || '').trim() !== '');
  const hasDates = Array.isArray(data.dates) && data.dates.length > 0;
  const hasCosts = [
    data.registrationFee,
    data.boothCost,
    data.deposit,
    data.tableRental,
    data.chairRental,
    data.umbrellaRental,
    data.commissionRate,
  ].some(value => Number(value || 0) > 0);
  const hasTimeChanges = data.earlyEntryTime !== defaults.earlyEntryTime
    || data.checkInTime !== defaults.checkInTime
    || data.operatingStartTime !== defaults.operatingStartTime
    || data.operatingEndTime !== defaults.operatingEndTime;
  const hasBooleanChanges = draft.noEarlyEntry !== DEFAULT_NO_EARLY_ENTRY
    || Object.keys(data.registrationConditions ?? {}).length > 0
    || draft.tableFree !== DEFAULT_TABLE_FREE
    || draft.chairFree !== DEFAULT_CHAIR_FREE
    || draft.umbrellaFree !== DEFAULT_UMBRELLA_FREE;

  const hasImportText = Boolean(draft.marketTextImportInput?.trim());

  return hasText || hasDates || hasCosts || hasTimeChanges || hasBooleanChanges || hasImportText || Boolean(data.paymentDeadline);
}

function addMinutes(value: string, minutesToAdd: number): string {
  const [hours, minutes] = value.split(':').map(Number);
  const next = new Date(2000, 0, 1, hours, minutes + minutesToAdd);
  return `${String(next.getHours()).padStart(2, '0')}:${String(next.getMinutes()).padStart(2, '0')}`;
}

export function AddMarketForm({ isOpen, onClose, onSuccess }: AddMarketFormProps) {
  const { canRecord, isLoading: isPlanLoading } = useSubscriptionExperience();
  const { user } = useAuth();
  const { roleRefreshState } = useRoleContext();
  const canSubmit = Boolean(user?.id && roleRefreshState.isAuthorizationFresh && roleRefreshState.permissions.isOwner);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [noEarlyEntry, setNoEarlyEntry] = useState(DEFAULT_NO_EARLY_ENTRY);
  const [tableFree, setTableFree] = useState(DEFAULT_TABLE_FREE);
  const [chairFree, setChairFree] = useState(DEFAULT_CHAIR_FREE);
  const [umbrellaFree, setUmbrellaFree] = useState(DEFAULT_UMBRELLA_FREE);
  const [formData, setFormData] = useState<MarketCreatedPayload>(createDefaultMarketFormData);
  const [errors, setErrors] = useState<MarketCoreFormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [showDraftCloseConfirm, setShowDraftCloseConfirm] = useState(false);
  const [draftSaveFailed, setDraftSaveFailed] = useState(false);
  const [showMarketTextImportDialog, setShowMarketTextImportDialog] = useState(false);
  const [marketTextImportInput, setMarketTextImportInput] = useState('');
  const [importReview,setImportReview]=useState<{selectedCount:number;feePending:MarketFormField[]}|null>(null);

  const draftId = useMemo(() => (user?.id ? `add-market:${user.id}` : null), [user?.id]);
  const currentDraft = useMemo<AddMarketDraft>(() => ({
    formData,
    noEarlyEntry,
    tableFree,
    chairFree,
    umbrellaFree,
    marketTextImportInput,
  }), [chairFree, formData, marketTextImportInput, noEarlyEntry, tableFree, umbrellaFree]);
  const currentImportValues = useMemo(() => ({
    ...formData,
    tableFree: tableFree || (formData.registrationConditions?.tableFree === 'self' ? '需自備' : formData.registrationConditions?.tableFree === 'rental' ? '付費租用' : false),
    chairFree: chairFree || (formData.registrationConditions?.chairFree === 'self' ? '需自備' : formData.registrationConditions?.chairFree === 'rental' ? '付費租用' : false),
    umbrellaFree: umbrellaFree || (formData.registrationConditions?.umbrellaFree === 'self' ? '需自備' : formData.registrationConditions?.umbrellaFree === 'rental' ? '付費租用' : false),
  }), [chairFree, formData, tableFree, umbrellaFree]);
  const hasDirtyDraft = draftReady && hasMeaningfulMarketDraft(currentDraft);

  useEffect(() => {
    if (!isOpen || !draftId) {
      setDraftReady(false);
      return;
    }

    setDraftReady(false);
    setImportReview(null);
    const savedDraft = loadFormData(draftId);
    if (isAddMarketDraft(savedDraft?.data)) {
      setFormData({ ...createDefaultMarketFormData(), ...savedDraft.data.formData });
      setNoEarlyEntry(savedDraft.data.noEarlyEntry);
      setTableFree(savedDraft.data.tableFree);
      setChairFree(savedDraft.data.chairFree);
      setUmbrellaFree(savedDraft.data.umbrellaFree);
      setMarketTextImportInput(
        MARKET_TEXT_IMPORT_ENABLED ? savedDraft.data.marketTextImportInput ?? '' : '',
      );
    }
    setErrors({});
    setSubmitError(null);
    setDraftReady(true);
  }, [draftId, isOpen]);

  useEffect(() => {
    let cancelled = false;
    if (!isOpen || !user?.id || !draftReady || hasMeaningfulMarketDraft(currentDraft)) return;

    loadDefaultSalesPhotoEvidenceRequired(user.id)
      .then(required => {
        if (cancelled) return;
        setFormData(prev => {
          if (prev.salesPhotoEvidenceRequired === required) return prev;
          return { ...prev, salesPhotoEvidenceRequired: required };
        });
      })
      .catch(error => console.error('load default sales photo evidence setting failed:', error));

    return () => {
      cancelled = true;
    };
  }, [currentDraft, draftReady, isOpen, user?.id]);

  useEffect(() => {
    if (!isOpen || !draftId || !draftReady) return;
    if (!hasMeaningfulMarketDraft(currentDraft)) return;

    return scheduleFormDraftSave(
      () => saveFormData(draftId, currentDraft),
      getLifecyclePort(),
    );
  }, [currentDraft, draftId, draftReady, isOpen]);

  useEffect(() => {
    if (!isOpen || !hasDirtyDraft) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasDirtyDraft, isOpen]);

  const resetFormState = () => {
    setFormData(createDefaultMarketFormData());
    setNoEarlyEntry(DEFAULT_NO_EARLY_ENTRY);
    setTableFree(DEFAULT_TABLE_FREE);
    setChairFree(DEFAULT_CHAIR_FREE);
    setUmbrellaFree(DEFAULT_UMBRELLA_FREE);
    setMarketTextImportInput('');
    setImportReview(null);
    setShowMarketTextImportDialog(false);
    setErrors({});
    setSubmitError(null);
  };

  const handleRequestClose = () => {
    if (isSubmitting) return;
    if (hasDirtyDraft) {
      setDraftSaveFailed(false);
      setShowDraftCloseConfirm(true);
      return;
    }
    onClose();
  };

  const handleKeepDraftAndClose = () => {
    if (!draftId || !saveFormData(draftId, currentDraft)) {
      setDraftSaveFailed(true);
      return;
    }
    setShowDraftCloseConfirm(false);
    onClose();
  };

  const handleDiscardDraftAndClose = () => {
    if (draftId) clearFormData(draftId);
    resetFormState();
    setShowDraftCloseConfirm(false);
    onClose();
  };

  const handleChange = (
    field: keyof MarketCreatedPayload,
    value: string | number | boolean | string[] | MarketPaymentDeadline | null,
  ) => {
    setFormData(previous => {
      const updated = { ...previous, [field]: value };
      if (field === 'dates' && Array.isArray(value)) {
        Object.assign(updated, deriveMarketDateBounds(value));
      }
      if (field === 'checkInTime' && typeof value === 'string') {
        updated.operatingStartTime = value ? addMinutes(value, 60) : '';
        updated.operatingEndTime = value ? addMinutes(value, 420) : '';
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

  const handleImportApply = (patch: MarketTextImportPatch, review:{selectedCount:number;feePending:MarketFormField[]}) => {
    setImportReview(review);
    setFormData(previous => {
      const updated = applyMarketTextImportFormData(previous,patch);
      if (patch.formData.dates) Object.assign(updated, deriveMarketDateBounds(patch.formData.dates));
      return updated;
    });
    if (patch.noEarlyEntry !== undefined) setNoEarlyEntry(patch.noEarlyEntry);
    if (patch.equipmentFree.tableFree !== undefined) setTableFree(patch.equipmentFree.tableFree);
    if (patch.equipmentFree.chairFree !== undefined) setChairFree(patch.equipmentFree.chairFree);
    if (patch.equipmentFree.umbrellaFree !== undefined) setUmbrellaFree(patch.equipmentFree.umbrellaFree);
    setErrors(previous => {
      const next = { ...previous };
      if (patch.formData.name) delete next.name;
      if (patch.formData.location) delete next.location;
      if (patch.formData.dates) delete next.dates;
      return next;
    });
    setSubmitError(null);
    setShowMarketTextImportDialog(false);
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
    if (!canSubmit || isSubmitting) return;
    const nextErrors = validateMarketCoreForm(formData);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      focusFirstError(nextErrors);
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const payload = {
        ...formData,
        name: formData.name.trim(),
        location: formData.location.trim(),
        earlyEntryEnabled: !noEarlyEntry,
        earlyEntryTime: !noEarlyEntry && formData.earlyEntryTime ? formData.earlyEntryTime : undefined,
        checkInTime: formData.checkInTime || undefined,
        operatingStartTime: formData.operatingStartTime || undefined,
        operatingEndTime: formData.operatingEndTime || undefined,
        tableFree,
        chairFree,
        umbrellaFree,
        tableRental: tableFree ? 0 : formData.tableRental,
        chairRental: chairFree ? 0 : formData.chairRental,
        umbrellaRental: umbrellaFree ? 0 : formData.umbrellaRental,
      };
      await createMarket(payload);
      if (draftId) clearFormData(draftId);
      resetFormState();
      onClose();
      onSuccess?.();
    } catch (error) {
      console.error('建立市集失敗：', error);
      setSubmitError('市集尚未建立，請確認連線後再試一次。草稿已保留在此裝置。');
    } finally {
      setIsSubmitting(false);
    }
  };

  const operatingStartTime = formData.operatingStartTime || '';
  const operatingEndTime = formData.operatingEndTime || '';
  const totalStartTime = noEarlyEntry
    ? (formData.checkInTime || '')
    : (formData.earlyEntryTime || '');
  const operatingDuration = operatingStartTime && operatingEndTime
    ? calculateMarketDurationLabel(operatingStartTime, operatingEndTime)
    : '尚未設定';
  const totalDuration = totalStartTime && operatingEndTime
    ? calculateMarketDurationLabel(totalStartTime, operatingEndTime)
    : '尚未設定';
  const fixedCostTotal = canRecord && !isPlanLoading ? calculateMarketFixedCost({
    boothCost: formData.boothCost,
    tableRental: formData.tableRental,
    chairRental: formData.chairRental,
    umbrellaRental: formData.umbrellaRental,
    tableFree,
    chairFree,
    umbrellaFree,
  }) : undefined;

  return (
    <>
      <FullScreenForm
        fitVisibleViewport
        open={isOpen}
        desktopWidth="workspace"
        onClose={handleRequestClose}
        eyebrow="市集管理"
        title="新增市集"
        dismissible={!isSubmitting}
        footer={(
          <>
            <Button variant="secondary" onClick={handleRequestClose} disabled={isSubmitting} data-dialog-dismiss="">
              取消
            </Button>
            <DraftSubmit form={FORM_ID} busy={isSubmitting} enabled={canSubmit} label="建立市集" />
          </>
        )}
      >
        <form id={FORM_ID} onSubmit={handleSubmit} noValidate data-local-draft="">
          {importReview?<section className="mb-4 space-y-2 rounded-2xl border border-primary/15 bg-atelier-paper p-4" aria-label="本次帶入結果">
            <p className="font-semibold text-foreground" role="status">已帶入 {importReview.selectedCount} 個欄位</p>
            {importReview.feePending.length>0?<><p className="text-sm leading-6 text-muted-foreground">以下費用或設備仍需確認，請在「費用與抽成條件」或「設備」內填寫或確認原本的內容。確認後可逐項標記完成。</p>
            <ul className="space-y-1">{importReview.feePending.map(field=><li key={field} className="flex items-center justify-between gap-2 border-t border-primary/10 py-1 text-sm"><span>{IMPORT_FIELD_LABELS[field]}</span><Button type="button" variant="ghost" size="compact" disabled={isSubmitting} aria-label={`已確認${IMPORT_FIELD_LABELS[field]}`} onClick={()=>setImportReview(previous=>previous?{...previous,feePending:previous.feePending.filter(f=>f!==field)}:null)}>已確認</Button></li>)}</ul></>:<p className="text-sm text-muted-foreground">請檢查表單內容，再建立市集。</p>}
            {importReview.feePending.length===0?<Button type="button" variant="ghost" size="compact" onClick={()=>setImportReview(null)}>關閉提醒</Button>:null}
          </section>:null}
          <div className="japanese-surface-card p-5 sm:p-6">
            <MarketBasicFields
              idPrefix={FIELD_PREFIX}
              name={formData.name}
              location={formData.location}
              regionCode={formData.regionCode}
              onRegionChange={value => handleChange('regionCode', value)}
              dates={formData.dates || []}
              errors={errors}
              disabled={isSubmitting}
              onImportFromMarketText={MARKET_TEXT_IMPORT_ENABLED ? () => setShowMarketTextImportDialog(true) : undefined}
              onNameChange={value => handleChange('name', value)}
              onLocationChange={value => handleChange('location', value)}
              onDatesChange={value => handleChange('dates', value)}
            />
            <MarketPaymentDeadlineFields id={`${FIELD_PREFIX}-paymentDeadline`} value={formData.paymentDeadline}
              onChange={value => handleChange('paymentDeadline', value)} disabled={isSubmitting} error={errors.paymentDeadline} />
          </div>

          <div className="mt-6">
            <div className="mb-3 px-1">
              <p className="text-sm font-semibold text-foreground">細節設定</p>
            </div>

            <div className="space-y-3">

            <FormSectionDisclosure
              title="費用與抽成條件"
              defaultOpen={importReview?.feePending.some(f=>f==='boothCost'||f==='deposit'||f==='commissionRate')??false}
              description="攤位費、保證金與營業額抽成比例"
              icon={DollarSign}
              tone="yellow"
            >
              <MarketCostFields
                idPrefix={FIELD_PREFIX}
                boothCost={Number(formData.boothCost || 0)}
                deposit={Number(formData.deposit || 0)}
                commissionRate={formData.commissionRate ?? 0}
                fixedCostTotal={fixedCostTotal}
                registrationTerms
                disabled={isSubmitting}
                onChange={(field, value) => handleChange(field, value)}
              />
            </FormSectionDisclosure>

            <FormSectionDisclosure
              title="設備"
              defaultOpen={importReview?.feePending.some(f=>/^(table|chair|umbrella)/.test(f))??false}
              description="免費提供、租用或自備桌椅與傘具"
              icon={Package}
              tone="green"
            >
              <MarketEquipmentFields
                idPrefix={FIELD_PREFIX}
                registrationTerms
                rentals={{
                  tableRental: Number(formData.tableRental || 0),
                  chairRental: Number(formData.chairRental || 0),
                  umbrellaRental: Number(formData.umbrellaRental || 0),
                }}
                free={{ tableFree, chairFree, umbrellaFree }}
                disabled={isSubmitting}
                onRentalChange={(field, value) => handleChange(field, value)}
                conditions={formData.registrationConditions}
                onStatusChange={handleEquipmentStatusChange}
              />
            </FormSectionDisclosure>

            <FormSectionDisclosure
              title="時間軸"
              description="進場、報到與營業起訖時間"
              icon={Clock}
              tone="blue"
            >
              <MarketTimelineFields
                idPrefix={FIELD_PREFIX}
                noEarlyEntry={noEarlyEntry}
                earlyEntryTime={formData.earlyEntryTime || ''}
                checkInTime={formData.checkInTime || ''}
                operatingStartTime={operatingStartTime}
                operatingEndTime={operatingEndTime}
                operatingDuration={operatingDuration}
                totalDuration={totalDuration}
                disabled={isSubmitting}
                onNoEarlyEntryChange={setNoEarlyEntry}
                onChange={(field: MarketTimelineField, value) => handleChange(field, value)}
                onUseDefaults={() => {
                  handleChange('checkInTime', '12:00');
                }}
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
                value={formData.notes || ''}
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

      <AppDialog
        open={showMarketTextImportDialog}
        onClose={() => setShowMarketTextImportDialog(false)}
        title="從市集資訊帶入"
        description="確認解析結果後選擇要填入的資訊。"
        presentation="workspace"
        size="xl"
        dismissible={!isSubmitting}
      >
        <MarketTextImportPanel
          inputText={marketTextImportInput}
          currentValues={currentImportValues}
          disabled={isSubmitting}
          onInputTextChange={setMarketTextImportInput}
          onApply={handleImportApply}
        />
      </AppDialog>

      <AppDialog
        open={showDraftCloseConfirm}
        onClose={() => setShowDraftCloseConfirm(false)}
        title="保留尚未完成的市集草稿？"
        fitVisibleViewport
        description="保留後，可在同一分頁再次新增市集時接續編輯。"
        size="sm"
        layer="critical"
        footer={(
          <>
            <Button variant="ghost" onClick={() => setShowDraftCloseConfirm(false)} data-local-draft="">
              繼續編輯
            </Button>
            <Button variant="secondary" onClick={handleKeepDraftAndClose} data-local-draft="">
              保留草稿
            </Button>
            <Button variant="danger" onClick={handleDiscardDraftAndClose} data-local-draft="">
              捨棄草稿
            </Button>
          </>
        )}
      >
        {draftSaveFailed && (
          <p role="alert" className="mb-3 rounded-control border border-status-danger-border bg-status-danger-bg p-3 text-sm text-status-danger-text">
            草稿未能保留。已輸入的內容仍在表單中。請重試，或選擇「繼續編輯」。
          </p>
        )}
        <p className="text-sm leading-6 text-muted-foreground">
          捨棄後會清除此分頁的市集草稿。
        </p>
      </AppDialog>
    </>
  );
}
