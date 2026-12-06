// A presentation-only capability. No device-specific rules in domain code.
export interface VisibleViewport {
  height: number;
  top: number;
}

export interface ViewportSample {
  height: number;
  offsetTop: number;
  scale: number;
}

// Return null during user-initiated pinch zoom; CSS fallback preserves zoom.
export function normalizeVisibleViewport(sample: ViewportSample | null): VisibleViewport | null {
  if (!sample || !Number.isFinite(sample.height) || sample.height <= 0 ||
      !Number.isFinite(sample.offsetTop) || !Number.isFinite(sample.scale) ||
      Math.abs(sample.scale - 1) > .01) return null;
  return { height: Math.round(sample.height), top: Math.max(0, Math.round(sample.offsetTop)) };
}

export interface ViewportPort {
  subscribe(listener: (viewport: VisibleViewport | null) => void): () => void;
}
