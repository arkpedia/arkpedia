import { useRouter, type NextRouter } from 'next/router';
import { useCallback, useEffect, useRef, useState } from 'react';

/** The path of an address (no query, no hash), for telling a page from a view of it. */
export function pathOf(url: string): string {
  return url.split(/[?#]/)[0] || '/';
}

/**
 * Whether a navigation to `url` leaves the page at `currentPath`. A pending write belongs to
 * the page it was typed on: once the reader follows a link to another page, writing it would
 * send them back. A navigation within the page (another key's shallow write, a link to the same
 * page with another query) has the same path. The hooks separately cancel a full
 * navigation's old writes immediately, because its destination address wins.
 */
export function leavesPage(currentPath: string, url: string): boolean {
  return pathOf(url) !== pathOf(currentPath);
}

/**
 * The value of `key` in the address a full navigation landed on, when it landed on the page at
 * `currentPath` (still mounted, so its state would otherwise keep the old value), or null for a
 * navigation that is not one: a shallow write (each hook's own, below) or another page.
 * `fallback` is what an address without the key means. Exported for its test.
 */
export function landedValue(currentPath: string, url: string, shallow: boolean, key: string, fallback: string): string | null {
  if (shallow || leavesPage(currentPath, url)) return null;
  const raw = new URL(url, 'http://localhost').searchParams.get(key);
  return raw === null || raw === '' ? fallback : raw;
}

type Query = Record<string, string | string[] | undefined>;

/**
 * The address's value a page takes once the router is ready, or null to keep what it has. A
 * key the reader set before then keeps the reader's value: on a slow load the field took their
 * typing, then the old address's query (from before a reload) was put back over it, while the
 * typed one still went into the address (music-audio-truth.spec.ts on CI, 2026-12-10).
 */
export function hydratedValue(raw: unknown, setBeforeReady: boolean): string | null {
  return !setBeforeReady && typeof raw === 'string' && raw !== '' ? raw : null;
}

/** `query` with every pending write applied, and the writes it already shows dropped from
 *  `pending` (which this mutates). Exported for its test. */
export function applyPendingWrites(query: Query, pending: Map<string, string>): Query {
  const out: Query = { ...query };
  for (const [key, value] of pending) {
    if (value === '' ? query[key] === undefined : query[key] === value) { pending.delete(key); continue; }
    if (value === '') delete out[key];
    else out[key] = value;
  }
  return out;
}

type QueryTiming = 'immediate' | 'debounced';
type QueryKeys = string | Readonly<Record<string, string>>;
type QueryRouter = Pick<NextRouter, 'asPath' | 'pathname' | 'query' | 'replace'>;

/** Carry concurrent edits together (e.g. rarity and class in the roster).
 * A link rendered before a replace can win with a stale query. Consume the
 * submitted keys once on arrival, preserving the winning destination. */
export function createQueryWrites() {
  const asked = new Map<string, { from: string; pending: Map<string, string>; merged: boolean }>();
  function write(router: QueryRouter, pending: Map<string, string>, merged: boolean) {
    const page = pathOf(router.asPath);
    const query = applyPendingWrites(router.query, pending);
    if (!pending.size) { asked.delete(page); return; }
    const request = { from: router.asPath, pending, merged };
    asked.set(page, request);
    const retire = () => {
      if (asked.get(page) === request) asked.delete(page);
    };
    // Other filters due during the merge still need these keys. Once this
    // single correction finishes, never carry it into a later navigation.
    // asPath can still contain a handover fragment already removed via replaceState.
    const hash = typeof window === 'undefined' ? '' : window.location.hash;
    const result = router.replace({ pathname: router.pathname, query, ...(hash ? { hash } : {}) }, undefined, { shallow: true, scroll: false });
    void Promise.resolve(result).then(merged ? retire : undefined, retire);
  }
  return {
    submit(router: QueryRouter, edits: Map<string, string>) {
      const pending = new Map(asked.get(pathOf(router.asPath))?.pending);
      for (const [key, value] of edits) pending.set(key, value);
      write(router, pending, false);
    },
    settle(router: QueryRouter) {
      const request = asked.get(pathOf(router.asPath));
      if (!request || request.merged || request.from === router.asPath) return;
      write(router, request.pending, true);
    },
    forget(page: string, keys: QueryKeys) {
      const pending = asked.get(page)?.pending;
      if (!pending) return;
      for (const key of typeof keys === 'string' ? [keys] : Object.keys(keys)) pending.delete(key);
      if (!pending.size) asked.delete(page);
    },
  };
}

const writes = createQueryWrites();

/** A shallow link can commit between a keystroke and its debounced URL write.
 * Keep the latest edit, but wait for the destination query before merging it. */
export function createQueryWriter() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let destination: string | undefined;
  let due: (() => void) | undefined;

  function discard() {
    clearTimeout(timer);
    timer = undefined;
    due = undefined;
  }

  return {
    schedule(write: () => void, timing: QueryTiming = 'debounced') {
      discard();
      const submit = () => {
        timer = undefined;
        if (destination === undefined) write();
        else due = write;
      };
      if (timing === 'immediate') submit();
      else timer = setTimeout(submit, 250);
    },
    start(url: string) { destination = url; },
    complete(url: string, onCommit?: () => void) {
      if (destination !== url) return;
      destination = undefined;
      const write = due;
      due = undefined;
      onCommit?.();
      write?.();
    },
    cancel(url?: string) {
      if (url !== undefined && destination !== url) return false;
      destination = undefined;
      discard();
      return true;
    },
  };
}

function useQueryWriter(router: NextRouter, keys: QueryKeys, scopeOf = pathOf) {
  // Each navigation replaces the router object. Read it when the write runs.
  const routerRef = useRef(router);
  routerRef.current = router;
  const [writer] = useState(createQueryWriter);
  const page = pathOf(router.asPath);
  useEffect(() => {
    const events = router.events;
    const cancel = (url?: string) => {
      if (writer.cancel(url)) writes.forget(page, keys);
    };
    if (!events) return () => cancel();
    const onStart = (url: string, options?: { shallow?: boolean }) => {
      const current = routerRef.current.asPath;
      if (options?.shallow && scopeOf(current) === scopeOf(url)) {
        writer.start(url);
      } else {
        // Full navigation or a different collection wins immediately.
        cancel();
      }
    };
    const onComplete = (url: string) => writer.complete(url, () => writes.settle(routerRef.current));
    const onError = (_error: unknown, url: string) => {
      // Next can report cancellation for both overlapping routes even
      // though the second address rendered. Only that destination wins.
      if (routerRef.current.asPath === url) onComplete(url);
      else cancel(url);
    };
    events.on('routeChangeStart', onStart);
    events.on('routeChangeComplete', onComplete);
    events.on('routeChangeError', onError);
    return () => {
      cancel();
      events.off('routeChangeStart', onStart);
      events.off('routeChangeComplete', onComplete);
      events.off('routeChangeError', onError);
    };
  }, [router.events, writer, keys, page, scopeOf]);
  return { routerRef, writer };
}

/**
 * A piece of UI state mirrored into the URL query string, so filtered and
 * faceted views survive reload and can be shared -- before this, none of the
 * site's filters, tabs, or searches were deep-linkable.
 *
 * Reads apply once the router is ready: SSG pages hydrate with an empty query,
 * so the first paint uses the default and the URL's value lands immediately
 * after (this is also what keeps server and client markup identical). Writes
 * use shallow replace -- no data refetch, no history spam from keystrokes --
 * debounced just enough that typing into a search box doesn't thrash the
 * router. A value equal to the default is REMOVED from the URL, so the
 * address bar stays clean until something is actually non-default.
 *
 * A pending write never outlives the page it was typed on: a link followed within the delay
 * (type in Discover's search, then press Library) started its navigation, and the write that
 * fired before the new page mounted replaced the address with the old page and cancelled it
 * (2026-10-13). It is now dropped when a navigation away starts, and checked against the page
 * it was scheduled on when it fires.
 */
export function useQueryState(key: string, defaultValue = '', scopeOf = pathOf): [string, (v: string) => void] {
  const router = useRouter();
  const [value, setValue] = useState(defaultValue);
  const appliedRef = useRef(false);
  const setRef = useRef(false);
  const { routerRef, writer } = useQueryWriter(router, key, scopeOf);

  useEffect(() => {
    if (!router.isReady || appliedRef.current) return;
    appliedRef.current = true;
    const raw = hydratedValue(router.query[key], setRef.current);
    if (raw !== null) setValue(raw);
  }, [router.isReady, router.query, key]);

  // A link to this same page with another query (the site search's "Endfield music" row, opened
  // on Discover) lands on the page still mounted: the address is the reader's ask, so it wins,
  // and a write still waiting for its delay is dropped. Read once at hydration alone, the page
  // kept its old search under the new address (2026-10-22).
  useEffect(() => {
    const events = router.events;
    if (!events) return;
    const page = pathOf(routerRef.current.asPath);
    const onComplete = (url: string, options?: { shallow?: boolean }) => {
      const landed = landedValue(page, url, Boolean(options?.shallow), key, defaultValue);
      if (landed === null) return;
      writer.cancel();
      writes.forget(page, key);
      setValue(landed);
    };
    events.on('routeChangeComplete', onComplete);
    return () => events.off('routeChangeComplete', onComplete);
  }, [router.events, routerRef, writer, key, defaultValue]);

  const set = useCallback((v: string) => {
    setRef.current = true;
    setValue(v);
    const scope = scopeOf(routerRef.current.asPath);
    writer.schedule(() => {
      const r = routerRef.current;
      // Written only on the page it was typed on.
      if (scopeOf(r.asPath) !== scope) return;
      writes.submit(r, new Map([[key, v === defaultValue ? '' : v]]));
    });
  }, [routerRef, writer, key, defaultValue, scopeOf]);

  return [value, set];
}

/**
 * useQueryState for a set of keys that change together: a toolbar whose Reset clears
 * several filters at once. Separate useQueryState hooks each schedule their own write, and
 * each writes the query it read off the router when it fires, which the write before it
 * may not have reached yet, so a later write can put back what an earlier one removed.
 * One record and one write of every key, so a reset reaches the address whole.
 * Use immediate writes for directories where readers can open a result before
 * the usual typing delay expires and need Back to restore the full query.
 *
 * `defaults` names the keys and their defaults; keep it a module constant. A key at its
 * default (or empty) is left out of the address, as useQueryState does.
 */
export function useQueryRecord<K extends string>(defaults: Readonly<Record<K, string>>, timing: QueryTiming = 'debounced'): [Record<K, string>, (patch: Partial<Record<K, string>>) => void] {
  const router = useRouter();
  const [value, setValue] = useState<Record<K, string>>(() => ({ ...defaults }));
  const valueRef = useRef(value);
  valueRef.current = value;
  const appliedRef = useRef(false);
  const setKeys = useRef(new Set<string>());
  const { routerRef, writer } = useQueryWriter(router, defaults);

  useEffect(() => {
    if (!router.isReady || appliedRef.current) return;
    appliedRef.current = true;
    const read: Record<K, string> = { ...valueRef.current };
    let changed = false;
    for (const key of Object.keys(defaults) as K[]) {
      const raw = hydratedValue(router.query[key], setKeys.current.has(key));
      if (raw !== null) { read[key] = raw; changed = true; }
    }
    if (changed) { valueRef.current = read; setValue(read); }
  }, [router.isReady, router.query, defaults]);

  // A link to this same page with another query: the address wins (as in useQueryState).
  useEffect(() => {
    const events = router.events;
    if (!events) return;
    const page = pathOf(routerRef.current.asPath);
    const onComplete = (url: string, options?: { shallow?: boolean }) => {
      const read: Record<K, string> = { ...defaults };
      for (const key of Object.keys(defaults) as K[]) {
        const landed = landedValue(page, url, Boolean(options?.shallow), key, defaults[key]);
        if (landed === null) return;
        read[key] = landed;
      }
      writer.cancel();
      valueRef.current = read;
      setValue(read);
    };
    events.on('routeChangeComplete', onComplete);
    return () => events.off('routeChangeComplete', onComplete);
  }, [router.events, routerRef, writer, defaults]);

  const set = useCallback((patch: Partial<Record<K, string>>) => {
    for (const key of Object.keys(patch)) setKeys.current.add(key);
    const next = { ...valueRef.current, ...patch };
    valueRef.current = next;
    setValue(next);
    const page = pathOf(routerRef.current.asPath);
    writer.schedule(() => {
      const r = routerRef.current;
      // Written only on the page it was typed on.
      if (pathOf(r.asPath) !== page) return;
      const edits = new Map<string, string>();
      for (const key of Object.keys(defaults) as K[]) {
        const v = valueRef.current[key];
        edits.set(key, v === defaults[key] ? '' : v);
      }
      writes.submit(r, edits);
    }, timing);
  }, [routerRef, writer, defaults, timing]);

  return [value, set];
}
