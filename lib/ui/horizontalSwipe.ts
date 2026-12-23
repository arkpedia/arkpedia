/** Ignore taps and mostly vertical gestures, even if a long scroll drifts sideways. */
export function horizontalSwipe(dx: number, dy: number): -1 | 1 | null {
  if (Math.abs(dx) < 48 || Math.abs(dx) <= Math.abs(dy) * 1.5) return null;
  return dx < 0 ? 1 : -1;
}
