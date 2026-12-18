import type { Edition } from '@/lib/edition/editions';
import { appliesToEdition } from '@/lib/site-updates/types';
import type { TranslationIndex } from '@/lib/i18n/review/index';
import { defineText, SOURCE_LANGUAGE, sourceHash, textKey, type Messages } from '@/lib/i18n/siteText';
import { CHANGELOG, type ChangelogEntry } from './entries';

export const CHANGELOG_KINDS = ['added', 'changed', 'fixed'] as const;
const FEATURE = 'changelog';

function changelogTextKey(at: string, field: string, source: string): string {
  return `${at.replace(/[^0-9]/g, '')}.${field}.${sourceHash(source)}`;
}

function collectChangelogText(): Messages {
  const messages: Messages = {};
  for (const entry of CHANGELOG) {
    if (entry.title) messages[changelogTextKey(entry.at, 'release', entry.title)] = entry.title;
    for (const kind of CHANGELOG_KINDS) {
      for (const item of entry[kind] ?? []) {
        messages[changelogTextKey(entry.at, `${kind}.title`, item.title)] = item.title;
        if (item.detail) messages[changelogTextKey(entry.at, `${kind}.detail`, item.detail)] = item.detail;
      }
    }
  }
  return messages;
}

/** The site's built-in changelog is static copy, translated in Admin Languages like page text. */
export const CHANGELOG_TEXT = defineText(FEATURE, 'Changelog', collectChangelogText());

// Filter before translating, grouping by day or registering strings for inline review.
export function editionChangelog(edition: Edition): ChangelogEntry[] {
  const entries: ChangelogEntry[] = [];
  for (const entry of CHANGELOG) {
    const scoped = { ...entry };
    for (const kind of CHANGELOG_KINDS) {
      scoped[kind] = entry[kind]?.filter(item => appliesToEdition(item.edition, edition));
    }
    if (CHANGELOG_KINDS.some(kind => scoped[kind]?.length)) entries.push(scoped);
  }
  return entries;
}

export function localizedChangelog(edition: Edition, lang: string, pack: Readonly<Record<string, string>> | null, index?: TranslationIndex): readonly ChangelogEntry[] {
  const entries = editionChangelog(edition);
  if (lang === SOURCE_LANGUAGE || !pack) return entries;

  return entries.map(entry => {
    function translation(field: string, source?: string) {
      const value = source && pack?.[textKey(FEATURE, changelogTextKey(entry.at, field, source))];
      if (source) index?.record('site', textKey(FEATURE, changelogTextKey(entry.at, field, source)), source, value ?? '', value ?? source);
      return [value || source, value ? lang : SOURCE_LANGUAGE] as const;
    }
    const [title, titleLang] = translation('release', entry.title);
    const localized = { ...entry, title, titleLang };
    for (const kind of CHANGELOG_KINDS) {
      localized[kind] = entry[kind]?.map(item => {
        const [title, titleLang] = translation(`${kind}.title`, item.title);
        const [detail, detailLang] = translation(`${kind}.detail`, item.detail);
        return { ...item, title: title ?? item.title, titleLang, detail, detailLang };
      });
    }
    return localized;
  });
}
