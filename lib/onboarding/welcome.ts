import { PRIVACY_KEY } from '@/lib/privacy/preferences';

/** The first visit's welcome on the home page (components/home/WelcomeSetup): 'pending' while
 *  it is to show, 'done' once the reader has finished with it. */
export const WELCOME_KEY = 'arkpedia:welcome-v1';
/** On <html> while the welcome is pending: the only thing that shows the panel (front.css). */
export const FIRST_VISIT_ATTRIBUTE = 'data-first-visit';
/** The Intro's earlier first-visit offer, Preview only: a reader who answered it has visited. */
const INTRO_OFFER_KEY = 'arkpedia:intro-offer-v1';

/** For _document, before the first paint. A first visit is one with no welcome answer, no
 *  privacy choice and no answer to the old Intro offer, so a reader from before the welcome
 *  shipped never gets it; it stays pending across pages and reloads until finished. */
export function welcomeBootScript(): string {
  const [w, p, o, a] = [WELCOME_KEY, PRIVACY_KEY, INTRO_OFFER_KEY, FIRST_VISIT_ATTRIBUTE].map(value => JSON.stringify(value));
  return `(function(){try{var s=localStorage,w=s.getItem(${w});if(w===null&&s.getItem(${p})===null&&s.getItem(${o})===null){s.setItem(${w},'pending');w='pending';}if(w==='pending')document.documentElement.setAttribute(${a},'');}catch(e){}})();`;
}

/** Ends the welcome for good, without hiding it: a way in that is leaving the page keeps it
 *  drawn until the next page arrives (hideWelcome then), so home does not lurch first. */
export function markWelcomeDone(): void {
  try { localStorage.setItem(WELCOME_KEY, 'done'); } catch { /* Storage blocked: it shows again next visit. */ }
}

/** Hides the welcome now. Given the panel, a reader scrolled into it is brought to where it
 *  began, so what followed it (Events) takes its place: left alone, the page would close up by
 *  the panel's height under them and they would land a screen further down (Anti-Page Jump). */
export function hideWelcome(panel?: HTMLElement | null): void {
  const top = panel ? panel.getBoundingClientRect().top + window.scrollY : null;
  document.documentElement.removeAttribute(FIRST_VISIT_ATTRIBUTE);
  if (top === null) return;
  const settle = () => { if (window.scrollY > top) window.scrollTo({ top, behavior: 'instant' }); };
  settle();
  // The browser's scroll anchoring can move it again in the layout after this one.
  requestAnimationFrame(settle);
}

/** Ends the welcome for good and hides it at once (the Intro calls this). */
export function finishWelcome(): void {
  markWelcomeDone();
  hideWelcome();
}
