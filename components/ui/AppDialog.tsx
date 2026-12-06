'use client';

import { Dialog, DialogPanel, DialogTitle } from '@headlessui/react';
import { X } from 'lucide-react';
import { type ReactNode, useCallback, useId, useRef } from 'react';
import { observeVisibleViewport } from '@/lib/platform/viewport-capability';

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
  className,
}: AppDialogProps) {
  const descriptionId = useId();
  const workspaceCleanup = useRef<(() => void) | null>(null);
  const workspace = presentation === 'workspace';
  // The dialog is portalled; subscribe when its actual DOM node attaches.
  const workspaceFrame = useCallback((frame: HTMLDivElement | null) => {
    workspaceCleanup.current?.();
    workspaceCleanup.current = null;
    if (!frame) return;
    const unsubscribe = observeVisibleViewport(viewport => {
      if (viewport) {
        frame.style.setProperty('--workspace-visible-height', viewport.height + 'px');
        frame.style.setProperty('--workspace-visible-top', viewport.top + 'px');
      } else {
        frame.style.removeProperty('--workspace-visible-height');
        frame.style.removeProperty('--workspace-visible-top');
      }
    });
    workspaceCleanup.current = () => {
      unsubscribe();
      frame.style.removeProperty('--workspace-visible-height');
      frame.style.removeProperty('--workspace-visible-top');
    };
  }, []);

  return (
    <Dialog
      open={open}
      onClose={dismissible ? onClose : () => {}}
      className={layer === 'critical' ? 'relative z-critical' : 'relative z-dialog'}
    >
      <div className={cn('fixed inset-0 bg-deep/35 backdrop-blur-sm', workspace && 'mobile-workspace-backdrop')} aria-hidden="true" />
      <div ref={workspace && open ? workspaceFrame : undefined} className={cn('fixed inset-0 overflow-y-auto', presentation === 'sheet' ? 'p-0 sm:p-4' : 'p-4', workspace && 'mobile-workspace-frame')}>
        <div className={cn('flex min-h-full justify-center', presentation === 'sheet' ? 'items-end sm:items-center' : 'items-center', workspace && 'mobile-workspace-position')}>
          <DialogPanel
            aria-describedby={description ? descriptionId : undefined}
            className={cn(
              'japanese-surface-card flex max-h-[90dvh] w-full flex-col overflow-hidden',
              SIZE_CLASSES[size],
              presentation === 'sheet' && 'max-h-[85dvh] pb-[env(safe-area-inset-bottom)] max-sm:rounded-b-none',
              workspace && 'mobile-workspace-panel',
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
                  label="關閉"
                  icon={<X className="h-5 w-5" aria-hidden="true" />}
                  onClick={onClose}
                  className="-mr-2 -mt-1"
                />
              )}
            </header>
            <div className={cn('min-h-0 overflow-y-auto overscroll-contain px-5 py-5', workspace && 'mobile-workspace-body')}>{children}</div>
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
