import type { OverlayState } from './overlayProtocol';

export const OVERLAY_LAYOUTS = {
  banner: [480, 112],
  slim: [480, 56],
  cover: [256, 256],
} as const;
export type OverlayLayout = keyof typeof OVERLAY_LAYOUTS;

export function overlayUrl(origin: string, layout: OverlayLayout, reader: string) {
  // Only the read key leaves the player. Keep it out of request URLs and referrers.
  return `${origin}/music-overlay?layout=${layout}#${reader}`;
}

export function overlayPosition(state: OverlayState, ageMs: number) {
  return Math.min(state.duration || Infinity, state.position + (state.playing ? Math.max(0, ageMs) / 1000 : 0));
}

export type Snapshot = { state: OverlayState | null; sentAt: number };

/** Publish track/transport changes immediately. Between changes OBS runs its own
 * clock, so the player's half-second ticks rarely need to cross the network. */
export function needsUpdate(last: Snapshot | undefined, next: Snapshot): boolean {
  if (!last || last.state?.id !== next.state?.id) return true;
  if (!last.state || !next.state) return false;
  const age = next.sentAt - last.sentAt;
  return last.state.playing !== next.state.playing || last.state.duration !== next.state.duration
    || Math.abs(overlayPosition(last.state, age) - next.state.position) > 1.5
    || (next.state.playing && age >= 15_000);
}

export function overlayRequest(body: object, keepalive = false) {
  return fetch('/api/music/overlay', {
    method: 'POST', credentials: 'omit', cache: 'no-store', keepalive,
    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
}
