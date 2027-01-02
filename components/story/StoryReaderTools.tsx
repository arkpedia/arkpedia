import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import Link from 'next/link';
import { useSiteText } from '@/lib/i18n/useSiteText';
import type { useStoryTrail } from '@/lib/story/storyTrail';
import { STORY_TEXT } from './strings';
import StoryReadIcon from './StoryReadIcon';
import styles from './StoryReaderTools.module.css';

const glyphs = {
  bookmark: 'M5 3h14v18l-7-4.5L5 21z',
  bookmarks: 'M3 4h11v16l-5.5-3-5.5 3zM17.5 5H22m-4.5 5H22m-4.5 5H22',
  back: 'M20 12H4m7-7-7 7 7 7',
  prev: 'm15 5-7 7 7 7',
  next: 'm9 5 7 7-7 7',
  exit: 'M5 5l14 14m0-14L5 19',
  page: 'M5 2.5h10l4 4v15H5zM14 3v5h5',
  spread: 'M2 4h7l3 2 3-2h7v16h-7l-3 1-3-1H2zM12 6v15',
  strip: 'M5 2v3h14V2M5 22v-3h14v3M5 8h14v8H5z',
  scene: 'M2 5h20v14H2zM5 15h14',
  script: 'M5 2h14v20H5zM5 10h14M8 14h8M8 17h5',
  full: 'M3 9V3h6M15 3h6v6M3 15v6h6M15 21h6v-6',
  shrink: 'M3 9h6V3M15 3v6h6M3 15h6v6M15 21v-6h6',
  auto: 'M6 4l13 8-13 8z',
  pause: 'M6 4h3v16H6zM15 4h3v16h-3z',
  log: 'M4 8a9 9 0 1 1-1 7M4 3v5h5M12 7v6l4 2',
  settings: 'M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11M9 4h4v4H9zM14 10h4v4h-4zM6 16h4v4H6z',
  share: 'M10 14a4 4 0 0 0 6 0l4-4a4 4 0 0 0-6-6l-2 2m2 4a4 4 0 0 0-6 0l-4 4a4 4 0 0 0 6 6l2-2',
  zoom: 'M16 16l5 5M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M7 10h6m-3-3v6',
  reset: 'M16 16l5 5M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M7 10h6',
  external: 'M11 5H4v15h15v-7M10 14 21 3m-7 0h7v7',
  focus: 'M2 7V3h4m12 0h4v4m0 10v4h-4M6 21H2v-4M5 7c3-1 5-.4 7 1 2-1.4 4-2 7-1v9c-3-1-5-.4-7 1-2-1.4-4-2-7-1zM12 8v9',
  restore: 'M3 5h18M3 12h18M3 19h18',
  hide: 'M3 8V3h5M3 3l6 6M16 3h5v5M21 3l-6 6M3 16v5h5M3 21l6-6M16 21h5v-5M21 21l-6-6',
  rotate: 'M10 12V3H3v14h5M9 13h13v8H9zM14 4a6 6 0 0 1 6 6l-3-2m3 2 2-3',
  show: 'M3 9h18M3 15h18M9 6l3-3 3 3M9 18l3 3 3-3',
};
type Glyph = keyof typeof glyphs | 'mark' | 'done';
export function ReaderGlyph({ icon }: { icon:Glyph }) {
  if (icon === 'mark' || icon === 'done') return <StoryReadIcon read={icon === 'done'} />;
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d={glyphs[icon]} data-reader-icon={icon} />
  </svg>;
}

export function ReaderExit({ back, manga = false, origin }: { back?:string; manga?:boolean; origin?: ReturnType<typeof useStoryTrail> }) {
  const t = useSiteText(STORY_TEXT);
  if (origin) {
    const title = t(`return.${origin.to}`);
    return <button type="button" className={'btn-bare ' + styles.action} data-story-back={origin.to} onClick={origin.go}
      aria-label={title} title={title}><ReaderGlyph icon="back" /><span>{title}</span></button>;
  }
  const label = t(!back ? 'reader.close' : manga ? 'comic.back' : 'reader.library');
  return <Link prefetch={false} href={back || '/'} className={styles.action} aria-label={label} title={label}>
    <ReaderGlyph icon={back ? 'back' : 'exit'} />
    {back && <span>{t(manga ? 'page.manga' : 'reader.back')}</span>}
  </Link>;
}

export function Tool({ icon, label, tooltip, shortcut, pressed, children, disabled, onClick, dialog }: {
  icon?:Glyph; label:string; tooltip?:string; shortcut?:string; pressed?:boolean; children?:ReactNode; disabled?:boolean; onClick:()=>void; dialog?:boolean;
}) {
  return <button type="button" className={'btn-bare ' + styles.action} aria-label={label} aria-keyshortcuts={shortcut}
    title={shortcut ? label + ' (' + shortcut + ')' : tooltip ?? label}
    aria-pressed={pressed} aria-haspopup={dialog ? 'dialog' : undefined} disabled={disabled}
    onClick={event => { if (dialog) event.currentTarget.focus({ preventScroll:true }); onClick(); }}>
    {icon && <ReaderGlyph icon={icon} />}{children}
  </button>;
}

