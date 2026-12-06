import { normalizeVisibleViewport, type ViewportPort, type VisibleViewport } from '@/lib/platform/contracts/viewport';

// A WebView and PWA can share this browser adapter. No focus or page scrolling
// is forced, and the listener never reacts synchronously to every resize.
export const webViewport: ViewportPort = Object.freeze({
  subscribe(listener: (viewport: VisibleViewport | null) => void) {
    if (typeof window === 'undefined') return () => undefined;
    const viewport = window.visualViewport;
    if (!viewport) return () => undefined;
    let frame: number | null = null;
    const schedule = () => {
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        listener(normalizeVisibleViewport({
          height: viewport.height, offsetTop: viewport.offsetTop, scale: viewport.scale,
        }));
      });
    };
    viewport.addEventListener('resize', schedule);
    viewport.addEventListener('scroll', schedule);
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      viewport.removeEventListener('resize', schedule);
      viewport.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  },
});
