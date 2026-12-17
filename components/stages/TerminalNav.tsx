import Link from 'next/link';
import ModeMark from '@/components/stages/ModeMark';
import { useRouter } from 'next/router';
import { useEffect, useRef, useState } from 'react';
import { useNavOffset } from '@/lib/hooks/useNavOffset';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { reducedMotion } from '@/lib/ui/reducedMotion';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { STAGES_TEXT } from './strings';

/**
 * The Terminal's section bar, the way the game puts it: a row of hexagonal marks
 * along the bottom of the screen, the current one lifted and named.
 *
 * The game's Terminal is five scenes rather than one list, and this is how it moves
 * between them. Sections not built yet render locked -- which is the game's own
 * idiom for a panel you cannot enter (Seasonal Challenge draws its unopened slots
 * exactly that way) rather than a promise in a comment.
 *
 * The marks are the game's own emblems, painted as masks so the current tab's teal
 * reaches them; they are drawn larger than the label because line art this fine is a
 * smudge at 10px.
 *
 * Under 1040px the row becomes a menu. Seven tabs do not fit a phone, and a
 * sideways-scrolling bar hides most of them behind a gesture with nothing to say it is
 * there -- so the bar shows the section you are IN, and the button opens the rest. Not
 * at the site nav's 900px: the row needs 967px in Rajdhani, which the frame has only
 * from a 1040px window, and it is one row or a menu, never two rows
 * (styles/stages/stages-terminal.css).
 */
export interface TerminalSection {
  /** Also its name's message: `terminal.<key>` (./strings.ts). */
  key: 'terminal' | 'score' | 'supplies' | 'regular' | 'exploration' | 'seasonal' | 'all';
  href?: string;
  /** The section's emblem in public/mode-marks/, drawn as a mask. */
  mark?: string;
  /** Drawn instead, for the two sections no emblem exists for. */
  glyph?: string;
}

export const TERMINAL_SECTIONS: TerminalSection[] = [
  // The game's own order down the Terminal's left rail, which is what a reader who has
  // the game open is looking for. All Operations is last because it is ours rather than
  // the game's -- there is no such panel in the Terminal.
  //
  // Terminal is the board itself and All Operations is ours, so neither has an emblem in
  // the set; those two keep a glyph. Long-Term Exploration takes Integrated Strategies'
  // mark and Seasonal Challenge takes Contingency Contract's -- the mode each of those
  // scenes leads with.
  { key: 'terminal', href: '/stages', glyph: '◈' },
  { key: 'score', href: '/stages/score', mark: 'score.svg' },
  { key: 'supplies', href: '/stages/supplies', mark: 'supplies.svg' },
  { key: 'regular', href: '/stages/regular', mark: 'regular-tasks.svg' },
  { key: 'exploration', href: '/stages/exploration', mark: 'integrated-strategies.svg' },
  { key: 'seasonal', href: '/stages/seasonal', mark: 'contingency-contract.svg' },
  { key: 'all', href: '/stages/all', glyph: '▤' },
];

/**
 * The tab a press on the bar left, carried across the route change to the next section's
 * bar (each section mounts its own), which slides its underline over from there and fades
 * the scene up (styles/core/motion.css, U7). Read once and dropped; a press that did not
 * become a move (a failed route, a modified click) leaves nothing a later Back could play.
 * Measured against the strip, which is the same on every section.
 */
let leaving: { href: string; left: number; width: number; at: number } | null = null;
/** How long a press may wait for its section to mount, and how long the marks stay on. */
const LEAVING_MS = 3000;
const SHIFT_MS = 350;

/** A section's emblem, or its stand-in glyph. */
function Mark({ section }: { section: TerminalSection }) {
  if (section.mark) return <ModeMark name={section.mark} className="terminal-tab-mark" />;
  return <span className="terminal-tab-mark" aria-hidden="true">{section.glyph}</span>;
}