export function ReaderModes<T extends Glyph>({ options, value, onChange, label }: {
  options: {value:T; label:string; tooltip?:string}[]; value:T; onChange:(value:T)=>void; label:string;
}) {
  return <div className={styles.modes} role="group" aria-label={label}>
    {options.map(row => <Tool key={row.value} label={row.label} tooltip={row.tooltip} icon={row.value} pressed={value === row.value}
      onClick={() => { if (row.value !== value) onChange(row.value); }}>
      <span>{row.label}{row.tooltip && <small>{row.tooltip}</small>}</span>
    </Tool>)}
  </div>;
}

/** WebKit leaves focus on the page after a click. Keep Escape and arrow
 * keys with the open section or page picker until the list closes. */
export function focusReaderPicker(event: MouseEvent) {
  if (event.target instanceof Element) event.target.closest<HTMLElement>('[role=combobox]')?.focus({ preventScroll: true });
}

/** A closed, mounted site menu must not disable reader shortcuts. */
export function readerKeyBlocked(event: KeyboardEvent) {
  if (document.querySelector('[data-story-film-player]')) return true;
  if (event.key === 'Escape' && document.querySelector('[data-story-definition]')) return true;
  const target = event.target instanceof Element ? event.target : null;
  const chapter = target?.matches('[data-story-section] [role=combobox][aria-expanded=false]');
  const railFocus = (event.key === 'Escape' || /^[habfil?]$/i.test(event.key)) && target?.matches('[data-line-controls] input[type=range]');
  if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey ||
    !chapter && !railFocus && target?.closest('.story-site-header, input, textarea, select, [contenteditable], [role=combobox], [role=searchbox], [role=slider], [role=dialog], [role=listbox], .action-popover')) return true;
  return readerOverlayOpen();
}

/** Keep body portals (section picker, sound, bookmarks) in the fullscreen
 * tree. Where native fullscreen is unavailable the same tools fill the tab. */
export function useReaderFullscreen() {
  const [full, setFull] = useState<'native' | 'window'>();
  const owned = useRef(false);
  useEffect(() => {
    const sync = () => {
      if (!owned.current) return;
      owned.current = document.fullscreenElement === document.documentElement;
      setFull(owned.current ? 'native' : undefined);
    };
    document.addEventListener('fullscreenchange', sync);
    return () => {
      document.removeEventListener('fullscreenchange', sync);
      if (owned.current && document.fullscreenElement === document.documentElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);
  function toggleFull() {
    if (full === 'native') void document.exitFullscreen().catch(() => {});
    else if (full === 'window') setFull(undefined);
    else if (document.fullscreenEnabled && !document.fullscreenElement && document.documentElement.requestFullscreen) {
      owned.current = true;
      void document.documentElement.requestFullscreen().catch(() => { owned.current = false; setFull('window'); });
    } else setFull('window');
  }
  return { full, toggleFull };
}

export function readerOverlayOpen() {
  return Array.from(document.querySelectorAll('dialog[open], [role=listbox], [role=dialog][aria-modal=true], .action-popover, [aria-expanded=true]'))
    .some(el => el.getClientRects().length && !el.closest('[inert], [aria-hidden=true]') && getComputedStyle(el).visibility !== 'hidden');
}

/** Manual, reversible reading focus. No idle timer can hide an open control. */
export function useReaderFocus(keepControls = false) {
  const [clean, setClean] = useState(false);
  useEffect(() => {
    function key(event:KeyboardEvent) {
      const shortcut = event.key.toLowerCase() === 'h';
      if (!shortcut && !(clean && (event.key === 'Escape' || !keepControls && event.key === 'Tab'))) return;
      if (event.repeat || readerKeyBlocked(event)) return;
      if (clean && (event.key === 'Escape' || event.key === 'Tab')) setClean(false);
      else if (shortcut) {
        event.preventDefault();
        event.stopPropagation();
        // In some browsers the newly hidden range keeps keyboard focus for a frame.
        if (event.target instanceof HTMLElement && event.target.closest('[data-line-controls], [data-story-section]')) event.target.blur();
        setClean(old => !old);
      }
    }
    // Take H before a closed chapter picker's typeahead sees the letter.
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [clean, keepControls]);
  return { clean, setClean, toggleControls:() => setClean(old => !old) };
}

/** Idle Auto temporarily uses the unobstructed reading area without changing
 * manual Focus, toolbar preferences or the current line. */
export function useAutoIdle(automatic:boolean) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!automatic) { setIdle(false); return; }
    let timer:number;
    function hide() {
      if (readerOverlayOpen() || document.activeElement?.closest('.story-site-header, [data-story-section]')) {
        timer = window.setTimeout(hide, 3200);
      } else setIdle(true);
    }
    function wake(event?:Event) {
      if (event instanceof PointerEvent && event.type === 'pointermove' && event.pointerType !== 'mouse') return;
      // Consume the first tap before the scene or transcript can turn.
      if (event?.type === 'click' && event.target instanceof Element && event.target.closest('[data-auto-idle]') &&
        !event.target.closest('a, [data-reader-choice], [data-story-term]')) {
        event.preventDefault();
        event.stopPropagation();
      }
      setIdle(false);
      clearTimeout(timer);
      timer = window.setTimeout(hide, 3200);
    }
    wake();
    window.addEventListener('pointermove', wake);
    // Wake after keydown so mounting controls cannot interrupt reader shortcuts.
    window.addEventListener('keyup', wake, true);
    window.addEventListener('click', wake, true);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointermove', wake);
      window.removeEventListener('keyup', wake, true);
      window.removeEventListener('click', wake, true);
    };
  }, [automatic]);
  return automatic && idle;
}
