import { flushSync } from 'react-dom';

/**
 * Switching the theme, for both sites: Arkpedia's ThemeToggle and the Endfield edition's
 * Settings (endfield/components/Server.tsx).
 *
 * The new theme wipes across the page from the right, where Settings sits, behind a
 * slanted edge (styles/core/motion.css, "Motion sweep 2026-12: theme switch"). It is a
 * view transition: the browser pictures the page in the old theme, the theme changes
 * underneath, and the picture of the new one is uncovered over the old. Only paint moves;
 * the page under it changed in one step, as it always has.
 *
 * Without the API, or when the reader asked for reduced motion, the theme changes at once.
 * A second press while a wipe runs ends that wipe and applies its own theme at once.
 *
 * Dark is no attribute and light is data-theme="light" on both sites; both boot scripts
 * (pages/_document.tsx, endfield/pages/_document.tsx) set only the light one.
 */
export type Theme = 'light' | 'dark';

/** What a running view transition gives back. TypeScript's DOM library does not describe
 *  startViewTransition, so the shape is named here (as StrongholdCompanion.tsx does). */
interface Wipe {
  ready: Promise<void>;
  finished: Promise<void>;
  skipTransition: () => void;
}

/** The attribute that scopes the wipe's CSS, set only while one runs. */
export const THEME_WIPE = 'data-theme-wipe';

let running: Wipe | null = null;
let pressed = 0;

/**
 * Applies `next`: the attribute, the browser chrome's colour (`themeColor`, each site's own
 * --bg), the stored choice, and `render`, the caller's React state for the button's label.
 * `render` runs inside flushSync so the picture of the new theme already says what the
 * button will do next.
 */
export function switchTheme(next: Theme, { themeColor, render }: { themeColor: string; render: () => void }): void {
  const root = document.documentElement;
  const press = ++pressed;
  const apply = () => {
    // A press that came after this one has already applied its own theme.
    if (press !== pressed) return;
    flushSync(render);
    if (next === 'light') root.setAttribute('data-theme', 'light');
    else root.removeAttribute('data-theme');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeColor);
    try {
      localStorage.setItem('theme', next);
    } catch {
      // Storage blocked: the theme lasts for this visit only.
    }
  };

  const start = (document as Document & { startViewTransition?: (update: () => void) => Wipe }).startViewTransition;
  if (running) {
    running.skipTransition();
    apply();
    return;
  }
  if (!start || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    apply();
    return;
  }

  // Set before the old picture is taken: the rules under it keep the nav bars and any named
  // part in the one picture of the page, and stop every transition.
  root.setAttribute(THEME_WIPE, next);
  const wipe = start.call(document, apply);
  running = wipe;
  /* A picture that never finishes is the old page left lying over the live one (the
     Stronghold companion saw that on a phone), so a wipe still up well past its 520ms is
     dropped: the live page under it is already in the new theme. */
  const bail = window.setTimeout(() => wipe.skipTransition(), 1200);
  // A skip before the animation starts rejects `ready`; nothing is wrong when it does.
  wipe.ready.catch(() => {});
  // then(done, done), not finally: `finished` rejects when the update throws.
  const done = () => {
    window.clearTimeout(bail);
    if (running !== wipe) return;
    running = null;
    root.removeAttribute(THEME_WIPE);
  };
  wipe.finished.then(done, done);
}
