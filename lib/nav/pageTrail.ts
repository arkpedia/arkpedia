/**
 * The pages this tab has shown, for a detail page's Back (components/ui/BackLink.tsx): its
 * previous page is where Back goes. The browser's own history cannot answer that, because a
 * page adds entries of its own -- an operator page pushes one per section jumped to
 * ("#baseSkills") -- so history.back() from there steps through sections, not pages.
 *
 * A page is its path and query, never its hash. Moving within a page (a new query on the same
 * path: a stage picked on /stages/browse) updates its entry; returning to the page before, by
 * Back or by the browser's back button, drops the one left. Kept in sessionStorage, so it
 * survives a reload and dies with the tab; a browser that refuses storage simply has no trail,
 * and Back goes to the list.
 */
const KEY = 'arkpedia:page-trail';
const MAX = 30;

const pageOf = (url: string) => url.split('#')[0];
const pathOf = (url: string) => pageOf(url).split('?')[0];

// A same-origin iframe shares the tab's sessionStorage. Keep its trail on the
// frame itself so it survives inner page loads but ends when the display closes.
type WallFrame = Element & { wallPageTrail?: string[] };
function wallFrame(): WallFrame | null {
  if (typeof window === 'undefined') return null;
  const frame = window.frameElement;
  return frame?.hasAttribute('data-wall-page') ? frame : null;
}

// Opt in only the child document. The outer share URL stays clean.
export function frameSource(href: string) {
  const url = new URL(href, window.location.origin);
  url.searchParams.set('wall', 'landship');
  return url.pathname + url.search + url.hash;
}

export const CLOSE_WALL = 'arkpedia:close-wall';

export function closeWallPage(): boolean {
  const frame = wallFrame();
  if (!frame) return false;
  frame.dispatchEvent(new Event(CLOSE_WALL));
  return true;
}

// The Navigation API only exposes entries belonging to this frame. Match the
// actual previous page, skipping section jumps. Pushing that page again would
// make the browser's next Back reopen the detail the reader just left.
type FrameNavigation = {
  currentEntry: { index: number } | null;
  entries(): { key: string; url: string | null }[];
  traverseTo(key: string): void;
};

export function backInWall(previous: string | null, replace: (url: string) => void): boolean {
  if (!wallFrame()) return false;
  if (!previous) return closeWallPage();
  const navigation = (window as Window & { navigation?: FrameNavigation }).navigation;
  const target = new URL(previous, window.location.origin).href;
  const entry = navigation?.entries().slice(0, navigation.currentEntry?.index ?? 0)
    .reverse().find(({ url }) => url && pageOf(url) === target);
  if (entry) navigation!.traverseTo(entry.key);
  else replace(previous);
  return true;
}

function read(): string[] {
  try {
    const frame = wallFrame();
    if (frame) return frame.wallPageTrail ?? [];
    const value = JSON.parse(window.sessionStorage.getItem(KEY) ?? '[]');
    return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === 'string') : [];
  } catch {
    return [];
  }
}

function write(trail: string[]) {
  const frame = wallFrame();
  if (frame) {
    frame.wallPageTrail = trail.slice(-MAX);
    return;
  }
  try { window.sessionStorage.setItem(KEY, JSON.stringify(trail.slice(-MAX))); } catch { /* no storage: no trail */ }
}

/** Records the page the router has just shown (pages/_app.tsx, on load and each route change). */
export function recordPage(url: string) {
  let page = pageOf(url);
  if (wallFrame()) {
    if (pathOf(page) === '/landship') return;
    // A client-side change can later become a document request when the
    // browser restores this entry after a full navigation. Keep the opt-in
    // on that entry, preserving the router's own state and history length.
    if (window.history) {
      const current = frameSource(window.location.href);
      if (current !== window.location.pathname + window.location.search + window.location.hash)
        window.history.replaceState(window.history.state, '', current);
      page = pageOf(current);
    }
  }
  const trail = read();
  const last = trail[trail.length - 1];
  if (last !== undefined && pathOf(last) === pathOf(page)) trail[trail.length - 1] = page;
  else if (trail.length >= 2 && pathOf(trail[trail.length - 2]) === pathOf(page)) { trail.pop(); trail[trail.length - 1] = page; }
  else trail.push(page);
  write(trail);
}

/** The page shown before this one in this tab, or null when this is the first. */
export function previousPage(): string | null {
  const trail = read();
  return trail.length >= 2 ? trail[trail.length - 2] : null;
}
