import type { D1Database } from '@cloudflare/workers-types';
import { guideDocument, GUIDE_DOCUMENT } from './guideText';
import { currentGuideTranslations, guideDrafts } from './guideDraftPacks';
import { isEnglishClientLanguage } from './gameTermCheck';
import { readContentTranslations } from './guideTextStore';
import { readLanguage } from './languageStore';
import { LANGUAGE_CODE } from './languages';

/**
 * A reader's lines of one operator's guide, by key, or null where they may not be read: a
 * language that is hidden, in preview without the preview link, or not in the list; a database
 * without the tables. Never throws. Without a database, a preview reads the shipped drafts.
 */
export async function readerGuideText(db: D1Database | null | undefined, lang: string, id: string, preview: boolean): Promise<Record<string, string> | null> {
  if (!LANGUAGE_CODE.test(lang) || !GUIDE_DOCUMENT.test(guideDocument(id))) return null;
  try {
    if (!db) return preview ? (await guideDrafts(lang))?.[id] ?? {} : null;
    const language = await readLanguage(db, lang);
    if (!language || !(preview ? ['preview', 'live'] : ['live']).includes(language.status)) return null;
    const rows = await readContentTranslations(db, lang, guideDocument(id));
    const drafts = isEnglishClientLanguage(lang) && rows.some(row => row.origin === 'ai' && !row.reviewed)
      ? await guideDrafts(lang).catch(() => null) : null;
    return Object.fromEntries(currentGuideTranslations(lang, id, rows, drafts).map(row => [row.key, row.value]));
  } catch {
    return null;
  }
}
