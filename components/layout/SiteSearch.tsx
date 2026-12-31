import { useRouter } from 'next/router';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { leavesPage } from '@/lib/hooks/useQueryState';
import SearchInput from '@/components/ui/SearchInput';
import SiteSearchRow from '@/components/search/SiteSearchRow';
import { searchSite, siteSearchHref, siteSearchJump, siteSearchOffSite, type SiteSearchEntry } from '@/lib/search/siteSearch';
import { useSiteSearch } from '@/lib/search/useSiteSearch';
import { useSiteLabel, useSiteText } from '@/lib/i18n/useSiteText';
import SearchShortcuts, { searchDialogKey } from '@/components/search/SearchShortcuts';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { resolveNavigation } from '@/lib/nav/navigationSettings';
import { navGroupKey, navItemKey } from '@/lib/nav/strings';
import { ICONS } from './NavIcons';
import { CHROME_TEXT } from './strings';

function ArknightsShortcuts({ hint }: { hint: string }) {
  const discovery = usePageDiscovery();
  const label = useSiteLabel('nav');
  const { groups } = resolveNavigation(discovery.navigation);
  const items = groups.flatMap(group => group.items);
  const links = ['/operators', '/skins', '/schedule', '/pull-planner'].flatMap(href => {
    if (!pageIsDisclosed(href, discovery)) return [];
    // Schedule is the whole menu. Its first destination is labelled Events.
    const schedule = href === '/schedule' && groups.find(group => group.id === 'schedule');
    if (schedule) return [{ href, label: label(navGroupKey(schedule.id), schedule.label), icon: ICONS.timeline }];
    const item = items.find(link => link.href === href);
    return item ? [{ href, label: label(navItemKey(href), item.label), icon: ICONS[item.icon] }] : [];
  });
  return <SearchShortcuts links={links} hint={hint} />;
}

/** How many rows the pop-up lists; the rest are on /search. */
const SUGGESTIONS = 10;

/* The list's last row when there are more matches than it shows: a row and not a link
   under the list, so the arrow keys reach it like the others. */
type MoreRow = { kind: 'more'; count: number };
type Row = SiteSearchEntry | MoreRow;
const isMore = (row: Row): row is MoreRow => row.kind === 'more';

export const SearchGlyph = () => (
  <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" width="16" height="16" aria-hidden="true">
    <circle cx="8.5" cy="8.5" r="5.5" />
    <path d="M12.6 12.6 L17 17" strokeLinecap="round" />
  </svg>
);

/** A key press that is typing somewhere, where "/" belongs to the field. */
function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
}

export interface SiteSearchControl {
  open: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  /** Opens the pop-up from a tap or click; returns focus to `from` when it closes. */
  openFrom: (from: HTMLElement | null) => void;
  close: () => void;
}

/**
 * The one site search pop-up's state, held by the nav (components/layout/Sitenav.tsx) so the
 * bar's trigger, the phone bar's trigger and the keyboard all open the same dialog.
 *
 * Ctrl+K or Cmd+K opens it from anywhere; "/" opens it unless the reader is typing in a field.
 * openFrom renders the field inside the tap itself (flushSync) and focuses it there: iOS
 * raises the keyboard only for a focus made during the gesture, and an autoFocus on the next
 * render is too late for it.
 */
export function useSiteSearchControl(): SiteSearchControl {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const returnTo = useRef<HTMLElement | null>(null);

  const openFrom = useCallback((from: HTMLElement | null) => {
    returnTo.current = from;
    flushSync(() => setOpen(true));
    inputRef.current?.focus();
    if (inputRef.current?.value) inputRef.current.select();
  }, []);
  const close = useCallback(() => {
    setOpen(false);
    returnTo.current?.focus({ preventScroll: true });
    returnTo.current = null;
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      const shortcut = event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey;
      const slash = event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey && !typing(event.target);
      if (!shortcut && !slash) return;
      // Immersive Story views hide the bar and its dialog together. Don't
      // queue an invisible search that would appear when focus mode ends.
      const header = document.querySelector('.story-site-header');
      if (header && (!header.getClientRects().length || document.querySelector('dialog[open], .mobile-nav-drawer.open'))) return;
      event.preventDefault();
      if (open) inputRef.current?.focus();
      else openFrom(document.activeElement as HTMLElement | null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, openFrom]);

  useEffect(() => {
    const onRoute = (url: string, options?: { shallow?: boolean }) => {
      // A debounced filter edit on the page behind the dialog can still reach the URL.
      if (options?.shallow && !leavesPage(router.asPath, url)) return;
      setOpen(false);
      returnTo.current = null;
    };
    router.events.on('routeChangeStart', onRoute);
    return () => router.events.off('routeChangeStart', onRoute);
  }, [router.events, router.asPath]);

  return { open, inputRef, openFrom, close };
}

/**
 * The search button in a nav bar: the magnifier with the "/" key beside it where the desktop bar
 * has the room, and a 44px tile on the phone bar (nav.css). Its tooltip names the shortcut.
 */
export function SiteSearchTrigger({ variant, control }: { variant: 'bar' | 'mobile'; control: SiteSearchControl }) {
  // Ctrl on the server and everywhere but a Mac, so the first paint never disagrees with it.
  const [mod, setMod] = useState('Ctrl');
  const t = useSiteText(CHROME_TEXT);
  useEffect(() => {
    if (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)) setMod('⌘');
  }, []);
  return (
    <button
      type="button"
      // btn-bare: a field-like control, not a button, so it takes none of the button voice.
      className={`btn-bare site-search-trigger site-search-trigger-${variant}`}
      aria-label={t('search.title')}
      title={t('search.shortcut', { key: mod === '⌘' ? '⌘' : 'Ctrl' })}
      aria-haspopup="dialog"
      aria-expanded={control.open}
      aria-keyshortcuts="/ Control+K Meta+K"
      onClick={(event) => {
        event.stopPropagation();
        control.openFrom(event.currentTarget);
      }}
    >
      <SearchGlyph />
      {variant === 'bar' && <kbd aria-hidden="true">/</kbd>}
    </button>
  );
}

