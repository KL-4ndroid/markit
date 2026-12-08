'use client';

import { useCallback, useLayoutEffect, useRef, type MutableRefObject } from 'react';
import { clampListScroll } from '@/lib/navigation/list-scroll-position';

/**
 * Web presentation only. Each caller is already keyed by its authenticated
 * actor/owner/role scope. Never retain rows or persist skeleton scroll.
 * Existing route-return restoration owns the actual clamped scroll operation.
 */
export function useListRefreshScroll(
  ready: boolean,
  pending: MutableRefObject<number | null>,
  opening: MutableRefObject<boolean>,
  resultCount: number,
  viewKey: string,
): (position: number, requested: number) => void {
  const wasReady = useRef(false);
  const lastReadyScroll = useRef(0);
  const clampedRestore = useRef<{ position: number; count: number; viewKey: string } | null>(null);

  const rememberRestoredScroll = useCallback((position: number, requested: number) => {
    lastReadyScroll.current = position;
    // A browser can retain its former offset internally even after clamping.
    // Only protect a genuinely shortened restore, for the next expansion.
    clampedRestore.current = requested - position > 3
      ? { position, count: resultCount, viewKey }
      : null;
  }, [resultCount, viewKey]);

  useLayoutEffect(() => {
    if (!ready) {
      clampedRestore.current = null;
      if (wasReady.current && !opening.current && pending.current === null) {
        pending.current = lastReadyScroll.current;
      }
      wasReady.current = false;
      return;
    }

    wasReady.current = true;
    const remember = () => {
      if (!opening.current && pending.current === null) {
        lastReadyScroll.current = window.scrollY;
      }
    };
    // Do not sample after a skeleton has replaced the list: browsers may
    // already have clamped scroll. Capture only while this list is ready.
    remember();
    const cancelPending = () => {
      if (opening.current) return;
      if (pending.current === null && clampedRestore.current === null) return;
      clampedRestore.current = null;
      pending.current = null;
      lastReadyScroll.current = window.scrollY;
    };
    const cancelForScrollKey = (event: KeyboardEvent) => {
      if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key)) {
        cancelPending();
      }
    };
    // A new deliberate gesture in a ready list wins over an old restore.
    // A scroll event alone can be browser clamping, not user intent.
    window.addEventListener('scroll', remember, { passive: true });
    window.addEventListener('pointerdown', cancelPending, { passive: true, capture: true });
    window.addEventListener('touchstart', cancelPending, { passive: true, capture: true });
    window.addEventListener('wheel', cancelPending, { passive: true, capture: true });
    window.addEventListener('keydown', cancelForScrollKey, true);
    return () => {
      window.removeEventListener('scroll', remember);
      window.removeEventListener('pointerdown', cancelPending, true);
      window.removeEventListener('touchstart', cancelPending, true);
      window.removeEventListener('wheel', cancelPending, true);
      window.removeEventListener('keydown', cancelForScrollKey, true);
    };
  }, [ready, pending, opening]);

  useLayoutEffect(() => {
    const saved = clampedRestore.current;
    if (!saved) return;
    if (!ready || opening.current || pending.current !== null || saved.viewKey !== viewKey) {
      clampedRestore.current = null;
      return;
    }
    if (resultCount === saved.count) return;
    if (resultCount < saved.count) {
      clampedRestore.current = null;
      return;
    }

    // A one-shot correction after expansion, not a permanent scroll lock.
    // No write if the browser already kept the clamped offset.
    let secondFrame = 0;
    const firstFrame = window.requestAnimationFrame(() => {
      secondFrame = window.requestAnimationFrame(() => {
        if (clampedRestore.current !== saved || opening.current || pending.current !== null) return;
        clampedRestore.current = null;
        const root = document.scrollingElement ?? document.documentElement;
        const position = clampListScroll(saved.position, root.scrollHeight, root.clientHeight);
        if (Math.abs(window.scrollY - position) > 1) {
          window.scrollTo({ top: position, behavior: 'instant' });
        }
        lastReadyScroll.current = window.scrollY;
      });
    });
    return () => {
      window.cancelAnimationFrame(firstFrame);
      window.cancelAnimationFrame(secondFrame);
    };
  }, [ready, resultCount, viewKey, pending, opening]);

  return rememberRestoredScroll;
}
