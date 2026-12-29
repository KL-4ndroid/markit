'use client';

import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { X } from 'lucide-react';
import { type ReactNode, useId } from 'react';
import { useVisibleViewportFrame } from '@/hooks/useVisibleViewportFrame';

import { cn } from '@/lib/utils';
import { IconButton } from './IconButton';

export interface AppDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  layer?: 'dialog' | 'critical';
  dismissible?: boolean;
  presentation?: 'center' | 'sheet' | 'workspace';
  /** Opt in to mobile visible-height fitting for a centered dialog or sheet. */
  fitVisibleViewport?: boolean;
  /** Allow a form with large text to grow and scroll inside the fitted frame. */
  scrollAtLargeText?: boolean;
  /** Opt in only when a form has nested date/time controls. */
  scopeDateTimePicker?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<AppDialogProps['size']>, string> = {
  sm: 'max-w-sm',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
  xl: 'max-w-6xl',
};

export function AppDialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  layer = 'dialog',
  dismissible = true,
  presentation = 'center',
  fitVisibleViewport = false,
  scrollAtLargeText = false,
  scopeDateTimePicker = false,
  className,
}: AppDialogProps) {
  const descriptionId = useId();
  const workspace = presentation === 'workspace';
  const fitCenter = presentation === 'center' && fitVisibleViewport;
  const fitSheet = presentation === 'sheet' && fitVisibleViewport;
  const fitDialog = fitCenter || fitSheet;
  const viewportFrame = useVisibleViewportFrame();
  // Opt-in only. Keep the accepted text-import workspace CSS and markup.
  const observeFrame = workspace || fitDialog;

  return (
    <Dialog
      open={open}
      onClose={dismissible ? onClose : () => {}}
      className={layer === 'critical' ? 'relative z-critical' : 'relative z-dialog'}
    >
      <div className={cn('fixed inset-0 bg-deep/35 backdrop-blur-sm', workspace && 'mobile-workspace-backdrop')} aria-hidden="true" />
      <div
        ref={observeFrame && open ? viewportFrame : undefined}
        className={cn(
          'fixed inset-0 overflow-y-auto',
          presentation === 'sheet' ? 'p-0 sm:p-4' : 'p-4',
          workspace && 'mobile-workspace-frame',
          fitDialog && 'mobile-dialog-fit-frame',
          fitDialog && scrollAtLargeText && 'mobile-dialog-text-reflow',
          fitSheet && 'mobile-dialog-fit-sheet-frame',
        )}
      >
        <div className={cn('flex min-h-full justify-center', presentation === 'sheet' ? 'items-end sm:items-center' : 'items-center', workspace && 'mobile-workspace-position', fitDialog && 'mobile-dialog-fit-position')}>
          <DialogPanel
            data-mux-picker-host={fitDialog && scopeDateTimePicker ? 'true' : undefined}
            aria-describedby={description ? descriptionId : undefined}
            className={cn(
              'japanese-surface-card flex max-h-[90dvh] w-full flex-col overflow-hidden',
              SIZE_CLASSES[size],
              presentation === 'sheet' && 'max-h-[85dvh] pb-[env(safe-area-inset-bottom)] max-sm:rounded-b-none',
              workspace && 'mobile-workspace-panel',
              fitDialog && 'mobile-dialog-fit-panel',
              className,
            )}
          >
            <header className={cn('flex shrink-0 items-start justify-between gap-4 border-b border-primary/10 bg-soft-yellow/45 px-5 py-4', workspace && 'mobile-workspace-header')}>
              <div className="min-w-0">
                <DialogTitle className="text-lg font-medium text-foreground">
                  {title}
                </DialogTitle>
                {description && (
                  <p id={descriptionId} className="mt-1 whitespace-pre-line text-sm leading-6 text-muted-foreground">
                    {description}
                  </p>
                )}
              </div>
              {dismissible && (
                <IconButton
                  data-dialog-dismiss=""
                  label="關閉"
                  icon={<X className="h-5 w-5" aria-hidden="true" />}
                  onClick={onClose}
                  className="-mr-2 -mt-1"
                />
              )}
            </header>
            <div className={cn('min-h-0 overflow-y-auto overscroll-contain px-5 py-5', workspace && 'mobile-workspace-body', fitDialog && 'mobile-dialog-fit-body')}>{children}</div>
            {footer && (
              <footer className="flex shrink-0 flex-col-reverse gap-3 border-t border-primary/10 px-5 py-4 sm:flex-row sm:justify-end">
                {footer}
              </footer>
            )}
          </DialogPanel>
        </div>
      </div>
    </Dialog>
  );
}
