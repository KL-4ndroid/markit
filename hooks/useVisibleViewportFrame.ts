'use client';

import { useCallback, useRef } from 'react';
import { bindVisibleViewportFrame } from '@/lib/layout/visible-viewport-frame';
import { observeVisibleViewport } from '@/lib/platform/viewport-capability';

/** Subscribe on portal attachment, detach on close/ref replacement. */
export function useVisibleViewportFrame(compactHeight = 320) {
  const cleanup = useRef<(() => void) | null>(null);
  return useCallback((frame: HTMLDivElement | null) => {
    cleanup.current?.();
    cleanup.current = null;
    if (!frame) return;
    cleanup.current = bindVisibleViewportFrame(frame.style, observeVisibleViewport, compact => {
      if (compact) frame.dataset.viewportCompact = 'true';
      else delete frame.dataset.viewportCompact;
    }, compactHeight);
  }, [compactHeight]);
}
