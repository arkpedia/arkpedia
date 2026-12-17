import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useRouter } from 'next/router';
import { ContentImg } from '@/components/content/ContentImage';
import type { SiteSearchControl } from '@/components/layout/SiteSearch';
import SearchInput from '@/components/ui/SearchInput';
import { foldForSearch, searchRelevance } from '@/lib/search/searchNormalize';
import { SITE_EDITION } from '@/lib/edition/editions';
import type { Destination } from '../lib/search';
import { siteHref } from '../lib/siteHref';

// The Endfield site stages its index as a file; the main app reads that one (pages/api/endfield/search.ts).
const INDEX = SITE_EDITION === 'endfield' ? '/endfield-search.json' : '/api/endfield/search';

let catalogue: Destination[] | null = null;

// The standard search dialog requests the main app's page catalogue and live feeds.
// Only the standalone index and its search field are available on this origin.
export function useSiteSearchControl(): SiteSearchControl {
  const { events } = useRouter();
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const previous = useRef<HTMLElement | null>(null);
  function openFrom(trigger: HTMLElement | null) {
    previous.current = trigger;
    flushSync(() => setOpen(true));
    inputRef.current?.focus();
  }
  function close() {
    setOpen(false);
    previous.current?.focus({ preventScroll: true });
    previous.current = null;
  }
  useEffect(() => {
    function reset() { setOpen(false); previous.current = null; }
    function shortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.isComposing || event.altKey || document.querySelector('dialog[open]')) return;
      const target = event.target instanceof HTMLElement ? event.target : null;
      if (event.key === '/') {
        if (event.ctrlKey || event.metaKey || target?.matches('input, select, textarea, [contenteditable]')) return;
      } else if (event.key.toLowerCase() !== 'k' || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      if (inputRef.current) inputRef.current.focus();
      else openFrom(target);
    }
    document.addEventListener('keydown', shortcut);
    events.on('routeChangeStart', reset);
    return () => {
      document.removeEventListener('keydown', shortcut);
      events.off('routeChangeStart', reset);
    };
  }, [events]);
  return { open, inputRef, openFrom, close };
}

export function SiteSearchTrigger({ control, variant }: { control: SiteSearchControl; variant: 'mobile' | 'bar' }) {
  return <button type="button" aria-label="Search Endfield" aria-haspopup="dialog" title="Search Endfield (/)" aria-keyshortcuts="/ Control+K Meta+K"
    className={`btn-bare site-search-trigger site-search-trigger-${variant}`} aria-expanded={control.open}
    onClick={event => control.openFrom(event.currentTarget)}>
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" width="16" height="16" aria-hidden="true">
      <circle cx="8.5" cy="8.5" r="5.5" /><path d="M12.6 12.6 L17 17" strokeLinecap="round" />
    </svg>
    {variant === 'bar' && <kbd aria-hidden="true">/</kbd>}
  </button>;
}

export default function Search({ control }: { control: SiteSearchControl }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [records, setRecords] = useState(catalogue);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (catalogue) return;
    const abort = new AbortController();
    fetch(INDEX, { signal: abort.signal }).then(async response => {
      if (!response.ok) throw new Error('Search unavailable');
      const index = await response.json() as Destination[];
      if (!abort.signal.aborted) setRecords(catalogue = index);
    }).catch(() => { if (!abort.signal.aborted) setFailed(true); });
    return () => abort.abort();
  }, []);
  const matches = useMemo(() => {
    const term = foldForSearch(query);
    if (!term || !records) return [];
    return records.filter(record => foldForSearch(record.name).includes(term))
      .sort((a, b) => searchRelevance(a.name, query) - searchRelevance(b.name, query));
  }, [query, records]);

  function pick(item: Destination) {
    control.close();
    void router.push(siteHref(item.href));
  }
  return <div className="site-search-overlay" onMouseDown={event => { if (event.target === event.currentTarget) control.close(); }}>
    <div className="site-search-dialog" role="dialog" aria-modal="true" aria-label="Search Endfield"
      onKeyDown={event => {
        if (event.key === 'Tab') event.preventDefault();
        if (event.key === 'Escape') { event.preventDefault(); control.close(); }
      }}>
      <div className="site-search-dialog-row">
        <SearchInput className="site-search-dialog-field" label="Search Endfield" placeholder="Search Endfield"
          inputRef={control.inputRef} value={query} onChange={setQuery} suggestions={matches}
          getKey={record => record.href + record.type} onPick={pick}
          onKeyDown={event => {
            if (event.key === 'Enter' && !event.defaultPrevented && matches[0]) { event.preventDefault(); pick(matches[0]); }
          }}
          suggestLabel="Matching records" emptyText={failed ? 'Search unavailable. Reopen to try again.' : records ? 'No matching records' : 'Loading…'}
          renderSuggestion={({ name, image, type, owner }) => <>
            <ContentImg className="site-search-art" alreadyPinned src={image} alt="" width={32} height={32} />
            <span className="site-search-text">
              <span className="site-search-title">{name}</span>
              {owner && <span className="site-search-sub">{owner}</span>}
            </span>
            <span className="site-search-kind">{type.replace('story art', 'story\u00a0art')}</span>
          </>} />
        <button className="btn-bare site-search-dialog-close" type="button" onClick={control.close}>Cancel</button>
      </div>
      {!query && <p className="site-search-dialog-hint">Search operators, skills, voice actors, weapons, albums and the archive.</p>}
      <div className="site-search-dialog-keys" aria-hidden="true">
        <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span><span><kbd>Enter</kbd> Open</span><span><kbd>Esc</kbd> Close</span>
      </div>
    </div>
  </div>;
}
