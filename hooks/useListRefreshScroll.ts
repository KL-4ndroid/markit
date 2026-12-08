'use client';

import { useCallback, useLayoutEffect, useRef, type MutableRefObject } from 'react';

/**
 * Web presentation only. Each caller is already keyed by its authenticated
 * actor/owner/role scope. Never retain rows or persist skeleton scroll.
 * Existing route-return restoration owns the actual clamped scroll operation.
 */
export function useListRefreshScroll(
  ready: boolean,
  pending: MutableRefObject<number | null>,
  opening: MutableRefObject<boolean>,
): (position: number) => void {
  const wasReady = useRef(false);
  const lastReadyScroll = useRef(0);

  const rememberRestoredScroll = useCallback((position: number) => {
    lastReadyScroll.current = position;
  }, []);

  useLayoutEffect(() => {
    if (!ready) {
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
    window.addEventListener('scroll', remember, { passive: true });
    return () => window.removeEventListener('scroll', remember);
  }, [ready, pending, opening]);

  return rememberRestoredScroll;
}