export default function TerminalNav({ current }: { current: string }) {
  const { pathname, events } = useRouter();
  const t = useSiteText(STAGES_TEXT);
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement | null>(null);
  const toggle = useRef<HTMLButtonElement | null>(null);

  // Picking a section navigates, so the menu closes itself on arrival rather than
  // needing every link to remember to.
  useEffect(() => { setOpen(false); }, [pathname]);

  // Escape, which gives the focus back to the button, and a press anywhere else.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); toggle.current?.focus({ preventScroll: true }); } };
    const onDown = (e: PointerEvent) => {
      if (!menu.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
    };
  }, [open]);
  /* Where the bar sticks: directly under the site nav, which is `position: fixed`
     and changes height when it collapses on scroll (lib/hooks/useNavOffset). */
  const bar = useRef<HTMLElement | null>(null);
  const top = useNavOffset();

  /* Arriving from a press on the last section's bar: the underline starts under the tab that
     was left and the scene fades up, then both marks come off. Before paint, so the first
     frame is already the start of the slide. First loads, direct visits and Back find no
     press, and nothing moves. */
  const strip = useRef<HTMLDivElement | null>(null);
  useClientLayoutEffect(() => {
    const was = leaving;
    const list = strip.current;
    if (!was || !list || was.href !== pathname || performance.now() - was.at > LEAVING_MS || reducedMotion()) { leaving = null; return; }
    const root = document.documentElement;
    /* A phone's bar is a closed menu with no underline to slide: there only the scene fades. */
    const here = list.querySelector<HTMLElement>(':scope > .tab[aria-current="page"]');
    if (here?.offsetWidth && was.width) {
      list.style.setProperty('--terminal-from-x', `${was.left - here.offsetLeft}px`);
      list.style.setProperty('--terminal-from-w', String(was.width / here.offsetWidth));
    }
    root.setAttribute('data-terminal-shift', '');
    const clear = () => {
      root.removeAttribute('data-terminal-shift');
      list.style.removeProperty('--terminal-from-x');
      list.style.removeProperty('--terminal-from-w');
    };
    /* The record is dropped once the slide is over, not on reading it, so a second run of
       this effect (React's StrictMode runs it twice) finds it too. */
    const drop = () => { if (leaving === was) leaving = null; };
    const timer = window.setTimeout(() => { clear(); drop(); }, SHIFT_MS);
    return () => { window.clearTimeout(timer); clear(); window.setTimeout(drop, 0); };
  }, [pathname]);
  useEffect(() => {
    const forget = () => { leaving = null; };
    events.on('routeChangeError', forget);
    return () => events.off('routeChangeError', forget);
  }, [events]);

  // What the collapsed bar names. `current` is what the page says it is; the pathname
  // is the fallback, and Terminal is the fallback's fallback -- a bar that named
  // nothing would be a button with no label on it.
  const here = TERMINAL_SECTIONS.find((s) => s.key === current)
    ?? TERMINAL_SECTIONS.find((s) => s.href === pathname)
    ?? TERMINAL_SECTIONS[0];

  return (
    <nav
      ref={bar}
      className="terminal-bar"
      aria-label={t('terminal.sections')}
      style={top == null ? undefined : { top: `${top}px` }}
    >
      <div
        className="terminal-bar-inner"
        ref={menu}
        /* Tabbing out of the open menu closes it, as a press outside does. */
        onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
        /* The arrows walk the way the list runs: along the row, or down the open menu. Focus
           only; Enter goes there. */
        onKeyDown={(e) => {
          if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
          const links = Array.from(e.currentTarget.querySelectorAll('a'));
          const index = links.findIndex((link) => link === e.target);
          const keys = open ? ['ArrowUp', 'ArrowDown'] : ['ArrowLeft', 'ArrowRight'];
          if (index < 0 || !keys.includes(e.key)) return;
          e.preventDefault();
          links.at((index + (e.key === keys[0] ? -1 : 1)) % links.length)?.focus();
        }}
      >
        {/* Mobile only, and it comes FIRST so the section you are in is the thing you
            read: the button is the current tab, wearing its own emblem, and opening it
            drops the rest of the list under the bar. */}
        <button
          type="button"
          className="terminal-bar-toggle"
          ref={toggle}
          aria-controls="terminal-sections"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          <Mark section={here} />
          <span className="terminal-tab-label">{t(`terminal.${here.key}`)}</span>
          <span className="terminal-bar-burger" aria-hidden="true" />
        </button>

        {/* The site's tab look (.tabs / .tab in arkpedia-theme.css), on links: these
            move between routes, so they are <a aria-current="page">, not role="tab".
            Packed from the frame's left edge like every tab strip -- the row was
            centred, which put TERMINAL 27px right of the eyebrow and h1 under it. */}
        <div id="terminal-sections" className={`tabs terminal-tabs${open ? ' open' : ''}`} ref={strip}>
        {TERMINAL_SECTIONS.map((s) => {
          const active = s.key === current || (s.href && s.href === pathname);
          if (!s.href) {
            return (
              <span key={s.key} className="tab" aria-disabled="true" title={t('terminal.notBuilt')}>
                <Mark section={s} />
                <span className="terminal-tab-label">{t(`terminal.${s.key}`)}</span>
              </span>
            );
          }
          const href = s.href;
          return (
            <Link prefetch={false}
              key={s.key}
              href={href}
              /* scroll={false} for the same reason the stage rail has it: these are
                 sections of one screen, not separate documents. */
              scroll={false}
              className="tab"
              aria-current={active ? 'page' : undefined}
              onClick={(e) => {
                const from = strip.current?.querySelector<HTMLElement>(':scope > .tab[aria-current="page"]');
                if (active || !from || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                leaving = { href, left: from.offsetLeft, width: from.offsetWidth, at: performance.now() };
              }}
            >
              <Mark section={s} />
              <span className="terminal-tab-label">{t(`terminal.${s.key}`)}</span>
            </Link>
          );
        })}
        </div>
      </div>
    </nav>
  );
}
