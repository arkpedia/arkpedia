import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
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
  scene: 'M2 5h20v14H2zM2 16l5-5 5 5 4-4 6 6M15 9h.4',
  script: 'M4 5h16M4 10h10M4 15h16M4 20h8',
  full: 'M3 9V3h6M15 3h6v6M3 15v6h6M15 21h6v-6',
  shrink: 'M3 9h6V3M15 3v6h6M3 15h6v6M15 21v-6h6',
  zoom: 'M16 16l5 5M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M7 10h6m-3-3v6',
  reset: 'M16 16l5 5M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M7 10h6',
  external: 'M11 5H4v15h15v-7M10 14 21 3m-7 0h7v7',
  focus: 'M2 7V3h4m12 0h4v4m0 10v4h-4M6 21H2v-4M5 7c3-1 5-.4 7 1 2-1.4 4-2 7-1v9c-3-1-5-.4-7 1-2-1.4-4-2-7-1zM12 8v9',
  restore: 'M3 4h18v16H3zM3 9h18M6 6.5h.3M9 6.5h.3M8 13h8M8 16h5',
  hide: 'M3 9h18M3 15h18M9 3l3 3 3-3M9 21l3-3 3 3',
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

export function Tool({ icon, label, shortcut, pressed, children, disabled, onClick }: {
  icon?:Glyph; label:string; shortcut?:string; pressed?:boolean; children?:ReactNode; disabled?:boolean; onClick:()=>void;
}) {
  return <button type="button" className={'btn-bare ' + styles.action} aria-label={label} aria-keyshortcuts={shortcut}
    title={shortcut ? label + ' (' + shortcut + ')' : label}
    aria-pressed={pressed} disabled={disabled} onClick={onClick}>
    {icon && <ReaderGlyph icon={icon} />}{children}
  </button>;
}

export function ReaderModes<T extends Glyph>({ options, value, onChange, label }: {
  options: {value:T; label:string}[]; value:T; onChange:(value:T)=>void; label:string;
}) {
  return <div className={styles.modes} role="group" aria-label={label}>
    {options.map(row => <Tool key={row.value} label={row.label} icon={row.value} pressed={value === row.value}
      onClick={() => { if (row.value !== value) onChange(row.value); }}><span>{row.label}</span></Tool>)}
  </div>;
}

/** WebKit leaves focus on the page after a click. Keep Escape and arrow
 * keys with the open section or page picker until the list closes. */
export function focusReaderPicker(event: MouseEvent) {
  if (event.target instanceof Element) event.target.closest<HTMLElement>('[role=combobox]')?.focus({ preventScroll: true });
}

/** A closed, mounted site menu must not disable reader shortcuts. */
export function readerKeyBlocked(event: KeyboardEvent) {
  const target = event.target instanceof Element ? event.target : null;
  const chapter = target?.matches('[data-story-section] [role=combobox][aria-expanded=false]');
  const railFocus = event.key.toLowerCase() === 'h' && target?.matches('[data-line-controls] input[type=range]');
  if (event.defaultPrevented || event.isComposing || event.metaKey || event.ctrlKey || event.altKey ||
    !chapter && !railFocus && target?.closest('.story-site-header, input, textarea, select, [contenteditable], [role=combobox], [role=searchbox], [role=slider], [role=dialog], [role=listbox], .action-popover')) return true;
  return readerOverlayOpen();
}

export function readerOverlayOpen() {
  return Array.from(document.querySelectorAll('dialog[open], [role=listbox], [role=dialog][aria-modal=true], .action-popover, [aria-expanded=true]'))
    .some(el => el.getClientRects().length && !el.closest('[inert], [aria-hidden=true]') && getComputedStyle(el).visibility !== 'hidden');
}

/** Manual, reversible reading focus. No idle timer can hide an open control. */
export function useReaderFocus() {
  const [clean, setClean] = useState(false);
  useEffect(() => {
    function key(event:KeyboardEvent) {
      const shortcut = event.key.toLowerCase() === 'h';
      if (!shortcut && !(clean && (event.key === 'Escape' || event.key === 'Tab'))) return;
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
  }, [clean]);
  return { clean, setClean, toggleControls:() => setClean(old => !old) };
}
