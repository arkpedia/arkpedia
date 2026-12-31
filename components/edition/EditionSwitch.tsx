import { reducedMotion } from '@/lib/ui/reducedMotion';
import ContentImage from '@/components/content/ContentImage';
import Router from 'next/router';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ComponentProps, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import GameSweep from '@/components/ui/GameSweep';
import { clearArrival, EDITION_HOME, EDITION_NAME, otherEdition, playArrival, switchHref, type Edition } from '@/lib/edition/editions';
import styles from './EditionSwitch.module.css';

/** How long the character waits before ducking back, unless the reader is pointing at it
 *  or has focus on it (WCAG 2.2.1: the reader holds the time limit). */
export const PEEK_MS = 10_000;
/** The departure sweep's length before the browser is sent on (styles/core/motion.css). */
const LEAVE_MS = 820;
const HIDE_MS = 240;

export interface EditionSwitchText {
  /** The edition's maturity label: Beta, Alpha. */
  status: string;
  /** Tooltip and accessible description on the label. */
  labelTitle: string;
  /** The character's speech bubble. */
  bubble: string;
  /** The link's accessible name. */
  go: string;
}

type State = 'idle' | 'out' | 'hiding' | 'leaving';

/**
 * The current game name beside the brand, and the character
 * that peeks out from behind the wordmark when it is pressed: Endministrator on Arkpedia,
 * the Doctor on the Endfield site. The character is a link to the other edition. Followed with
 * a plain click it plays the game-switch sweep first (components/ui/GameSweep) and the arriving
 * page finishes it (lib/edition/editions.ts); a modified click opens the link the browser's way.
 * Where both editions are in this app the router changes the page, so a playing song goes on.
 *
 * Wraps the brand link it sits beside (`children`). The character and speech bubble
 * are out of flow: the bar's width budget and its measured
 * height (Sitenav --nav-h) do not change while it is out.
 */
