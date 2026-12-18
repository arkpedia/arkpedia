import type { Edition } from '@/lib/edition/editions';
import type { TranslationIndex } from '@/lib/i18n/review/index';
import type { ContentEdit } from '@/lib/i18n/guideTextStore';
import type { ContentTranslation } from '@/lib/i18n/guideText';
import { LANGUAGE_CODE } from '@/lib/i18n/languages';
import { SOURCE_LANGUAGE, sourceHash } from '@/lib/i18n/siteText';
import { UPDATE_BODY_LENGTH, UPDATE_TITLE_LENGTH, type SiteUpdate, type UpdateContent } from './types';

export const announcementDocument = (id: string) => `announcement:${id}`;

export const isAnnouncementLanguage = (value: unknown): value is string =>
  typeof value === 'string' && value !== SOURCE_LANGUAGE && LANGUAGE_CODE.test(value);

export function announcementLanguageQuery(lang: string, preview?: boolean): string {
  if (!isAnnouncementLanguage(lang)) return '';
  return `lang=${encodeURIComponent(lang)}${preview ? '&preview=1' : ''}`;
}

// Keep the original addresses for Arknights, including cached language variants.
export function announcementQuery(edition: Edition, lang: string, preview?: boolean): string {
  return [edition === 'endfield' && 'edition=endfield', announcementLanguageQuery(lang, preview)].filter(Boolean).join('&');
}

function announcementFields(update: UpdateContent) {
  return [
    { field: 'title', source: update.title, label: 'Title', maxLength: UPDATE_TITLE_LENGTH },
    { field: 'body', source: update.body, label: 'Update notes', maxLength: UPDATE_BODY_LENGTH },
    ...update.images.map(({ alt }, index) => ({ field: `image-${index}`, source: alt, label: `Image ${index + 1} description`, maxLength: 180 })),
  ].map(line => ({ ...line, key: `${line.field}:${sourceHash(line.source)}` }));
}

export function announcementLines(update: UpdateContent, rows: readonly ContentTranslation[]) {
  const byKey = new Map(rows.map(row => [row.key, row]));
  return announcementFields(update).map(line => {
    const row = byKey.get(line.key);
    return { ...line, value: row?.source === line.source ? row.value : '' };
  });
}

export type AnnouncementLine = ReturnType<typeof announcementLines>[number];

export function announcementEdits(id: string, update: UpdateContent, incoming: unknown): ContentEdit[] | null {
  const lines = new Map(announcementFields(update).map(line => [line.key, line]));
  if (!Array.isArray(incoming) || incoming.length === 0 || incoming.length > lines.size) return null;
  const edits: ContentEdit[] = [];
  for (const edit of incoming) {
    if (!edit || typeof edit !== 'object' || typeof edit.key !== 'string' || typeof edit.value !== 'string') return null;
    const line = lines.get(edit.key);
    if (!line || edit.value.length > line.maxLength) return null;
    lines.delete(edit.key);
    edits.push({
      document: announcementDocument(id), key: line.key, source: line.source,
      value: edit.value.trim() || null, origin: 'manual', reviewed: true,
    });
  }
  return edits;
}

export function translateAnnouncement(update: SiteUpdate, lang: string, rows: readonly ContentTranslation[]): SiteUpdate {
  const values = new Map(announcementLines(update, rows).map(({ field, value }) => [field, value]));
  const title = values.get('title');
  const body = values.get('body');
  return {
    ...update, title: title || update.title, body: body || update.body,
    translationKeys: { title: 'title:' + sourceHash(update.title), body: 'body:' + sourceHash(update.body) },
    titleLang: title ? lang : SOURCE_LANGUAGE, bodyLang: body ? lang : SOURCE_LANGUAGE,
    images: update.images.map((image, index) => {
      const alt = values.get(`image-${index}`);
      return { ...image, alt: alt || image.alt, altLang: alt ? lang : SOURCE_LANGUAGE };
    }),
  };
}

/** A formatted announcement may be split over several paragraphs in the notice.
 * Each visible paragraph still opens its one, full, published body. */
export function registerAnnouncement(index: TranslationIndex | undefined, update: SiteUpdate) {
  if (!index || !update.translationKeys) return;
  for (const field of ['title', 'body'] as const) {
    const value = update[field];
    const key = update.translationKeys[field];
    const language = field === 'title' ? update.titleLang : update.bodyLang;
    if (language !== index.language || !value || !key) continue;
    const ref = { language, document: announcementDocument(update.id), key, version: key.split(':')[1] + '.' + sourceHash(value) };
    const visible = field === 'title' ? value : value.replace(/\[([^\]\n]+)\]\(https?:\/\/[^\s)]+\)/g, '$1').replace(/\*\*([^*]+)\*\*|`([^`]+)`/g, '$1$2');
    index.register(ref, visible, visible);
    for (const paragraph of visible.split(/\n\s*\n/)) index.register({ ...ref }, paragraph, paragraph);
  }
}
