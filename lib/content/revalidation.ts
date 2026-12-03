import { CLOCK_ROUTES } from './pageClock';

export const DEFAULT_CONTENT_REVALIDATE = 900;
export const CLOCK_CONTENT_REVALIDATE = 3600;

/** Content publication and the noon Zurich cron refresh released pages on demand via
 * `/api/release-refresh`, so ISR fallback intervals stay long (15m default, 1h on clock
 * routes) instead of re-rendering and rewriting R2 every minute. */
export function defaultContentRevalidate(route: string): number {
  return CLOCK_ROUTES.includes(route) ? CLOCK_CONTENT_REVALIDATE : DEFAULT_CONTENT_REVALIDATE;
}
