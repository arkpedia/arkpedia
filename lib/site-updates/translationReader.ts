import type { D1Database } from '@cloudflare/workers-types';
import { readContentTranslationDocuments } from '@/lib/i18n/guideTextStore';
import { readLanguage } from '@/lib/i18n/languageStore';
import { announcementDocument, translateAnnouncement } from './translations';
import type { SiteUpdate } from './types';
import type { ApiMetrics } from '@/lib/server/apiMetrics';

export async function readAnnouncementTranslations(db: D1Database, updates: SiteUpdate[], lang: string, preview: boolean, metric?: ApiMetrics): Promise<SiteUpdate[]> {
  if (!updates.length) return updates;
  try {
    const language = await readLanguage(db, lang);
    if (language?.status !== 'live' && !(preview && language?.status === 'preview')) return updates;
    const documents = await readContentTranslationDocuments(db, lang, updates.map(update => announcementDocument(update.id)));
    return updates.map(update => translateAnnouncement(update, lang, documents.get(announcementDocument(update.id)) ?? []));
  } catch (error) {
    metric?.failed(error, 'd1.translations');
    // A missing translation table or transient D1 error must leave the published English available.
    return updates;
  }
}
