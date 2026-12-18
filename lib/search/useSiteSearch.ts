import { stageToolHref } from '@/lib/stages/stageLinks';
import { useEffect, useMemo, useState } from 'react';
import { useContentUrl } from '@/lib/content/context';
import { managedPageForHref, managedPages, pageIsDisclosed } from '@/lib/page-visibility/settings';
import { usePageDiscovery } from '@/lib/page-visibility/usePageVisibility';
import { useOfficialEnemyStageNames, useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { loadSiteSearch, loadSiteSearchFeeds, SITE_SEARCH_PATH, withOfficialNames, type SiteSearchEntry } from './siteSearch';

/* One fetch per release URL for the whole visit: the nav's box and /search share it, and
   reopening the box does not fetch again. A failed load is forgotten, so the next open
   tries again rather than remembering an offline moment for the rest of the visit. */
const loads = new Map<string, Promise<SiteSearchEntry[]>>();

function load(url: string): Promise<SiteSearchEntry[]> {
  let pending = loads.get(url);
  if (!pending) {
    pending = loadSiteSearch(url);
    pending.catch(() => loads.delete(url));
    loads.set(url, pending);
  }
  return pending;
}

/**
 * The site search's rows (lib/search/siteSearch.ts), fetched from the page's content
 * release when enabled and open -- the nav passes whether its box has been opened, so a
 * page that never searches never downloads the index. Reopening retries a failed load;
 * a successful load is shared for the rest of the visit.
 *
 * The YouTube and Twitch rows (/api/search-feeds) are fetched again each time `open` turns
 * true, since who is live changes while a visit lasts; the route's own cache headers keep
 * a reopen from reaching the feeds. Until they arrive, and if they fail, the index alone is
 * the search: they sort under its rows, so their arrival adds to the end of the list and
 * moves nothing above it, and a failed feed is not an offline search.
 *
 * A reader of Japanese, Korean or Simplified Chinese gets the game's own names on the rows that
 * have one (withOfficialNames): operators and events from the names every page already has,
 * enemies and stages from their own file, fetched when the search opens. Worked out here, on the
 * shared index, so a change of language changes the names without fetching the index again.
 */
export function useSiteSearch(enabled: boolean, open: boolean): { entries: SiteSearchEntry[]; loading: boolean; failed: boolean } {
  const contentUrl = useContentUrl();
  const url = contentUrl(SITE_SEARCH_PATH);
  const [state, setState] = useState<{ url: string; entries: SiteSearchEntry[]; failed: boolean } | null>(null);

  // A failure changes state, but only opening again should retry it.
  useEffect(() => {
    if (!enabled || !open) return;
    let live = true;
    setState(previous => previous?.url === url && !previous.failed ? previous : null);
    load(url)
      .then((entries) => { if (live) setState({ url, entries, failed: false }); })
      .catch((error) => {
        console.error(error);
        if (live) setState({ url, entries: [], failed: true });
      });
    return () => { live = false; };
  }, [enabled, open, url]);

  const [feeds, setFeeds] = useState<SiteSearchEntry[]>([]);
  useEffect(() => {
    if (!enabled || !open) return;
    const abort = new AbortController();
    loadSiteSearchFeeds(abort.signal)
      .then(setFeeds)
      // The last feeds stay: a failed refresh is no reason to forget who was live.
      .catch((error) => { if (!abort.signal.aborted) console.warn(error); });
    return () => abort.abort();
  }, [enabled, open]);

  const current = state?.url === url ? state : null;
  const names = useOfficialRecordNames();
  const records = useOfficialEnemyStageNames(enabled && open);
  const indexed = useMemo(() => {
    if (!current || current.failed) return [];
    if (names.lang !== records.lang) return current.entries;
    return withOfficialNames(current.entries, { lang: names.lang, operator: names.operator, event: names.event, enemy: records.enemy, stage: records.stage });
  }, [current, names, records]);
  const discovery = usePageDiscovery(enabled && open);
  const entries = useMemo(() => {
    if (!current || current.failed) return [];
    const active: SiteSearchEntry[] = discovery.listed.filter(id => !managedPages[id].href.startsWith('/endfield/')).map(id => ({
      kind: 'page', title: managedPages[id].title, href: managedPages[id].href, terms: [...managedPages[id].terms],
    }));
    // Resolve the destination after official-name lookup and visibility filtering.
    // Both need the original stage link, including in already shipped indexes.
    const rows = indexed.filter(entry => managedPageForHref(entry.href) === undefined && pageIsDisclosed(entry.href, discovery));
    const prefix = '/stages/browse?s=';
    for (const [i, entry] of rows.entries()) {
      if (entry.kind !== 'stage' || !entry.href.startsWith(prefix)) continue;
      const href = stageToolHref(entry.href.slice(prefix.length), discovery.listed.includes('is'));
      if (href) rows[i] = { ...entry, href };
    }
    return [...rows, ...active, ...feeds];
  }, [current, indexed, feeds, discovery]);
  // A reader of an official language waits for its names too, so /search?s= with an exact
  // official name opens that row as an exact English name does, and not a list a moment early.
  return { entries, loading: enabled && (!current || (open && (!names.ready || !records.ready))), failed: !!current?.failed };
}
