import { useSyncExternalStore } from 'react';
import type { Edition } from '@/lib/edition/editions';
import { LATEST_CHANGE } from './latest';

// Keep the original key for readers of the Arknights site.
const KEY: Record<Edition, string> = {
  arknights: 'arkpedia.changelog.seen',
  endfield: 'arkpedia.endfield.changelog.seen',
};
const EVENT = 'arkpedia:changelog-seen';

function subscribe(update: () => void) {
  window.addEventListener(EVENT, update);
  window.addEventListener('storage', update);
  return () => { window.removeEventListener(EVENT, update); window.removeEventListener('storage', update); };
}

function seen(edition: Edition): string {
  try { return localStorage.getItem(KEY[edition]) ?? ''; } catch { return ''; }
}

/** Day-only values from older versions sort before an instant on the same day. */
export function useChangelogUnseen(edition: Edition): boolean {
  return useSyncExternalStore(subscribe, () => seen(edition) < LATEST_CHANGE[edition], () => false);
}

export function markChangelogSeen(edition: Edition): void {
  if (seen(edition) >= LATEST_CHANGE[edition]) return;
  try { localStorage.setItem(KEY[edition], LATEST_CHANGE[edition]); } catch { /* storage blocked: the dot stays */ }
  window.dispatchEvent(new Event(EVENT));
}
