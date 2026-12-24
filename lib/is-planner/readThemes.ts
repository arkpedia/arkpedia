import { readReleaseSource } from '@/lib/content/release';
import { readShippedFile } from '@/lib/content/shippedTable';
import { FALLBACK_THEMES, THEMES_FILE, parseThemes, type Theme } from './themes';

/** Server only: the published list first, then the one shipped with this build, then the
 *  list compiled into the code. Never throws: the planner must open with some list. */
export async function readThemes(): Promise<Theme[]> {
  try {
    const published = parseThemes(await readReleaseSource(THEMES_FILE, 100_000));
    if (published) return published;
  } catch (error) {
    console.warn('[is-planner] Theme list unavailable in the release', error instanceof Error && error.message);
  }
  try {
    const shipped = parseThemes(await readShippedFile(`data/${THEMES_FILE}`, `_tables/${THEMES_FILE}`));
    if (shipped) return shipped;
  } catch { /* Builds before the list existed ship none. */ }
  // Older releases without a theme list may also lack IS7 records.
  try {
    await readShippedFile('data/is-planner/runs-7.json', '_tables/is-planner/runs-7.json');
    return [...FALLBACK_THEMES];
  } catch {
    return FALLBACK_THEMES.filter(theme => theme.id < 7);
  }
}
