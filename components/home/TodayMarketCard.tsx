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
}

export function TodayMarketCard({ item, isStaff, onOpen, onStart, onQuickCheckout, isStarting = false }: TodayMarketCardProps) {
  const { canRecord } = useSubscriptionExperience();
  const timeLabel = marketTimeLabel(item.market);
  const companionLine = item.phase === 'operating'
    ? '現場辛苦了，今天的每筆記錄都會留在這裡。'
    : item.phase === 'ended'
      ? (!isStaff && !canRecord ? '今天辛苦了，可以記下這場出攤心得。' : '今天辛苦了，回顧與待處理都整理好了。')
      : '準備好了，就從這裡進入今天的市集。';

  return (
    <article className="overflow-hidden rounded-card border border-mist-line bg-mist-canvas shadow-atelier">
      <div className="p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-atelier-ink">
              <span className={`h-2 w-2 rounded-full ${item.phase === 'operating' ? 'bg-mist-primary' : 'bg-atelier-muted'}`} aria-hidden="true" />
              {item.phaseLabel}
            </span>
            {item.market.sessionOrigin === 'schedule' && (
              <span className="ml-2 text-xs font-medium text-atelier-muted">
                固定
              </span>
            )}
            <h2 className="mt-3 break-words text-[1.4rem] font-semibold leading-tight text-atelier-ink">
              {item.market.name}
            </h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-atelier-muted">{companionLine}</p>
          </div>
        </div>

        <div className="mt-5 grid gap-2.5 text-sm text-atelier-muted sm:grid-cols-2">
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

        {item.phase === 'operating' && item.market.id && (isStaff || canRecord) && (
          <div className="mt-5"><OperatingInteractionPanel marketId={item.market.id} canOpenSettings={!isStaff} /></div>
        )}
        <div className="flex flex-wrap gap-2">
        <Button
          onClick={onStart ?? onOpen}
          isLoading={isStarting}
          className="mt-5 min-h-12 w-full bg-mist-primary text-white shadow-atelier hover:bg-mist-primary/90 sm:w-auto"
          leadingIcon={<ArrowRight className="h-4 w-4" aria-hidden="true" />}
        >
          {onStart ? '開始今天營業' : getTodayMarketActionLabel(item.phase, isStaff, canRecord)}
        </Button>
        {item.phase === 'operating' && onQuickCheckout && (isStaff || canRecord) && (
          <Button variant="secondary" onClick={onQuickCheckout} className="mt-5 min-h-12"
            leadingIcon={<Banknote className="h-4 w-4" aria-hidden="true" />}>記一筆</Button>
        )}
        </div>
      </div>
    </article>
  );
}