export default function EditionSwitch({ edition, text, mascot, mascotAlt, place = 'bar', emblem, children }: {
  edition: Edition;
  text: EditionSwitchText;
  mascot: ComponentProps<typeof ContentImage>['src'];
  mascotAlt: string;
  /** 'bar' is the desktop header; 'drawer' the phone menu's header, a shorter stage. */
  place?: 'bar' | 'drawer';
  /** Optional mark from this edition's game assets. */
  emblem?: ReactNode;
  children: ReactNode;
}) {
  const [state, setState] = useState<State>('idle');
  const id = useId();
  const labelRef = useRef<HTMLButtonElement>(null);
  const linkRef = useRef<HTMLAnchorElement>(null);
  const timer = useRef<number | undefined>(undefined);
  /* The time left before it ducks back, and when the current countdown started: held while
     the reader points at it or has focus on it, resumed with what was left. */
  const left = useRef(PEEK_MS);
  const started = useRef(0);
  const held = useRef({ hover: false, focus: false });
  /* Drawn on the peek so the bar's draining line pauses exactly when the countdown does. */
  const [paused, setPaused] = useState(false);
  const href = switchHref(edition);
  const destination = otherEdition(edition);

  useEffect(() => clearArrival(), []);
  /* The other edition's header replaces this one, and its sweep, as the new page is drawn. */
  const departing = useRef(false);
  useLayoutEffect(() => () => { if (departing.current) playArrival(destination); }, [destination]);

  const stop = () => { window.clearTimeout(timer.current); timer.current = undefined; };
  const hide = useCallback((refocus = false) => {
    stop();
    setState(current => current === 'out' ? 'hiding' : current);
    if (refocus) labelRef.current?.focus();
  }, []);
  const run = useCallback(() => {
    stop();
    started.current = Date.now();
    timer.current = window.setTimeout(() => hide(), left.current);
  }, [hide]);
  const hold = (what: 'hover' | 'focus', on: boolean) => {
    held.current[what] = on;
    if (state !== 'out') return;
    setPaused(held.current.hover || held.current.focus);
    if (held.current.hover || held.current.focus) {
      if (timer.current !== undefined) left.current = Math.max(0, left.current - (Date.now() - started.current));
      stop();
    } else if (timer.current === undefined) run();
  };

  useEffect(() => {
    if (state === 'hiding') {
      const done = window.setTimeout(() => setState('idle'), HIDE_MS);
      return () => window.clearTimeout(done);
    }
    if (state !== 'out') return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // The first Escape dismisses the character, the next can close its parent drawer.
      event.preventDefault();
      event.stopPropagation();
      hide(document.activeElement === linkRef.current);
    };
    const outside = (event: Event) => {
      if (!labelRef.current?.parentElement?.contains(event.target as Node)) hide();
    };
    document.addEventListener('keydown', escape, true);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('keydown', escape, true);
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [state, hide]);
  useEffect(() => stop, []);
  /* Back from the other site through the browser's page cache: the page comes back exactly
     as it was left, covered by the sweep's last frame. */
  useEffect(() => {
    const restored = (event: PageTransitionEvent) => { if (event.persisted) { stop(); setState('idle'); } };
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, []);

  function toggle(event: MouseEvent<HTMLButtonElement>) {
    if (state === 'out') { hide(); return; }
    if (state === 'leaving') return;
    left.current = PEEK_MS;
    held.current = { hover: false, focus: false };
    setPaused(false);
    setState('out');
    run();
    /* From the keyboard, focus goes to what just appeared, the next thing to do. A pointer
       press leaves focus alone (event.detail counts the clicks; a key press makes none). */
    if (event.detail === 0) requestAnimationFrame(() => linkRef.current?.focus());
  }

  function leave(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    stop();
    setState('leaving');
    const reduced = reducedMotion();
    const home = EDITION_HOME[destination];
    const inApp = home.startsWith('/');
    // Fetched while the sweep plays, so the page is there when it has covered the screen.
    if (inApp) void Router.prefetch(home).catch(() => {});
    window.setTimeout(() => {
      if (!inApp) { window.location.assign(href); return; }
      departing.current = true;
      // Still here afterwards: another navigation took its place.
      void Router.push(home).catch(() => false).then(() => { departing.current = false; setState('idle'); });
    }, reduced ? 60 : LEAVE_MS);
  }

  const shown = state !== 'idle';
  return (
    <div className={`${styles.switch}${place === 'drawer' ? ` ${styles.drawer}` : ''}`} data-edition-switch={state} data-game={edition}>
      {children}
      <button
        ref={labelRef}
        type="button"
        className={`btn-bare ${styles.label}`}
        data-edition-label=""
        aria-expanded={state === 'out'}
        aria-controls={shown ? id : undefined}
        title={text.labelTitle}
        onClick={toggle}
      >
        {emblem}{EDITION_NAME[edition]}
      </button>
      <span className={`beta-label ${styles.status}`} data-edition-status="">{text.status}</span>
      {/* Zero-width, positioned at the wordmark or game name by CSS but after the label in the
          tab order: the label is pressed first, then what it brought out. */}
      <span className={styles.anchor}>
        {shown && (
          <a
            ref={linkRef}
            id={id}
            href={href}
            className={`${styles.peek} ${destination === 'endfield' ? 'endfield-poll' : 'arknights-accent'}`}
            data-edition-peek=""
            aria-label={text.go}
            onClick={leave}
            tabIndex={state === 'out' ? 0 : -1}
            onKeyDown={event => {
              // In compact headers the character covers the game name. Reveal it
              // again when tabbing back, without treating pointer focus as a toggle.
              if (event.key === 'Tab' && event.shiftKey) {
                event.preventDefault();
                hide(true);
              }
            }}
            data-held={paused || undefined}
            /* A mouse that moves over it, only: the character rises under the pointer that just
               pressed the label, and a resting pointer would hold the countdown from the start.
               A tap sends no leave after it, which would hold it for good. */
            onPointerMove={event => {
              if (event.pointerType === 'mouse' && !held.current.hover && (event.movementX || event.movementY)) hold('hover', true);
            }}
            onPointerLeave={event => { if (event.pointerType === 'mouse') hold('hover', false); }}
            onFocus={() => hold('focus', true)}
            onBlur={() => hold('focus', false)}
          >
            <span className={styles.stage}>
              <span className={styles.mascot} data-edition-mascot="">
                <ContentImage src={mascot} alt={mascotAlt} className={styles.mascotImage} sizes="64px" />
              </span>
            </span>
            <span className={styles.bubble} data-edition-bubble="">
              {text.bubble}
              <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M3.5 8.5 8.5 3.5M4.5 3.5h4v4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
              <span className={styles.timer} data-edition-timer="" />
            </span>
          </a>
        )}
      </span>
      {/* In <body>: the bar's backdrop-filter makes it the containing block of anything fixed
          inside it, which would hold the sweep to the bar's 57px. A menu that is a modal dialog
          is above everything in <body>, so there it is drawn in the dialog. */}
      {state === 'leaving' && createPortal(<GameSweep game={destination} stamp={EDITION_NAME[destination]} leave accent={destination === 'endfield' ? 'endfield' : 'arknights'} />, labelRef.current?.closest('dialog') ?? document.body)}
    </div>
  );
}
