import { useEffect, useMemo, useState } from 'react';
import type { MangaMode } from './mangaReader';

export const READER_SETTINGS_KEY = 'arkpedia.reader-settings.v1';
export const READER_SETTINGS_EVENT = 'arkpediaReaderSettingsChanged';
export const legacyReaderKeys = ['arkpedia.story-reader-size.v1', 'arkpedia.story-reader-mode.v1', 'arkpedia.manga-mode.v1'];

export const readerRanges = {
  speed:{ min:25, max:300, step:5 },
  minimum:{ min:.5, max:10, step:.5 },
  textSpeed:{ min:0, max:75, step:5 },
  width:{ min:50, max:100, step:5 },
  opacity:{ min:50, max:100, step:5 },
  side:{ min:0, max:64, step:4 },
  bottom:{ min:0, max:64, step:4 },
};
export const readerChoices = {
  style:['default', 'comfortable', 'large', 'spaced'],
  theme:['system', 'dark', 'light', 'sepia', 'contrast'],
  speaker:['default', 'above', 'plate', 'inline'],
  position:['default', 'center', 'full', 'box', 'subtitles', 'compact'],
  progress:['default', 'always', 'hidden'],
  focusBar:['none', 'colour', 'grey'],
  currentLine:['lineTop', 'lineMiddle', 'lineBottom'],
  scriptPictures:['inlinePictures', 'backdropPictures', 'backdropOnly'],
} as const;
const additions = {
  focusBar:'none', blurSides:false, currentLine:'lineTop', scriptPictures:'backdropOnly',
  fullScript:false, highlightLine:true, scriptPortraits:true, parallelEnglish:false,
} as const;
export type ReaderOptions = Record<keyof typeof readerRanges, number> & {
  [K in keyof typeof readerChoices]:(typeof readerChoices)[K][number]
} & { portraits:boolean; blurSides:boolean; fullScript:boolean; highlightLine:boolean; scriptPortraits:boolean; parallelEnglish:boolean };
export const defaultReaderOptions: ReaderOptions = {
  speed:100, minimum:1, textSpeed:25, width:100, opacity:100, side:0, bottom:0,
  style:'default', theme:'system', speaker:'default', position:'default', progress:'default', portraits:true,
  ...additions,
};
type SavedOptions = Omit<ReaderOptions,keyof typeof additions> & Partial<Pick<ReaderOptions,keyof typeof additions>>;
interface ReaderSettings { fontSize: number; mode: 'scene' | 'script'; mangaMode: MangaMode; options?:SavedOptions }
const defaults: ReaderSettings = { fontSize: 18, mode: 'scene', mangaMode: 'page' };
const validSize = (n: number) => Number.isInteger(n) && n >= 16 && n <= 26;
function validOptions(raw:Record<string, unknown>) {
  // Read older exports without rewriting or requiring the newer controls.
  const value:Record<string, unknown> = { ...additions, ...raw };
  if (Object.keys(value).length !== Object.keys(defaultReaderOptions).length ||
    Object.entries(defaultReaderOptions).some(([key, initial]) => typeof initial === 'boolean' && typeof value[key] !== 'boolean')) return false;
  for (const [name, { min, max, step }] of Object.entries(readerRanges)) {
    const n = value[name];
    if (typeof n !== 'number' || n < min || n > max || !Number.isInteger((n - min) / step)) return false;
  }
  return Object.entries(readerChoices).every(([name, choices]) => choices.some(choice => value[name] === choice));
}

export function parseReaderSettings(raw: string | null): ReaderSettings | null {
  if (!raw || raw.length > 512) return null;
  try {
    const value = JSON.parse(raw);
    // Existing progress exports omit options. Auto-play itself is never restored.
    return value && Object.keys(value).length === (value.options === undefined ? 3 : 4)
      && (value.options === undefined || validOptions(value.options)) && validSize(value.fontSize)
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
  const options = useMemo(() => preferences.options &&
    { ...defaultReaderOptions, scriptPortraits:preferences.options.portraits, ...preferences.options }, [preferences.options]);
  return { ...preferences, options, update };
}
