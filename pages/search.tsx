import type { GetStaticProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { INFO_TEXT } from '@/components/info/strings';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import PageHeader from '@/components/ui/PageHeader';
import SearchInput from '@/components/ui/SearchInput';
import SiteSearchRow from '@/components/search/SiteSearchRow';
import { searchSite, siteSearchJump, siteSearchOffSite } from '@/lib/search/siteSearch';
import { useSiteSearch } from '@/lib/search/useSiteSearch';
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
  const { checkingLanguage } = useContext(SiteTextContext);
  const urlQuery = router.isReady && typeof router.query.s === 'string' ? router.query.s : '';
  const [query, setQuery] = useState('');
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
    pendingJump.current = urlQuery.trim() !== '';
  }, [router.isReady, urlQuery]);

  useEffect(() => {
    // The search index can arrive before a restored tab's language pack.
    // Keep showing results but wait for native names before the one auto-jump.
    if (!pendingJump.current || loading || checkingLanguage) return;
    pendingJump.current = false;
    const jump = siteSearchJump(searchSite(entries, arrived.current));
    if (jump) void router.replace(jump.href);
  }, [entries, loading, checkingLanguage, router]);

  useEffect(() => () => { if (writeTimer.current) clearTimeout(writeTimer.current); }, []);

  function change(value: string) {
    pendingJump.current = false;
    setQuery(value);
    if (writeTimer.current) clearTimeout(writeTimer.current);
    writeTimer.current = setTimeout(() => {
      const next = value.trim();
      (written.current ??= []).push(next);
      void router.replace({ pathname: '/search', query: next ? { s: next } : {} }, undefined, { shallow: true, scroll: false });
    }, URL_DELAY_MS);
  }

  const q = query.trim();
  return (
    <>
      {/* A results page is not a page of its own to a search engine. */}
      <PageMeta title={q ? t('search.titleNamed', { query: q }) : t('search.title')} description={t('search.description')} path="/search" noindex />
      <PageHeader eyebrow={t('search.eyebrow')} title={t('search.heading')} sub={t('search.sub')} />
      <main className="site-search-page">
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
          </div>
        )}
        {q && (
          <p className="site-search-page-count" aria-live="polite">
            {failed ? t('search.unavailable')
              : loading ? t('search.loading')
              : results.length === 0 ? t('search.none', { query: q })
              : results.length > SHOWN ? t('search.capped', { shown: SHOWN, count: results.length, query: q })
              : t('search.count', { count: results.length, query: q })}
          </p>
        )}
        {results.length > 0 && (
          <ul className="site-search-page-list">
            {results.slice(0, SHOWN).map(({ entry }) => (
              <li key={`${entry.kind}:${entry.href}`}>
                {/* YouTube and Twitch open in a new tab, as the community page's links do. */}
                {siteSearchOffSite(entry)
                  ? <a href={entry.href} target="_blank" rel="noopener noreferrer" className="site-search-page-row"><SiteSearchRow entry={entry} /></a>
                  : <Link prefetch={false} href={entry.href} className="site-search-page-row"><SiteSearchRow entry={entry} /></Link>}
              </li>
            ))}
          </ul>
        )}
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
