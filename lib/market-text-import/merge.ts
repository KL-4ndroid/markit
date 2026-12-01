import type { MarketCreatedPayload } from '@/types/db';
import type { MarketRegistrationConditions } from '../markets/market-registration-conditions';

import type {
  FieldCandidate,
  MarketFormField,
  ParsedDateValue,
  ParsedEquipmentValue,
  ParsedMarketEvent,
  ParsedMoneyValue,
  ParsedTimeValue,
} from './types';

import { structuredClock, validNoticeHours } from './time-grammar';
import { isSafeMoneyAmount } from './money-grammar';

export interface MarketTextImportSelection {
  candidateId: string;
  optionId?: string;
}

export interface MarketTextImportPatch {
  formData: Partial<MarketCreatedPayload>;
  equipmentFree: Partial<Record<'tableFree' | 'chairFree' | 'umbrellaFree', boolean>>;
  equipmentConditions?: MarketRegistrationConditions;
  noEarlyEntry?: boolean;
  appliedCandidateIds: string[];
}

const isRecord = (value: unknown): value is Record<string, unknown> => (
  typeof value === 'object' && value !== null && !Array.isArray(value)
);

const selectedValue = (
  candidate: FieldCandidate<unknown>,
  selection: MarketTextImportSelection,
): unknown => {
  if (!selection.optionId) return candidate.value;
  return candidate.options?.find((option) => option.id === selection.optionId)?.value;
};

const readTime = (field: MarketFormField, value: unknown): string | null => {
  if (!isRecord(value) || value.kind !== 'single') return null;
  const time = field === 'operatingEndTime' ? value.end : value.start;
  return typeof time === 'string' && structuredClock(time) ? time : null;
};

const readDates = (value: unknown): string[] | null => {
  if (!isRecord(value) || value.kind !== 'selected_dates' || !Array.isArray(value.dates)) return null;
  const dates = value.dates.filter((date): date is string => typeof date === 'string');
  return dates.length > 0 ? dates : null;
};

const readAmount = (field: MarketFormField, value: unknown): number | null => {
  if (!isRecord(value) || typeof value.amount !== 'number' || !Number.isFinite(value.amount)) return null;
  if (field !== 'commissionRate' && !isSafeMoneyAmount(value.amount)) return null;
  return value.amount;
};

const isEligibleSelection = (
  candidate: FieldCandidate<unknown>,
  selection: MarketTextImportSelection,
): boolean => (
  candidate.applyPolicy === 'eligible'
  || (candidate.applyPolicy === 'requires_option' && Boolean(selection.optionId))
);

