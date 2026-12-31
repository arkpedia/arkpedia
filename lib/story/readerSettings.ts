import { useEffect, useState } from 'react';
import type { MangaMode } from './mangaReader';

export const READER_SETTINGS_KEY = 'arkpedia.reader-settings.v1';
export const READER_SETTINGS_EVENT = 'arkpediaReaderSettingsChanged';
export const legacyReaderKeys = ['arkpedia.story-reader-size.v1', 'arkpedia.story-reader-mode.v1', 'arkpedia.manga-mode.v1'];

interface ReaderSettings { fontSize: number; mode: 'scene' | 'script'; mangaMode: MangaMode }
const defaults: ReaderSettings = { fontSize: 18, mode: 'scene', mangaMode: 'page' };
const validSize = (n: number) => Number.isInteger(n) && n >= 16 && n <= 26;

export function parseReaderSettings(raw: string | null): ReaderSettings | null {
  if (!raw || raw.length > 256) return null;
  try {
    const value = JSON.parse(raw);
    return value && Object.keys(value).length === 3 && validSize(value.fontSize)
      && ['scene', 'script'].includes(value.mode) && ['page', 'spread', 'strip'].includes(value.mangaMode) ? value : null;
  } catch { return null; }
}

/** Account collection may precede the first reader visit. Never create
 * preferences on a fresh device just by reading the defaults. */
export function readerSettingsSnapshot(storage: Pick<Storage, 'getItem'>): string | null {
  const raw = storage.getItem(READER_SETTINGS_KEY);
  if (raw !== null) return parseReaderSettings(raw) ? raw : null;
  const [size, mode, mangaMode] = legacyReaderKeys.map(key => storage.getItem(key));
  const fontSize = Number(size);
  if (!validSize(fontSize) && mode !== 'scene' && mode !== 'script'
    && mangaMode !== 'strip' && mangaMode !== 'spread' && mangaMode !== 'page') return null;
  return JSON.stringify({
    fontSize: validSize(fontSize) ? fontSize : defaults.fontSize,
    mode: mode === 'script' ? mode : defaults.mode,
    mangaMode: mangaMode === 'strip' || mangaMode === 'spread' ? mangaMode : defaults.mangaMode,
  });
}

function read() {
  try { return parseReaderSettings(readerSettingsSnapshot(localStorage)); } catch { return null; }
}

export function useReaderPreferences() {
  const [preferences, setPreferences] = useState(defaults);
  useEffect(() => {
    const restore = () => setPreferences(read() ?? defaults);
    const storage = (event: StorageEvent) => {
      if (!event.key || event.key === READER_SETTINGS_KEY || legacyReaderKeys.includes(event.key)) restore();
    };
    restore();
    window.addEventListener(READER_SETTINGS_EVENT, restore);
    window.addEventListener('storage', storage);
    return () => {
      window.removeEventListener(READER_SETTINGS_EVENT, restore);
      window.removeEventListener('storage', storage);
    };
  }, []);
  function update(change: Partial<ReaderSettings>) {
    const next = { ...(read() ?? preferences), ...change };
    setPreferences(next);
    try {
      localStorage.setItem(READER_SETTINGS_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(READER_SETTINGS_EVENT));
      for (const key of legacyReaderKeys) localStorage.removeItem(key);
      return true;
    } catch { return false; }
  }
  return { ...preferences, update };
}
