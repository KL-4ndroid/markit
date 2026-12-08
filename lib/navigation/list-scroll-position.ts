export function clampListScroll(position: number, scrollHeight: number, viewportHeight: number): number {
  if (!Number.isFinite(position) || !Number.isFinite(scrollHeight) || !Number.isFinite(viewportHeight)) return 0;
  return Math.max(0, Math.min(position, scrollHeight - viewportHeight));
}
