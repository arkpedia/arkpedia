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

/** Ends the welcome for good and hides it at once. */
export function finishWelcome(): void {
  try { localStorage.setItem(WELCOME_KEY, 'done'); } catch { /* Storage blocked: it shows again next visit. */ }
  document.documentElement.removeAttribute(FIRST_VISIT_ATTRIBUTE);
}
