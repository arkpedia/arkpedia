/**
 * One piece of reader data in one localStorage key, read and written only through the
 * store made here: the shape the Tier List maker and the chart maker both keep theirs in.
 */
import { useCallback, useSyncExternalStore } from 'react';

export interface LocalStore<T> {
  write: (value: T) => boolean;
  /** The saved value and a reducer-style setter. The default on the server and in the
   *  first paint, so the markup matches; the saved one arrives right after. */
  use: () => [T, (change: (value: T) => T) => void];
}

/** Another key's value as a seed (createLocalStore): `adapt` gives the value to show, or null for none. */
export function seedFrom<T>(key: string, parse: (raw: string | null) => T | null, adapt: (value: T) => T | null): () => string | null {
  let from: string | null = null, seed: string | null = null;
  return () => {
    let raw: string | null = null;
    try { raw = window.localStorage?.getItem(key) ?? null; } catch { /* storage unavailable */ }
    if (raw !== from) {
      from = raw;
      const value = parse(raw), shown = value && adapt(value);
      seed = shown ? JSON.stringify(shown) : null;
    }
    return seed;
  };
}

export function createLocalStore<T>(key: string, event: string, parse: (raw: string | null) => T | null, fallback: T,
  /** What stands in while nothing is saved: raw, as a save is, and the same string until it changes. */
  seed: () => string | null = () => null): LocalStore<T> {
  // useSyncExternalStore wants the same object back while nothing changed. `memory` holds
  // the value for this visit when storage refuses the write (private mode, a full quota).
  let cachedRaw: string | null | undefined;
  let cached: T = fallback;
  let memory: string | null = null;

  const snapshot = (): T => {
    let raw: string | null = memory;
    try { raw = window.localStorage?.getItem(key) ?? memory; } catch { /* storage unavailable */ }
    raw ??= seed();
    if (raw !== cachedRaw) {
      cachedRaw = raw;
      cached = parse(raw) ?? fallback;
    }
    return cached;
  };
  const write = (value: T, allowMemory = false): boolean => {
    const raw = JSON.stringify(value);
    try {
      window.localStorage.setItem(key, raw);
      memory = null;
    } catch {
      // A failed explicit load must leave the open draft alone.
      if (!allowMemory) return false;
      memory = raw;
    }
    window.dispatchEvent(new Event(event));
    return true;
  };
  const subscribe = (onChange: () => void) => {
    window.addEventListener('storage', onChange);
    window.addEventListener(event, onChange);
    return () => {
      window.removeEventListener('storage', onChange);
      window.removeEventListener(event, onChange);
    };
  };
  const serverSnapshot = () => fallback;
  function use(): [T, (change: (value: T) => T) => void] {
    const value = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
    const update = useCallback((change: (current: T) => T) => {
      const current = snapshot();
      const next = change(current);
      if (next !== current) write(next, true);
    }, []);
    return [value, update];
  }
  return { write, use };
}
