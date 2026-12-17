import { CLOCK_ROUTES } from './pageClock';

/** Fixed server-owned routes regenerated after a published pointer reaches the servers.
 * Clock pages cache their large SSR payloads for 1 hour (revalidation.ts), and
 * /music caches for 1 hour alongside live-feed pages with longer intervals. Refresh them
 * on publication so a new content release does not wait for those cache intervals. */
export const RELEASE_REFRESH_ROUTES: readonly string[] = [...CLOCK_ROUTES, '/music', '/endfield/music'];
