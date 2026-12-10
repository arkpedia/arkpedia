import Router from 'next/router';

/**
 * Whether the reader has pressed, clicked or typed anything since this page arrived.
 *
 * Motion that answers the reader (a figure re-printing, a new result rising in) must never
 * play on a page's own load: saved plans come back from local storage after the first
 * render and the pull odds land seconds later, and neither is something the reader did.
 * A once-per-document flag would stay true across client navigation, so the mark resets
 * when the site starts moving to another page (the press that started that move comes
 * before, and is cleared with it: the capture listeners here run before the link's own handler
 * starts the route change).
 *
 * The listeners are installed on first use, in the browser only; the server and the
 * hydrating render always see false, so nothing they draw differs.
 */
let input = false;
let installed = false;

function mark() { input = true; }

function install() {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  document.addEventListener('pointerdown', mark, { capture: true, passive: true });
  document.addEventListener('keydown', mark, { capture: true, passive: true });
  // A click with no press before it: assistive technology activating a control, a script's click().
  document.addEventListener('click', mark, { capture: true, passive: true });
  Router.events.on('routeChangeStart', () => { input = false; });
}

export function readerActedSinceArrival(): boolean {
  install();
  return input;
}

/** Call once from the app shell so the first press on a page is never missed. */
export function watchReaderInput() {
  install();
}
