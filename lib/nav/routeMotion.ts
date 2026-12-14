import type { NextRouter } from 'next/router';

/**
 * The nav bar's loading line (styles/core/nav.css .site-nav::after, its run in
 * styles/core/motion.css): html[data-route="pending"] while a page is slow to come.
 *
 * Set only once a navigation has taken PENDING_MS, so a quick hop shows nothing, and never
 * for a shallow change (a filter or tab writing the URL loads nothing). Under reduced motion
 * the line is a still rule and simply goes when the page arrives; with motion it fades out
 * over SETTLE_MS as "settling", still running so it does not jump back to its start. An
 * error clears it at once. Called from both sites' _app; returns its own teardown.
 */
const PENDING_MS = 150;
const SETTLE_MS = 120;
const ROUTE = 'data-route';

export function watchRouteMotion(router: NextRouter): () => void {
  const root = document.documentElement;
  let wait: ReturnType<typeof setTimeout> | undefined;
  let settle: ReturnType<typeof setTimeout> | undefined;
  const clear = () => {
    clearTimeout(wait);
    clearTimeout(settle);
    root.removeAttribute(ROUTE);
  };
  const start = (_url: string, { shallow }: { shallow: boolean }) => {
    if (shallow) return;
    clear();
    wait = setTimeout(() => root.setAttribute(ROUTE, 'pending'), PENDING_MS);
  };
  const complete = () => {
    clearTimeout(wait);
    if (root.getAttribute(ROUTE) !== 'pending' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      clear();
      return;
    }
    root.setAttribute(ROUTE, 'settling');
    settle = setTimeout(() => root.removeAttribute(ROUTE), SETTLE_MS);
  };
  // A navigation cut short by the next one reports a cancelled error after the next one
  // has started: that one's line stays.
  const error = (err: { cancelled?: boolean } | null) => {
    if (!err?.cancelled) clear();
  };
  router.events.on('routeChangeStart', start);
  router.events.on('routeChangeComplete', complete);
  router.events.on('routeChangeError', error);
  return () => {
    router.events.off('routeChangeStart', start);
    router.events.off('routeChangeComplete', complete);
    router.events.off('routeChangeError', error);
    clear();
  };
}
