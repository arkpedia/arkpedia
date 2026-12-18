import { useEffect, useMemo, useState } from 'react';
import { EDITION_URL, SITE_EDITION } from '@/lib/edition/editions';
import { readCalendar, retainCovers, type Calendar } from './calendar';
import { cleanNews, type NewsPost } from './news';

/** The main app's API, where the published data is served from and the ads are kept
 *  (pages/api/endfield): on www, or from a page of the main app, its own. */
export const wwwApi = (path: `/api/${string}`) => (SITE_EDITION === 'endfield' ? EDITION_URL.arknights.replace(/\/$/, '') : '') + path;

const maxAge = 5 * 60_000;
const kept = new Map<string, { at: number; value: unknown }>();

/**
 * A record of this site as www has it now. The export draws what it was built with, at once and
 * without script; a fresher copy then replaces it when the page opens, and when a tab left open is
 * returned to. A read that fails, or a copy older than the page's own, changes nothing.
 */
function useLive<T>(record: string, built: T, read: (value: unknown) => T | null, newest: (value: T) => string): { value: T; asking: boolean } {
  // Empty on the first page of a visit, so that render is the export's own markup.
  const [value, setValue] = useState<T>(() => (kept.get(record)?.value as T | undefined) ?? built);
  // Until the first answer, or its absence: a page built without the record waits before saying so.
  const [asking, setAsking] = useState(true);
  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    async function refresh() {
      if (pending || document.hidden || Date.now() - (kept.get(record)?.at ?? -Infinity) < maxAge) return;
      pending = true;
      try {
        const response = await fetch(wwwApi(`/api/endfield/${record}`), { signal: controller.signal });
        const next = response.ok ? read(await response.json()) : null;
        if (!next || newest(next) < newest(built)) return;
        kept.set(record, { at: Date.now(), value: next });
        setValue(next);
      } catch { /* Offline or away: what is on screen stands. */ }
      finally { pending = false; if (!controller.signal.aborted) setAsking(false); }
    }
    void refresh();
    if (!pending) setAsking(false);
    document.addEventListener('visibilitychange', refresh);
    return () => { controller.abort(); document.removeEventListener('visibilitychange', refresh); };
    // `built`, `read` and `newest` are the page's own for its whole life.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [record]);
  return { value, asking };
}

const readPosts = (value: unknown) => {
  const { posts } = (value ?? {}) as { posts?: unknown };
  const clean = Array.isArray(posts) ? cleanNews(posts) : [];
  return clean.length ? clean : null;
};
export const useLiveNews = (built: NewsPost[]) => useLive('news', built, readPosts, posts => posts[0]?.date ?? '').value;
export function useLiveCalendar(built: Calendar | null) {
  const { value, asking } = useLive<Calendar | null>('events', built, readCalendar, calendar => calendar?.versions[0].start ?? '');
  return { value: useMemo(() => retainCovers(value, built), [value, built]), asking };
}
