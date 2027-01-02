import { useState } from 'react';
import { useRouter } from 'next/router';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';

type Destination = 'reader' | 'people' | 'chapter' | 'profile' | 'stories' | 'terra';
interface ReturnPath { to: Destination; steps: number }
export interface TranscriptPosition {
  line: number;
  fraction: number;
  layout: string;
  scroll: number;
}
interface Visit {
  back?: ReturnPath;
  reader?: {
    chapter: string; part: number; line: number; mode: 'scene' | 'script';
    clean: boolean; fontSize: number; transcript?: TranscriptPosition; dialogue?: number;
  };
  chapter?: { id: string; scroll: number; expanded: number[]; page: number };
  person?: { id: string; section: string; expandedName?: string | null; query: string; portraits: boolean; open: boolean; scroll: number };
  pair?: { a: string; b: string; count: number; scroll: number; episode: string };
}

// Pages Router gives each push a fresh key, retained on replace and pop.
// Keep the trail local to this tab. Two visits to the same URL can have
// different origins and reading positions. Never accept a return URL.
const entries = new Map<string, Visit>();
function entryKey(): string | undefined {
  return typeof window !== 'undefined' && typeof history.state?.key === 'string' ? history.state.key : undefined;
}
export function currentVisit(): Visit | undefined {
  const key = entryKey();
  return key ? entries.get(key) : undefined;
}

function destination(url: string): Destination | undefined {
  const { pathname, searchParams } = new URL(url, 'https://story.invalid');
  if (pathname === '/story/read' && !searchParams.has('manga')) return 'reader';
  if (pathname === '/story/people') return 'people';
  if (pathname !== '/story') return;
  if (searchParams.has('chapter')) return 'chapter';
  return searchParams.get('view') === 'list' ? 'stories' : 'terra';
}

export function returnPath(from: string, to: string, previous?: ReturnPath): ReturnPath | undefined {
  const source = destination(from), next = destination(to);
  if (!source || !next) return;
  // A browser Back still visits each profile or episode. The contextual
  // control skips that exploration and returns to the original caller.
  if (source === next) {
    if (previous && previous.to !== 'profile') return { ...previous, steps: previous.steps + 1 };
    return source === 'people' ? { to: 'profile', steps: 1 } : undefined;
  }
  if (next === 'people' || next === 'reader' || (source === 'people' && next === 'terra' && to.includes('?story='))) {
    return { to: source, steps: 1 };
  }
}

let pending: { key: string; url: string; back?: ReturnPath } | undefined;

/** Mounted once per story surface. Before a push the source key is still
 * current. On browser Back/Forward the browser has already selected the
 * destination key, so the existing entry wins. */
export function useStoryTrail() {
  const router = useRouter();
  const [back, setBack] = useState<ReturnPath>();
  useClientLayoutEffect(() => {
    if (!router.isReady) return;
    const key = entryKey();
    if (!key) return;
    const visit = entries.get(key) ?? {};
    if (pending && pending.key !== key && pending.url === router.asPath) visit.back = pending.back;
    pending = undefined;
    entries.set(key, visit);
    if (entries.size > 120) entries.delete(entries.keys().next().value!);
    setBack(visit.back);
    const leave = (url: string) => {
      pending = undefined;
      if (entryKey() !== key) return;
      let from = router.asPath;
      // The archive debounces query edits. A fast chapter link click
      // must keep an already-open chapter on its original history entry.
      const chapter = document.querySelector<HTMLElement>('[data-story-chapter]')?.dataset.storyChapter;
      const leavingChapter = ['/story/', '/stages/browse?', '/stages/content/', '/game-modes/is?', '/operators/', '/events/']
        .some(prefix => url.startsWith(prefix));
      if (chapter && location.pathname === '/story' && leavingChapter) {
        const address = new URL(location.href);
        if (address.searchParams.get('chapter') !== chapter) {
          address.searchParams.set('chapter', chapter);
          const view = document.querySelector<HTMLElement>('.story-archive')?.dataset.view;
          if (view) address.searchParams.set('view', view);
          from = address.pathname + address.search + address.hash;
          history.replaceState({ ...history.state, as: from, url: from }, '', from);
        }
      }
      pending = { key, url, back: returnPath(from, url, visit.back) };
    };
    router.events.on('beforeHistoryChange', leave);
    return () => router.events.off('beforeHistoryChange', leave);
  }, [router.isReady, router.asPath, router.events]);
  return back && { to: back.to, go: () => {
    if (currentVisit()?.back === back) history.go(-back.steps);
  } };
}

/** Capture the outgoing view before React unmounts it, including on a
 * browser history traversal. No storage writes or new entries per line. */
export function useStoryDeparture(save: (visit: Visit, destination: string) => void) {
  const router = useRouter();
  useClientLayoutEffect(() => {
    const key = entryKey();
    if (!key) return;
    const leave = (destination: string) => {
      const visit = entries.get(key);
      if (visit) save(visit, destination);
    };
    router.events.on('beforeHistoryChange', leave);
    return () => router.events.off('beforeHistoryChange', leave);
  }, [router.asPath, router.events, save]);
}
