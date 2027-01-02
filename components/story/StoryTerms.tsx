import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { normalizeForSearch } from '@/lib/search/searchNormalize';
import {
  STORY_TERM_MODE, STORY_TERMS_KEY, knownTerms, termMode, termModes, topics, type TermMode, type Topic,
} from '@/lib/story/storyTerms';
import { readerOverlayOpen } from './StoryReaderTools';
import { STORY_TEXT } from './strings';
import styles from './StoryTerms.module.css';

type Seen = Map<string,{ first?:number; fresh?:boolean }>;

// The reader remounts at a section boundary. First occurrences stay here
// for that section only. A reload retains the set of topic IDs, never rows.
function useTerms() {
  const [seen, setSeen] = useState<Seen>();
  const [mode, setMode] = useState<TermMode>('first');
  useEffect(() => {
    let ids:string[] = [];
    try {
      ids = knownTerms(localStorage.getItem(STORY_TERMS_KEY));
      setMode(termMode(localStorage.getItem(STORY_TERM_MODE)));
    } catch { /* Local storage is optional. */ }
    setSeen(new Map(ids.map(id => [id, {}])));
  }, []);
  const encounter = useCallback((id:string, row:number) => {
    setSeen(old => !old || old.get(id)?.first !== undefined ? old :
      new Map(old).set(id, { first:row, fresh:!old.has(id) }));
  }, []);
  useEffect(() => {
    if (!seen || ![...seen.values()].some(value => value.fresh)) return;
    try {
      const prior = knownTerms(localStorage.getItem(STORY_TERMS_KEY));
      const ids = [...new Set([...prior, ...seen.keys()])];
      if (ids.length > prior.length) localStorage.setItem(STORY_TERMS_KEY, JSON.stringify(ids));
    } catch { /* Retain the session index. */ }
  }, [seen]);
  function change(value:string) {
    const next = termMode(value);
    setMode(next);
    try {
      if (next === 'first') localStorage.removeItem(STORY_TERM_MODE);
      else localStorage.setItem(STORY_TERM_MODE, next);
    } catch { /* Keep this section usable. */ }
  }
  return { seen, mode, change, encounter };
}

const Context = createContext<(ReturnType<typeof useTerms> & { active:boolean; pause:()=>void }) | undefined>(undefined);

export function StoryTerms({ active, pause, children }:{ active:boolean; pause:()=>void; children:ReactNode }) {
  const terms = useTerms();
  return <Context.Provider value={{ ...terms, active, pause }}>{children}</Context.Provider>;
}

export function useTermReset() {
  const book = useContext(Context);
  return () => book?.change('first');
}

export function TermSettings({ className }:{ className:string }) {
  const t = useSiteText(STORY_TEXT);
  const book = useContext(Context);
  const [query, setQuery] = useState('');
  if (!book) return null;
  const list = [...topics.values()].filter(topic => book.seen?.has(topic.id))
    .sort((a, b) => a.aliases.en[0].localeCompare(b.aliases.en[0], 'en'));
  // Only search names of already encountered topics. A definition may
  // refer to a different place or group the reader has yet to meet.
  const search = normalizeForSearch(query.trim());
  const results = !search ? list : list.filter(topic =>
    Object.values(topic.aliases).some(names => names.some(name => normalizeForSearch(name).includes(search))));
  return <>
    <div className={className}>
      <span>{t('reader.terms')}</span>
      <StyledSelect label={t('reader.terms')} value={book.mode} align="end"
        options={termModes.map(value => ({ value, label:t(`reader.term.${value}`) }))} onChange={book.change} />
    </div>
    <details>
      <summary>{t('reader.termIndex')}</summary>
      <p>{t('reader.termHint')}</p>
      {list.length > 8 && <SearchInput className={styles.filter} value={query} onChange={setQuery}
        label={t('reader.termSearch')} placeholder={t('reader.termSearchHint')} />}
      {search && <p role="status">{results.length ? t('reader.termMatches', { count:results.length }) : t('reader.termNoMatches')}</p>}
      {!list.length ? <p>{t('reader.termEmpty')}</p> : <ul className={styles.index} lang="en">
        {results.map(topic => <li key={topic.id}><b>{topic.aliases.en[0]}</b> {topic.description}</li>)}
      </ul>}
    </details>
  </>;
}