export function buildMarketTextImportPatch(
  event: ParsedMarketEvent,
  selections: readonly MarketTextImportSelection[],
  currentDates?: readonly string[],
): MarketTextImportPatch {
  const formData: Partial<MarketCreatedPayload> = {};
  const equipmentFree: MarketTextImportPatch['equipmentFree'] = {};
  const appliedCandidateIds: string[] = [];
  const equipmentConditions: MarketRegistrationConditions = {};
  const equipmentPairs = [['tableRental','tableFree'],['chairRental','chairFree'],['umbrellaRental','umbrellaFree']] as const;
  const selectedDateValues = selections.flatMap(selection => {
    const c=event.candidates.find(item=>item.id===selection.candidateId);
    if(!c||c.field!=='dates'||!isEligibleSelection(c,selection))return [];
    const dates=readDates(selectedValue(c,selection));
    return dates?[dates]:[];
  });
  const effectiveDates=selectedDateValues.length===1?selectedDateValues[0]:selectedDateValues.length===0?currentDates:undefined;
  const equalDates=(a:readonly unknown[],b:readonly string[])=>a.length===b.length&&JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
  let noEarlyEntry: boolean | undefined;

  for (const selection of selections) {
    const candidate = event.candidates.find((item) => item.id === selection.candidateId);
    if (!candidate || !isEligibleSelection(candidate, selection)) continue;
    const value = selectedValue(candidate, selection);
    let applied = false;
    if(candidate.reasonCode==='selected_registration_fee'||candidate.reasonCode==='selected_registration_equipment'||candidate.reasonCode==='explicit_labelled_event_fee'){
      const eligibleDates=event.candidates.filter(c=>c.field==='dates'&&c.applyPolicy==='eligible');
      const sourceDates=eligibleDates.length===1?readDates(eligibleDates[0].value):null;
      if(!sourceDates||!effectiveDates||!isRecord(value)||!Array.isArray(value.coversDates)||!equalDates(value.coversDates,sourceDates)||!equalDates(value.coversDates,effectiveDates))continue;
      if((candidate.reasonCode==='selected_registration_fee'||candidate.reasonCode==='explicit_labelled_event_fee')&&(value.currency!=='TWD'||value.unit!=='per_event'))continue;
    }

    if ((candidate.field === 'name' || candidate.field === 'location') && typeof value === 'string') {
      formData[candidate.field] = value;
      applied = true;
    } else if (candidate.field === 'dates') {
      const dates = readDates(value as ParsedDateValue);
      if (dates) {
        formData.dates = dates;
        applied = true;
      }
    } else if (
      candidate.field === 'earlyEntryTime'
      || candidate.field === 'checkInTime'
      || candidate.field === 'operatingStartTime'
      || candidate.field === 'operatingEndTime'
    ) {
      const time = readTime(candidate.field, value as ParsedTimeValue);
      if (time) {
        formData[candidate.field] = time;
        if (candidate.field === 'earlyEntryTime') noEarlyEntry = false;
        applied = true;
      }
    } else if (
      candidate.field === 'boothCost'
      || candidate.field === 'deposit'
      || candidate.field === 'commissionRate'
      || candidate.field === 'tableRental'
      || candidate.field === 'chairRental'
      || candidate.field === 'umbrellaRental'
    ) {
      const amount = readAmount(candidate.field, value as ParsedMoneyValue);
      if (amount !== null) {
        formData[candidate.field] = amount;
        applied = true;
      }
    } else if (
      candidate.field === 'tableFree'
      || candidate.field === 'chairFree'
      || candidate.field === 'umbrellaFree'
    ) {
      if (isRecord(value)) {
        const equipment=value as unknown as ParsedEquipmentValue;
        if(equipment.provision==='included_free'){
          equipmentFree[candidate.field]=true;
          equipmentConditions[candidate.field]='free';
          applied=true;
        }else if(equipment.provision==='self_provided'&&candidate.reasonCode==='selected_registration_equipment'){
          equipmentFree[candidate.field]=false;
          equipmentConditions[candidate.field]='self';
          applied=true;
        }
      }
    } else if (candidate.field === 'notes' && typeof value === 'string') {
      formData.notes = value;
      applied = true;
    }

    if (applied) appliedCandidateIds.push(candidate.id);
  }

  // Rental and provision are atomic; reject competing choices rather than
  // zeroing a paid rental or silently choosing a different equipment state.
  for(const [rental,free] of equipmentPairs){
    const amount=formData[rental];
    const applied=appliedCandidateIds.filter(id=>{
      const c=event.candidates.find(item=>item.id===id);
      return c?.field===rental||c?.field===free;
    });
    if(applied.length>1){
      delete formData[rental];delete equipmentFree[free];delete equipmentConditions[free];
      for(let i=appliedCandidateIds.length-1;i>=0;i--)if(applied.includes(appliedCandidateIds[i]))appliedCandidateIds.splice(i,1);
    }else if(amount!==undefined){
      equipmentFree[free]=false;equipmentConditions[free]='rental';
    }
  }

  // The form patch is a second boundary: refuse a reversed/equal pair even
  // if a malformed or stale candidate reached this layer.
  if (formData.operatingStartTime && formData.operatingEndTime &&
    !validNoticeHours(formData.operatingStartTime, formData.operatingEndTime)) {
    delete formData.operatingStartTime;
    delete formData.operatingEndTime;
    for (let index = appliedCandidateIds.length - 1; index >= 0; index -= 1) {
      const field = event.candidates.find(candidate => candidate.id === appliedCandidateIds[index])?.field;
      if (field === 'operatingStartTime' || field === 'operatingEndTime') appliedCandidateIds.splice(index,1);
    }
  }

  return {
    formData,
    equipmentFree,
    ...(Object.keys(equipmentConditions).length?{equipmentConditions}:{}),
    ...(noEarlyEntry === undefined ? {} : { noEarlyEntry }),
    appliedCandidateIds,
  };
}

// Pure form-draft update; the caller still performs explicit createMarket.
export function applyMarketTextImportFormData(previous: MarketCreatedPayload,patch:MarketTextImportPatch):MarketCreatedPayload {
  const updated={...previous,...patch.formData};
  const pairs=[['tableRental','tableFree'],['chairRental','chairFree'],['umbrellaRental','umbrellaFree']] as const;
  for(const [rental,free] of pairs){
    const status=patch.equipmentConditions?.[free];
    if(!status)continue;
    updated.registrationConditions={...updated.registrationConditions,[free]:status};
    updated[free]=status==='free';
    if(status==='free'||status==='self')updated[rental]=0;
  }
  return updated;
}
