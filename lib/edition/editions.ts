/**
 * Arkpedia's two editions: the Arknights site and the Endfield site, on their own origins.
 * The header's edition switch links each to the other and hands the transition across in
 * the URL's fragment, which the arriving page reads before its first paint and strips
 * (arrivalScript below).
 *
 * The other site's address can be pointed at a local server for testing with
 * NEXT_PUBLIC_EDITION_URL_ARKNIGHTS / NEXT_PUBLIC_EDITION_URL_ENDFIELD.
 */
export type Edition = 'arknights' | 'endfield';

/**
 * The edition this build's pages are. Arkpedia Endfield is moving into this app at /endfield;
 * until its pages are here, the Endfield static export (endfield/next.config.js sets
 * NEXT_PUBLIC_ENDFIELD_EDITION) is all Endfield and every other build all Arknights. Whatever
 * is kept per edition takes the edition as an argument instead of reading this, so once one
 * document can show either, each caller already says which it means.
 */
export const SITE_EDITION: Edition = process.env.NEXT_PUBLIC_ENDFIELD_EDITION === '1' ? 'endfield' : 'arknights';

export const EDITION_URL: Record<Edition, string> = {
  arknights: process.env.NEXT_PUBLIC_EDITION_URL_ARKNIGHTS || 'https://www.arkpedia.net/',
  endfield: process.env.NEXT_PUBLIC_EDITION_URL_ENDFIELD || 'https://endfield.arkpedia.net/',
};

/** The game names the sweep stamps on screen. Proper nouns: the same in every language. */
export const EDITION_NAME: Record<Edition, string> = { arknights: 'Arknights', endfield: 'Endfield' };

export const otherEdition = (edition: Edition): Edition => edition === 'arknights' ? 'endfield' : 'arknights';

/** The fragment a switch appends: which edition the reader is arriving from. */
export const arrivalHash = (from: Edition) => `#from-${from}`;

/** The address the switch from `from` leads to. */
export const switchHref = (from: Edition) => EDITION_URL[otherEdition(from)].replace(/\/?$/, '/') + arrivalHash(from);

/**
 * An inline <head> script for the edition `here`. A reader arriving through the other
 * edition's switch (and not asking for less motion) gets `data-edition-arrival` on the
 * root before the first paint, which styles/core/motion.css turns into the second half of
 * the sweep: the destination's ground over the page, fading, with the game's name leaving.
 * The fragment comes off the address at once, so a reload or a shared link plays nothing.
 * A client effect removes the attribute (clearArrival); without script the animation ends
 * transparent on its own.
 */
export function arrivalScript(here: Edition): string {
  const from = otherEdition(here);
  return `(function(){try{if(location.hash!==${JSON.stringify(arrivalHash(from))})return;history.replaceState(history.state,'',location.pathname+location.search);if(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;var r=document.documentElement;r.setAttribute('data-edition-arrival',${JSON.stringify(here)});r.setAttribute('data-edition-arrival-stamp',${JSON.stringify(EDITION_NAME[here])});}catch(e){}})();`;
}

/** Ends the arrival once its animation has had time to finish. */
export function clearArrival(): () => void {
  const root = document.documentElement;
  if (!root.hasAttribute('data-edition-arrival')) return () => {};
  const timer = window.setTimeout(() => {
    root.removeAttribute('data-edition-arrival');
    root.removeAttribute('data-edition-arrival-stamp');
  }, 1400);
  return () => window.clearTimeout(timer);
}
