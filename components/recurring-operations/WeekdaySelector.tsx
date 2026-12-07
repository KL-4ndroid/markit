'use client';

import type { FormFieldRenderProps } from '@/components/ui/FormField';

const WEEKDAYS = [
  { value: 1, label: '一' }, { value: 2, label: '二' }, { value: 3, label: '三' },
  { value: 4, label: '四' }, { value: 5, label: '五' }, { value: 6, label: '六' },
  { value: 0, label: '日' },
] as const;

interface WeekdaySelectorProps {
  weekdays: readonly number[];
  onToggle: (day: number) => void;
  label: string;
  disabled?: boolean;
  fieldProps?: FormFieldRenderProps;
}

export function WeekdaySelector({ weekdays, onToggle, label, disabled, fieldProps }: WeekdaySelectorProps) {
  return (
    <div {...fieldProps} className="grid min-w-0 grid-cols-4 gap-2 sm:grid-cols-7" role="group" aria-label={label}>
      {WEEKDAYS.map(day => {
        const selected = weekdays.includes(day.value);
        return (
          <button key={day.value} type="button" aria-pressed={selected} disabled={disabled}
            onClick={() => onToggle(day.value)}
            className={`min-h-11 min-w-0 rounded-xl border text-sm font-medium transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${selected ? 'border-primary bg-primary text-white' : 'border-primary/15 bg-atelier-paper text-foreground hover:bg-soft-green/30'}`}>
            {day.label}
          </button>
        );
      })}
    </div>
  );
}