/**
 * The site search as a pop-up over the page: the field, the best matches under it, and a key
 * legend, in the site's own panel (search.css). Every
 * operator, event, episode, stage, enemy, album, song and nav page, and the community's YouTube
 * channels and videos and who is live on Twitch (lib/search/siteSearch.ts).
 *
 * Enter on a highlighted row opens it; Enter otherwise opens the one exact match, or /search
 * with the whole list. Escape, a click outside the frame, or a route change closes it. It is
 * fixed over the page and never in flow, so opening it moves nothing under it.
 */
export default function SiteSearchDialog({ control }: { control: SiteSearchControl }) {
  const router = useRouter();
  const t = useSiteText(CHROME_TEXT);
  const [query, setQuery] = useState('');
  /* The index is fetched the first time the pop-up opens, then kept: a reader who never
     searches never downloads it. */
  const [wanted, setWanted] = useState(false);
  useEffect(() => { if (control.open) setWanted(true); }, [control.open]);
  const { entries, loading, failed } = useSiteSearch(wanted, control.open);
  const results = useMemo(() => searchSite(entries, query), [entries, query]);
  const q = query.trim();
  const suggestions = useMemo(() => {
    // A fresh list resets the highlighted row. Keep it while the nav re-renders.
    const rows: Row[] = results.slice(0, SUGGESTIONS).map((r) => r.entry);
    if (results.length > SUGGESTIONS) rows.push({ kind: 'more', count: results.length });
    return rows;
  }, [results]);

  function go(href: string) {
    setQuery('');
    control.close();
    void router.push(href);
  }
  /* A YouTube or Twitch row opens in a new tab, as the community page's links do, and the
     pop-up closes behind it; the pick is a click or a key press, so no blocker stops it. */
  function pick(entry: SiteSearchEntry) {
    if (!siteSearchOffSite(entry)) return go(entry.href);
    setQuery('');
    control.close();
    window.open(entry.href, '_blank', 'noopener,noreferrer');
  }

  if (!control.open) return null;
  return (
    <div className="site-search-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) control.close(); }}>
      <div className="site-search-dialog" role="dialog" aria-modal="true" aria-label={t('search.title')}
        onKeyDownCapture={event => searchDialogKey(event, control.close)}>
        {/* The field, and on a phone Cancel beside it: there the pop-up is the whole screen, with
            no Esc key and nothing outside it to tap, so this is its way out. Words, not a second
            ×: the field's own × beside it clears the text. */}
        <div className="site-search-dialog-row">
          <SearchInput<Row>
            label={t('search.title')}
            name="site-search"
            className="site-search-dialog-field"
            placeholder={t('search.placeholder')}
            value={query}
            onChange={setQuery}
            inputRef={control.inputRef}
            suggestions={suggestions}
            getKey={(row) => (isMore(row) ? 'more' : `${row.kind}:${row.href}`)}
            renderSuggestion={(row) => (isMore(row)
              ? <span className="site-search-more">{t('search.all', { count: row.count, query: q })}</span>
              : <SiteSearchRow entry={row} />)}
            onPick={(row) => (isMore(row) ? go(siteSearchHref(q)) : pick(row))}
            suggestLabel={t('search.results')}
            emptyText={failed ? t('search.unavailable') : loading ? t('search.loading') : t('search.empty')}
            onKeyDown={(event) => {
              if (event.defaultPrevented) return;
              if (event.key === 'Enter' && q) {
                event.preventDefault();
                go(siteSearchJump(results)?.href ?? siteSearchHref(q));
              }
            }}
          />
          <button type="button" className="btn-bare site-search-dialog-close" aria-label={t('search.close')} onClick={() => control.close()}>{t('search.cancel')}</button>
        </div>
        {!q && <ArknightsShortcuts hint={t('search.hint')} />}
        <div className="site-search-dialog-keys" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> {t('search.keyMove')}</span>
          <span><kbd>Enter</kbd> {t('search.keyOpen')}</span>
          <span><kbd>Esc</kbd> {t('search.keyClose')}</span>
        </div>
      </div>
    </div>
  );
}