// The active line counts only after the term appears in the viewport.
// Browsing the rest of Script counts only a deliberate definition lookup.
function useEncounter(topic:Topic, row:number, repeat:boolean, delay:number, preview:boolean) {
  const book = useContext(Context);
  const ref = useRef<HTMLSpanElement>(null);
  const saved = book?.seen?.get(topic.id);
  const enabled = book?.active && !!book.seen && book.mode !== 'off' &&
    (book.mode === 'every' || !repeat && (saved?.first === undefined || saved.first === row) &&
      (book.mode === 'first' || !saved || saved.fresh));
  const encounter = book?.encounter;
  const [painted, setPainted] = useState(false);
  useEffect(() => {
    const node = ref.current;
    if (!enabled || preview || !node || !encounter || painted || typeof IntersectionObserver !== 'function') return;
    let timer:ReturnType<typeof setTimeout>;
    let stopped = false;
    const reveal = () => {
      if (stopped || document.hidden || !node.isConnected) return;
      if (readerOverlayOpen()) { timer = setTimeout(reveal, 350); return; }
      encounter(topic.id, row);
      setPainted(true);
    };
    const observe = () => {
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(reveal, 180 + delay * 1000);
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (stopped) return;
      clearTimeout(timer);
      if (entry.isIntersecting && entry.intersectionRatio > 0) {
        document.addEventListener('visibilitychange', observe);
        observe();
      } else document.removeEventListener('visibilitychange', observe);
    });
    observer.observe(node);
    return () => {
      stopped = true;
      clearTimeout(timer);
      observer.disconnect();
      document.removeEventListener('visibilitychange', observe);
    };
  }, [topic, enabled, encounter, row, painted, delay, preview]);
  function open() {
    if (preview) encounter?.(topic.id, row);
    book?.pause();
  }
  return { ref, visible:enabled && (painted || preview), pause:book?.pause, open };
}

export function StoryTerm({ topic, row, repeat, delay, children, preview = false }:{
  topic:Topic; row:number; repeat:boolean; delay:number; children:ReactNode; preview?:boolean;
}) {
  const { ref, visible, pause, open } = useEncounter(topic, row, repeat, delay, preview);
  const id = useId();
  const [tip, setTip] = useState<DOMRect>();
  const pinned = useRef(false);
  function close() { pinned.current = false; setTip(undefined); }
  function show() {
    const bounds = ref.current?.getBoundingClientRect();
    const dialogue = ref.current?.closest('[data-reader-dialogue]')?.getBoundingClientRect();
    // Leave a short line's speaker and copy readable under the definition.
    setTip(dialogue && dialogue.top > innerHeight / 2 ? dialogue : bounds);
  }
  useEffect(() => {
    if (!tip) return;
    if (!visible) { close(); return; }
    function escape(event:KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); close(); }
    }
    function outside(event:PointerEvent) {
      if (!ref.current?.contains(event.target as Node)) close();
    }
    window.addEventListener('keydown', escape);
    window.addEventListener('pointerdown', outside);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      window.removeEventListener('keydown', escape);
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [tip, ref, visible]);
  if (!visible) return <span ref={ref}>{children}</span>;
  return <span ref={ref} className={styles.term} role="button" tabIndex={0}
    aria-describedby={tip ? id : undefined} data-story-term={topic.id}
    onPointerEnter={event => { if (event.pointerType === 'mouse' && !event.buttons) show(); }}
    onPointerLeave={() => { if (!pinned.current) close(); }}
    onFocus={event => { if (event.currentTarget.matches(':focus-visible')) { pause?.(); show(); } }}
    onBlur={close}
    onKeyDown={event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      if (!event.repeat) event.currentTarget.click();
    }}
    onClick={event => {
      // A Script term may sit inside the label for the line jump button.
      event.preventDefault();
      event.stopPropagation();
      if (window.getSelection()?.toString()) return;
      if (pinned.current) close();
      else { pinned.current = true; open(); show(); }
    }}>
    {children}
    {tip && createPortal(<span className={styles.tip} role="tooltip" id={id} lang="en" data-story-definition=""
      style={{ left:Math.min(Math.max(tip.left, 12), Math.max(12, innerWidth - 324)),
        ...(tip.top >= innerHeight / 2 ? { bottom:innerHeight - tip.top + 8 } : { top:tip.bottom + 8 }) }}>
      <b>{topic.aliases.en[0]}</b> {topic.description}
    </span>, document.body)}
  </span>;
}
