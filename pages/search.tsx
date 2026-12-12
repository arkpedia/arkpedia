import type { GetStaticProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { INFO_TEXT } from '@/components/info/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useEffect, useMemo, useRef, useState } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import SearchInput from '@/components/ui/SearchInput';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import SiteSearchRow from '@/components/search/SiteSearchRow';
import { SITE_SEARCH_KIND_LABEL, searchSite, siteSearchJump, siteSearchOffSite } from '@/lib/search/siteSearch';
import { useSiteSearch } from '@/lib/search/useSiteSearch';
import { pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import { withContentPage } from '@/lib/content/server';

/** Rows drawn at once; a query that matches more is one to narrow, not to scroll. */
const SHOWN = 100;
/** How long the URL waits behind the field, so typing writes one history entry, not ten. */
const URL_DELAY_MS = 300;
/** The empty state's examples: real searches the index answers -- an operator, a stage
 *  code, an event, a label -- not "example query" filler. Each is a link to ?s=, so a
 *  reader can share the one they meant. */
/* Each example by the game's own name in the reader's language where it has one (search
   matches official names too), so the chip reads and finds the same in every language. */
const SEARCH_EXAMPLES: { name: string; kind: 'operator' | 'event' | 'plain'; record?: string }[] = [
  { name: 'Skadi', kind: 'operator' }, { name: 'Mlynar', kind: 'operator', record: 'Młynar' }, { name: '1-7', kind: 'plain' },
  { name: 'Il Siracusano', kind: 'event' }, { name: 'Monster Siren', kind: 'plain' },
];

/** The archives offered before a query; `id` names the INFO_TEXT `search.dir.<id>` title and description. */
const SEARCH_DIRECTORY = [
  { id: 'operators', href: '/operators' },
  { id: 'stages', href: '/stages' },
  { id: 'enemies', href: '/enemies' },
  { id: 'schedule', href: '/schedule' },
  { id: 'outfits', href: '/skins' },
  { id: 'music', href: '/music' },
] as const;

/**
 * /search?s=<query>: the site search as a page (lib/search/siteSearch.ts).
 *
 * It is where the nav's box sends Enter when no one row is the answer, and the address a
 * browser searches when Arkpedia is added as a search engine (public/opensearch.xml,
 * and arkpedia.net/?s=, which next.config.js sends here). Arriving with a query that has
 * one exact answer -- an operator's name, a stage code no other stage shares -- opens
 * that page straight away, in place of this one in the history, so Back returns to
 * wherever the search started.
 *
 * The rows come from the content release in the browser, the same file the nav's box
 * reads, so this page needs no redeploy to find a new operator. That takes the empty data
 * function at the bottom: a page without one carries no release, and its box would read the
 * deployment's copy of the index instead.
 */
export default function SearchPage() {
  const router = useRouter();
  const t = useSiteText(INFO_TEXT);
  const official = useOfficialRecordNames();
  const discovery = usePageDiscovery();
  const visibleDirectory = useMemo(
    () => SEARCH_DIRECTORY.filter((item) => pageIsDisclosed(item.href, discovery)),
    [discovery],
  );
  const rawParam = router.query.s ?? router.query.q;
  const urlQuery = router.isReady && typeof rawParam === 'string' ? rawParam : '';
  const [query, setQuery] = useState('');
  const [kindFilter, setKindFilter] = useState<string>('all');
  const hold = useSwitchHold('search-results');
  /* The queries this page has put in the URL since the last search from outside. One of
     them arriving there is this page's own write catching up -- possibly after the field
     has moved on, so comparing with the latest write alone would snap the field back.
     Anything else is a new search from outside (a first visit, the nav's box, Back),
     which may jump. */
  const written = useRef<string[] | null>(null);
  const pendingJump = useRef(false);
  const writeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { entries, loading, failed } = useSiteSearch(true, true);
  const results = useMemo(() => searchSite(entries, query), [entries, query]);
  const kindCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const { entry } of results) {
      const label = SITE_SEARCH_KIND_LABEL[entry.kind];
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return Array.from(counts.entries());
  }, [results]);
  const activeFilter = kindFilter === 'all' || kindCounts.some(([label]) => label === kindFilter) ? kindFilter : 'all';
  const filteredResults = useMemo(
    () => (activeFilter === 'all' ? results : results.filter(({ entry }) => SITE_SEARCH_KIND_LABEL[entry.kind] === activeFilter)),
    [results, activeFilter],
  );

  const arrived = useRef('');
  useEffect(() => {
    if (!router.isReady) return;
    const caughtUp = written.current?.indexOf(urlQuery) ?? -1;
    // Caught up: forget that write and the ones before it; the later ones are still on
    // their way. Forgotten, the same query sent again from the nav counts as a new search.
    if (caughtUp >= 0) { written.current = written.current!.slice(caughtUp + 1); return; }
    written.current = [];
    arrived.current = urlQuery;
    setQuery(urlQuery);
    setKindFilter('all');
    pendingJump.current = urlQuery.trim() !== '';
  }, [router.isReady, urlQuery]);

  useEffect(() => {
    if (!pendingJump.current || loading) return;
    pendingJump.current = false;
    const jump = siteSearchJump(searchSite(entries, arrived.current));
    if (jump) void router.replace(jump.href);
  }, [entries, loading, router]);

  useEffect(() => () => { if (writeTimer.current) clearTimeout(writeTimer.current); }, []);

  function change(value: string) {
    setQuery(value);
    setKindFilter('all');
    if (writeTimer.current) clearTimeout(writeTimer.current);
    writeTimer.current = setTimeout(() => {
      const next = value.trim();
      (written.current ??= []).push(next);
      void router.replace({ pathname: '/search', query: next ? { s: next } : {} }, undefined, { shallow: true, scroll: false });
    }, URL_DELAY_MS);
  }

  function selectKind(next: string) {
    hold.capture();
    setKindFilter(next);
  }

  const q = query.trim();
  const shown = filteredResults.slice(0, SHOWN);
  return (
    <>
      {/* A results page is not a page of its own to a search engine. */}
      <PageMeta title={q ? t('search.titleNamed', { query: q }) : t('search.title')} description={t('search.description')} path="/search" noindex />
      <PageHeader title={t('search.heading')} sub={t('search.sub')} />
      <main className="site-search-page" onKeyDown={event => {
        if (event.defaultPrevented || event.nativeEvent.isComposing ||
            event.metaKey || event.altKey || event.ctrlKey || event.shiftKey) return;
        if (!['ArrowUp', 'ArrowDown', 'Escape'].includes(event.key)) return;
        const field = event.currentTarget.querySelector<HTMLInputElement>('input[name="s"]');
        const target = event.target;
        const rows = Array.from(event.currentTarget.querySelectorAll<HTMLAnchorElement>('.site-search-page-row'));
        const index = rows.findIndex(row => row === target);
        if (target !== field && index < 0) return;
        const next = event.key === 'ArrowDown' ? rows[index + 1]
          : index < 0 ? null : index === 0 || event.key === 'Escape' ? field : rows[index - 1];
        if (next) {
          event.preventDefault();
          next.focus();
        }
      }}>
        <SearchInput
          label={t('search.field')}
          name="s"
          placeholder={t('search.placeholder')}
          value={query}
          onChange={change}
          autoFocus={!urlQuery}
          className="site-search-page-field"
        />
        {/* With no query the page was a field and 700px of nothing: no examples, no
            way in for a reader who does not already know a record's exact name. Five
            real searches, drawn as the site's chip, each a link to ?s= so they are
            shareable and the field fills in when one is followed. */}
        {!q && (
          <div className="site-search-empty">
            <p className="hint site-search-empty-note">{t('search.examples')}</p>
            <ul className="site-search-empty-list">
              {SEARCH_EXAMPLES.map(({ name, kind, record }) => {
                const officialName = kind === 'operator' ? official.operator(record ?? name) : kind === 'event' ? official.event(name) : null;
                const example = officialName ?? name;
                return (
                  <li key={name}>
                    <Link prefetch={false} href={{ pathname: '/search', query: { s: example } }} className="site-search-example">
                      {example}
                    </Link>
                  </li>
                );
              })}
            </ul>
            {visibleDirectory.length > 0 && (
              <section className="site-search-directory" aria-label={t('search.dir.label')}>
                <h2 className="label-tag site-search-directory-heading">{t('search.dir.heading')}</h2>
                <ul className="site-search-directory-grid">
                  {visibleDirectory.map((item) => (
                    <li key={item.href}>
                      <Link prefetch={false} href={item.href} className="site-search-dir-card">
                        <span className="site-search-dir-title">{t(`search.dir.${item.id}.title`)}</span>
                        <span className="site-search-dir-desc">{t(`search.dir.${item.id}.desc`)}</span>
                        <span className="site-search-dir-arrow" aria-hidden="true">→</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
        {q && (
          <div className="site-search-results-head">
            <p className="site-search-page-count" aria-live="polite">
              {failed ? t('search.unavailable')
                : loading ? t('search.loading')
                : results.length === 0 ? t('search.none', { query: q })
                : activeFilter !== 'all'
                  ? t('search.filtered', { shown: filteredResults.length, kind: activeFilter.toLowerCase(), count: results.length, query: q })
                : results.length > SHOWN ? t('search.capped', { shown: SHOWN, count: results.length, query: q })
                : t('search.count', { count: results.length, query: q })}
            </p>
            {kindCounts.length > 1 && (
              <div className="site-search-filters" role="group" aria-label={t('search.filterLabel')}>
                <button
                  type="button"
                  className="filter-chip"
                  aria-pressed={activeFilter === 'all'}
                  onClick={() => selectKind('all')}
                >
                  {t('search.filterAll')} <span className="site-search-filter-count">{results.length}</span>
                </button>
                {kindCounts.map(([label, count]) => (
                  <button
                    key={label}
                    type="button"
                    className="filter-chip"
                    aria-pressed={activeFilter === label}
                    onClick={() => selectKind(label)}
                  >
                    {label} <span className="site-search-filter-count">{count}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <div ref={hold.ref} style={hold.style}>
          {shown.length > 0 && (
            <ul className="panel site-search-page-list">
              {shown.map(({ entry }) => (
                <li key={`${entry.kind}:${entry.href}`}>
                  {/* YouTube and Twitch open in a new tab, as the community page's links do. */}
                  {siteSearchOffSite(entry)
                    ? <a href={entry.href} target="_blank" rel="noopener noreferrer" className="site-search-page-row"><SiteSearchRow entry={entry} /></a>
                    : <Link prefetch={false} href={entry.href} className="site-search-page-row"><SiteSearchRow entry={entry} /></Link>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </main>
    </>
  );
}

/* No props of its own: withContentPage is here for the release it attaches, which points
   the index fetch at the release's copy (useSiteSearch). bundledWhenUnpublished: the
   releases before this have no /search page, and the builder reads nothing from data/. */
type Props = Record<string, never>;

export const getStaticProps: GetStaticProps<Props> = withContentPage<Props>('/search', async () => ({ props: {} }), {
  bundledWhenUnpublished: true,
});
