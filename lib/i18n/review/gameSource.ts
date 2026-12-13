import { loadRelease, readPublishedPublicJson } from '@/lib/content/release';
import { readShippedFile } from '@/lib/content/shippedTable';
import { operatorHref } from '@/lib/operators/operatorHref';
import { operatorStoryPath, type OperatorStoryFile } from '../officialOperatorStory';
import { displayRecordText, recordTextLanguage, recordTextPath, type RecordTextFile } from '../officialRecordText';
import { operatorDraftPath, parseOperatorDraft, type OperatorDraft } from '../operatorDraft';
import { STARTER_LANGUAGES } from '../languages';
import { GAME_REFERENCE_DIR, draftKey, gameDocument, gameLocation, gameSection, linkedWords, nativeKey, termKey, visitClientText,
  type GameSources, type GlossaryEntry, type OperatorIndexEntry } from './game';
import type { ReviewEntry, ReviewSource } from './types';

const generated = <T>(name: string) => readShippedFile<T>('public/' + name, name);
const reviewData = <T>(name: string) => generated<T>(GAME_REFERENCE_DIR + '/' + name + '.json');

export const operatorIndex = () => reviewData<OperatorIndexEntry[]>('index');

export async function glossarySource(language: string): Promise<ReviewSource | null> {
  if (!STARTER_LANGUAGES.includes(language)) return null;
  const glossary = await reviewData<GlossaryEntry[]>('glossary-' + language);
  return {
    language, document: 'glossary', title: 'Game terms',
    lines: glossary.map(({ term, field, value, name, english }) => ({
      key: termKey(term, field, value), section: field, label: name + ' · ' + term,
      english: english || value, source: value, value, baseline: value, origin: recordTextLanguage(language) ? 'client' : 'ai',
      reviewed: false, maxLength: field === 'name' ? 120 : 4000,
    })),
  };
}

export function draftEntries(sources: GameSources, draft: OperatorDraft | null): ReviewEntry[] {
  const rows = new Map<string, ReviewEntry>();
  const put = (section: string, english: string) => {
    const key = draftKey(english);
    const found = rows.get(key);
    if (found) {
      if (found.english !== english) throw Error('Conflicting source addresses');
      (found.uses ??= [found.section]).push(section);
      return;
    }
    const value = draft && Object.hasOwn(draft.text, english) ? draft.text[english] : '';
    const buffs = sources.buffs[key]?.filter(id => !!draft?.baseLinks?.[id]);
    // A reviewed omission can still have an English tooltip span. Keep its
    // identity but require the localized game name in the new translation.
    const baseline = value || english;
    const specs = [draft?.links?.[baseline], ...(buffs ?? []).map(id => draft?.baseLinks?.[id])].filter((s): s is string => !!s);
    const localTerms = Object.fromEntries(!value ? specs.flatMap(spec => spec.split(' ').flatMap(span => {
      const term = span.split(':').slice(2).join(':');
      const name = draft?.terms?.[term]?.name;
      return name ? [[term, name]] : [];
    })) : []);
    const places = sources.locations?.[key];
    rows.set(key, {
      ...(places && { label: places.slice(0, 2).join(' / ') + (places.length > 2 ? ' +' + (places.length - 2) : '') }),
      key, section, english, value, origin: value ? 'ai' : 'source', reviewed: false, baseline,
      ...(Object.keys(localTerms).length && { localTerms }),
      ...(specs.length > 0 && { specs, locked: Object.keys(localTerms).length ? Object.values(localTerms) : linkedWords(specs.join(' '), baseline) }),
      ...(buffs?.length && { buffs }),
    });
  };
  for (const [section, lines] of Object.entries(sources.sections)) {
    // Definitions are shared by all instances of a linked term in the glossary.
    if (section !== 'baseDefinitions') for (const source of lines) put(section, source);
  }
  // Approved rank alternatives may precede a corresponding data release.
  for (const source of Object.keys(draft?.text ?? {})) if (!rows.has(draftKey(source))) put('skills', source);
  return [...rows.values()];
}

export function clientEntries(sources: GameSources, files: (RecordTextFile | OperatorStoryFile | null)[]): ReviewEntry[] {
  const texts = new Map(Object.values(sources.sections).flat().map(text => [draftKey(text), text]));
  const entries: ReviewEntry[] = [];
  for (const file of files) {
    if (!file) continue;
    visitClientText(file, (path, source) => {
      const key = nativeKey(path);
      const section = path.split('/')[0];
      const specs = 'links' in file ? file.links?.[path] : null;
      entries.push({
        key, section, label: gameLocation(path), english: texts.get(sources.reference[key]) ?? source,
        source, value: source, origin: 'client', reviewed: false, baseline: source,
        ...(specs && { specs: [specs], locked: linkedWords(specs, source) }),
      });
    });
  }
  return entries;
}

async function nativeEntries(id: string, language: NonNullable<ReturnType<typeof recordTextLanguage>>, sources: GameSources) {
  const published = await loadRelease();
  const read = async <T>(path: string): Promise<T | null> => {
    const name = path.slice(1);
    if (published) return readPublishedPublicJson<T>(published, name, 1_000_000);
    if (process.env.NODE_ENV === 'production') return null;
    return generated<T>(name).catch(() => null);
  };
  const [record, story] = await Promise.all([
    read<RecordTextFile>(recordTextPath(language, id)),
    read<OperatorStoryFile>(operatorStoryPath(language, id)),
  ]);
  return clientEntries(sources, [displayRecordText(record), story].filter(file => file?.id === id && file.lang === language));
}

export async function operatorSource(language: string, id: string): Promise<ReviewSource | null> {
  const client = recordTextLanguage(language);
  const directory = id === 'synergies' ? { id, name: 'Synergies' } : (await operatorIndex()).find(row => row.id === id);
  if (!directory || !STARTER_LANGUAGES.includes(language)) return null;
  const sources = await reviewData<GameSources>(id);
  const path = operatorDraftPath(language, id);
  const lines = client ? (id === 'synergies' ? [] : await nativeEntries(id, client, sources))
    : draftEntries(sources, path ? parseOperatorDraft(await generated(path.slice(1)), language, id) : null);
  const sections = Object.fromEntries([...new Set(lines.map(line => line.section))].map(key => [key, gameSection(key)]));
  return {
    language, document: gameDocument(id), title: directory.name, lines, sections,
    href: id === 'synergies' ? '/synergies' : operatorHref(directory.name, null),
  };
}
