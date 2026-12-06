import type { ViewportPort, VisibleViewport } from '@/lib/platform/contracts/viewport';
import { webViewport } from '@/lib/platform/web/viewport';

let active: ViewportPort = webViewport;

export function observeVisibleViewport(listener: (viewport: VisibleViewport | null) => void) {
  return active.subscribe(listener);
}

export function installViewportPort(port: ViewportPort): () => void {
  const previous = active;
  active = port;
  return () => { if (active === port) active = previous; };
}
