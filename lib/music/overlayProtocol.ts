/** A single recording in seconds. Artwork and credits come from the viewer's catalogue. */
export type OverlayState = { id: string; position: number; duration: number; playing: boolean };
export type OverlayKeys = { reader: string; writer: string };
export const OVERLAY_STALE_MS = 75_000;

export function isOverlayKey(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}
