import type { ViewportPort } from '@/lib/platform/contracts/viewport';

// A presentation-only sink. The adapter owns browser events; this module
// neither reads device globals nor changes focus or scroll position.
interface FrameStyle {
  setProperty(name: string, value: string): void;
  removeProperty(name: string): unknown;
}
type SetCompact = (compact: boolean) => void;

export function bindVisibleViewportFrame(
  style: FrameStyle,
  subscribe: ViewportPort['subscribe'],
  setCompact: SetCompact = () => {},
  compactHeight = 320,
): () => void {
  let active = true;
  const clear = () => {
    style.removeProperty('--workspace-visible-height');
    style.removeProperty('--workspace-visible-top');
    setCompact(false);
  };
  const unsubscribe = subscribe(viewport => {
    if (!active) return;
    if (!viewport) { clear(); return; }
    style.setProperty('--workspace-visible-height', viewport.height + 'px');
    style.setProperty('--workspace-visible-top', viewport.top + 'px');
    setCompact(viewport.height < compactHeight);
  });
  return () => {
    if (!active) return;
    active = false;
    unsubscribe();
    clear();
  };
}
