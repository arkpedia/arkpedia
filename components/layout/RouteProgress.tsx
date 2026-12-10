import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';

/**
 * The loading line: a 2px teal line across the top of the window while the next page is
 * on its way. A page can take a second or more to come (a Worker starting cold), and
 * until now nothing said a click had been heard. It shows only after 120ms, so a page
 * that is already here never flashes it, and only for a navigation to another page (a
 * shallow change of the query is the same page). On arrival it runs to the end and fades.
 *
 * It also marks the root data-route-arrival from the click until the next page's title has
 * been drawn in, so that entrance belongs to moving between pages, not to opening one.
 *
 * Paint lives in nav.css (.route-progress) and the movement in motion.css: with reduced
 * motion the line still appears while loading, standing still, and goes when the page is in.
 * Fixed, out of the flow, never focusable: it moves nothing and announces nothing.
 */
type State = 'idle' | 'loading' | 'done';

export default function RouteProgress() {
  const router = useRouter();
  const [state, setState] = useState<State>('idle');

  useEffect(() => {
    let showTimer: ReturnType<typeof setTimeout> | undefined;
    let hideTimer: ReturnType<typeof setTimeout> | undefined;
    let arrivalTimer: ReturnType<typeof setTimeout> | undefined;
    const root = document.documentElement;
    const start = (_url: string, { shallow }: { shallow: boolean }) => {
      if (shallow) return;
      clearTimeout(hideTimer);
      clearTimeout(showTimer);
      clearTimeout(arrivalTimer);
      // A second click while the last line finishes starts a fresh line, never runs it back.
      setState('idle');
      showTimer = setTimeout(() => setState('loading'), 120);
      // The arriving page's title is drawn in (motion.css, title-draw) while this is on. The
      // title still on screen is the one leaving: it is marked so it is not drawn again.
      document.querySelectorAll('.page-header h1').forEach((h1) => h1.setAttribute('data-route-left', ''));
      root.setAttribute('data-route-arrival', '');
    };
    const end = () => {
      clearTimeout(showTimer);
      setState((now) => (now === 'loading' ? 'done' : 'idle'));
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => setState('idle'), 520);
      clearTimeout(arrivalTimer);
      arrivalTimer = setTimeout(() => root.removeAttribute('data-route-arrival'), 700);
    };
    router.events.on('routeChangeStart', start);
    router.events.on('routeChangeComplete', end);
    router.events.on('routeChangeError', end);
    return () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      clearTimeout(arrivalTimer);
      root.removeAttribute('data-route-arrival');
      router.events.off('routeChangeStart', start);
      router.events.off('routeChangeComplete', end);
      router.events.off('routeChangeError', end);
    };
  }, [router.events]);

  return <div className="route-progress" data-state={state} aria-hidden="true" />;
}
