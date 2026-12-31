import { reducedMotion } from '@/lib/ui/reducedMotion';
/**
 * Arkpedia's two editions: Arknights, and Endfield under /endfield. The Endfield static export
 * on its own origin still serves readers until its addresses redirect here.
 * The header's edition switch links each to the other and hands the transition across in
 * the URL's fragment, which the arriving page reads before its first paint and strips
 * (arrivalScript below).
 *
 * The other site's address can be pointed at a local server for testing with
 * NEXT_PUBLIC_EDITION_URL_ARKNIGHTS / NEXT_PUBLIC_EDITION_URL_ENDFIELD.
 */
export type Edition = 'arknights' | 'endfield';

/**
 * The edition a build's pages are when their route does not say (lib/edition/routes.ts
 * pageEdition): all Endfield in the Endfield static export (endfield/next.config.js sets
 * NEXT_PUBLIC_ENDFIELD_EDITION), Arknights in this app. Whatever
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

/** Each edition's front page from the page on screen: both are in this app, and the Endfield
 *  site's own pages reach Arkpedia on www. */
export const EDITION_HOME: Record<Edition, string> = SITE_EDITION === 'endfield'
  ? { arknights: EDITION_URL.arknights.replace(/\/?$/, '/'), endfield: '/' } : { arknights: '/', endfield: '/endfield' };

/** The address the switch from `from` leads to. */
export const switchHref = (from: Edition) => EDITION_HOME[otherEdition(from)] + arrivalHash(from);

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
  return `(function(){try{if(location.hash!==${JSON.stringify(arrivalHash(from))})return;history.replaceState(history.state,'',location.pathname+location.search);if(document.documentElement.dataset.ambient==='off'||window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches)return;var r=document.documentElement;r.setAttribute('data-edition-arrival',${JSON.stringify(here)});r.setAttribute('data-edition-arrival-stamp',${JSON.stringify(EDITION_NAME[here])});}catch(e){}})();`;
}

/** The same arrival when the other edition is in this app and the router changes the page: played as
 *  the departing sweep goes, so the new page is uncovered by it. */
export function playArrival(here: Edition): void {
  if (reducedMotion()) return;
  const root = document.documentElement;
  root.setAttribute('data-edition-arrival', here);
  root.setAttribute('data-edition-arrival-stamp', EDITION_NAME[here]);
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
