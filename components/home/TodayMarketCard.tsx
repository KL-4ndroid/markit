'use client';

import { useSubscriptionExperience } from '@/components/subscription/SubscriptionExperienceProvider';
import { ArrowRight, Banknote, Clock3, MapPin } from 'lucide-react';
import { OperatingInteractionPanel } from '@/components/markets/OperatingInteractionPanel';

import { Button } from '@/components/ui/Button';
import {
  getTodayMarketActionLabel,
  type TodayMarketPhase,
  type TodayMarketViewItem,
} from '@/lib/home/today-view-model';
import { formatClockTimeRange } from '@/lib/presentation/formatters';
import type { Market } from '@/types/db';

function marketTimeLabel(market: Market): string | null {
  const start = market.operatingStartTime ?? market.startTime;
  const end = market.operatingEndTime ?? market.endTime;
  return formatClockTimeRange(start, end) || null;
}

export function todayMarketPhaseClasses(phase: TodayMarketPhase): string {
  if (phase === 'operating') return 'bg-primary text-white';
  return 'bg-muted/55 text-foreground';
}

interface TodayMarketCardProps {
  item: TodayMarketViewItem;
  isStaff: boolean;
  onOpen: () => void;
  onStart?: () => void;
  onQuickCheckout?: () => void;
  isStarting?: boolean;
  roleReady?: boolean;
  staffCanRecordDeal?: boolean;
  staffCanRecordInteraction?: boolean;
  canReview?: boolean;
}

export function TodayMarketCard({
  item, isStaff, onOpen, onStart, onQuickCheckout, isStarting = false,
  roleReady = true, staffCanRecordDeal = false, staffCanRecordInteraction = false, canReview,
}: TodayMarketCardProps) {
  const { canRecord, isLoading: isPlanLoading } = useSubscriptionExperience();
  const timeLabel = marketTimeLabel(item.market);
  const live = roleReady && (isStaff || !isPlanLoading) && item.phase === 'operating';
  const allowCheckout = live && (isStaff ? staffCanRecordDeal : canRecord);
  const allowInteraction = live && (isStaff ? staffCanRecordInteraction : canRecord);
  const openLabel = isStaff && item.phase === 'operating' && !allowCheckout
    ? '查看現場' : isStaff && item.phase === 'ended' && !canReview
      ? '查看今日工作' : getTodayMarketActionLabel(item.phase, isStaff, canRecord);

  return (
    <article className="overflow-hidden rounded-card border border-mist-line bg-atelier-paper shadow-atelier">
      <div className="p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-mist-soft px-2.5 py-1 text-xs font-medium text-atelier-ink">
              <span className={`h-2 w-2 rounded-full ${item.phase === 'operating' ? 'bg-mist-primary' : 'bg-atelier-muted'}`} aria-hidden="true" />
              {item.phaseLabel}
            </span>
            {item.market.sessionOrigin === 'schedule' && (
              <span className="ml-2 text-xs font-medium text-atelier-muted">
                固定
              </span>
            )}
            {item.sessionDate && <span className="ml-2 text-xs tabular-nums text-atelier-muted">營業日 {item.sessionDate.slice(5).replace('-', '/')}</span>}
            <h2 className="mt-3 break-words text-[1.4rem] font-semibold leading-tight text-atelier-ink">
              {item.market.name}
            </h2>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm text-atelier-muted">
          <p className="flex min-w-0 items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">{item.market.location || '尚未設定地點'}</span>
          </p>
          {timeLabel && (
            <p className="flex items-center gap-2">
              <Clock3 className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{timeLabel}</span>
            </p>
          )}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {allowCheckout && onQuickCheckout && (
            <Button onClick={onQuickCheckout} className="min-h-12 flex-1 bg-mist-primary text-white hover:bg-mist-primary/90"
              leadingIcon={<Banknote className="h-5 w-5" aria-hidden="true" />}>記一筆</Button>
          )}
          <Button
            onClick={onStart ?? onOpen}
            isLoading={isStarting}
            variant={allowCheckout && onQuickCheckout ? 'secondary' : undefined}
            className={allowCheckout && onQuickCheckout ? 'min-h-12' : 'min-h-12 w-full sm:w-auto'}
            leadingIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
          >
            {onStart ? '開始今天營業' : openLabel}
          </Button>
        </div>
        {allowInteraction && item.market.id && (
          <div className="mt-4 border-t border-mist-line pt-4"><OperatingInteractionPanel marketId={item.market.id} canOpenSettings={!isStaff} /></div>
        )}
      </div>
    </article>
  );
}
