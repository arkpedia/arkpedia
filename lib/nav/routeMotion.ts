import { reducedMotion } from '@/lib/ui/reducedMotion';
import type { NextRouter } from 'next/router';

/**
 * The nav bar's loading line (styles/core/nav.css .site-nav::after, its run in
 * styles/core/motion.css): html[data-route="pending"] while a page is slow to come.
 *
 * Set only once a navigation has taken PENDING_MS, so a quick hop shows nothing, and never
 * for a shallow change (a filter or tab writing the URL loads nothing). Under reduced motion
 * the line is a still rule and simply goes when the page arrives; with motion it fades out
 * as "settling", still running so it does not jump back to its start. An error clears it
 * at once. Called from both sites' _app; returns its own teardown.
 */
const PENDING_MS = 150;
// A frame past motion.css's 120ms fade, so the segment is out of sight before it stops.
const SETTLE_MS = 160;
const ROUTE = 'data-route';

export function watchRouteMotion(router: NextRouter): () => void {
  const root = document.documentElement;
  let wait: ReturnType<typeof setTimeout> | undefined;
  let settle: ReturnType<typeof setTimeout> | undefined;
  let latest: string | null = null;
  const clear = () => {
    clearTimeout(wait);
    clearTimeout(settle);
    root.removeAttribute(ROUTE);
  };
  const start = (url: string, { shallow }: { shallow: boolean }) => {
    if (shallow) return;
    latest = url;
    clear();
    wait = setTimeout(() => root.setAttribute(ROUTE, 'pending'), PENDING_MS);
  };
  const complete = () => {
    clearTimeout(wait);
    if (root.getAttribute(ROUTE) !== 'pending' || reducedMotion()) {
      clear();
      return;
    }
    root.setAttribute(ROUTE, 'settling');
    settle = setTimeout(() => root.removeAttribute(ROUTE), SETTLE_MS);
  };
  /* Next reports a navigation cut short by the next one before that one starts (or, for a
     hash-only jump, instead of a start), so an error clears the line. A late one, from a
     navigation already replaced by a newer start, is not this line's to clear. */
  const error = (err: { cancelled?: boolean } | null, url: string) => {
    if (err?.cancelled && latest !== null && url !== latest) return;
    clear();
  };
  // Restored from the back-forward cache: whatever was pending when the page was left is not.
  const restored = (event: PageTransitionEvent) => {
    if (event.persisted) clear();
  };
  window.addEventListener('pageshow', restored);
  router.events.on('routeChangeStart', start);
  router.events.on('routeChangeComplete', complete);
  router.events.on('routeChangeError', error);
  return () => {
    router.events.off('routeChangeStart', start);
    router.events.off('routeChangeComplete', complete);
    router.events.off('routeChangeError', error);
    window.removeEventListener('pageshow', restored);
    clear();
  };
}
