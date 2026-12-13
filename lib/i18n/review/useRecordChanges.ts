import { useContext, useEffect, useMemo, useState } from 'react';
import { SiteTextContext } from '../useSiteText';
import type { RecordTextFile } from '../officialRecordText';
import type { OperatorStoryFile } from '../officialOperatorStory';
import type { OperatorDraft } from '../operatorDraft';
import type { TranslationIndex } from './index';
import { amendDraft, amendClient, draftKey, gameDocument, nativeKey, termFields, termKey, visitClientText,
  type GameChanges, type GameReplacement } from './game';

const loads = new Map<string, Promise<GameReplacement[]>>();
const EMPTY: GameReplacement[] = [];

async function requestChanges(url: string) {
  try {
    const response = await fetch(`/api/translation-overrides?${url}`, { cache: 'no-store' });
    if (response.ok) {
      const { changes } = await response.json() as { changes: GameReplacement[] };
      if (Array.isArray(changes)) return changes;
    }
  } catch { /* On failure use the packaged words. */ }
  loads.delete(url);
  return EMPTY;
}

function useReplacements(document: string | null) {
  const { lang, preview, changedRecords, version } = useContext(SiteTextContext);
  const url = document && changedRecords?.includes(document)
    ? new URLSearchParams({ lang, document, v: version ?? '', ...(preview && { preview: '1' }) }).toString() : '';
  const [state, setState] = useState<{url: string; changes: GameReplacement[]} | null>(null);
  useEffect(() => {
    if (!url) return;
    let active = true;
    let task = loads.get(url);
    if (!task) {
      task = requestChanges(url);
      if (loads.size >= 32) loads.delete(loads.keys().next().value!);
      loads.set(url, task);
    }
    task.then(changes => { if (active) setState({ url, changes }); });
    return () => { active = false; };
  }, [url]);
  return state?.url === url ? state.changes : EMPTY;
}

export function useRecordChanges(id?: string | null) {
  const glossary = useReplacements(id ? 'glossary' : null);
  const lines = useReplacements(id ? gameDocument(id) : null);
  return useMemo(() => ({ lines, glossary }), [lines, glossary]);
}

export function registerTerms(index: TranslationIndex, terms: OperatorDraft['terms'], changes: GameChanges) {
  const replacements = new Map(changes.glossary.map(row => [row.key, row.value]));
  termFields(terms, ({ term, field, value }) => {
    const key = termKey(term, field, value);
    index.passage('glossary', key, value, replacements.get(key) ?? value);
  });
}

export function readerDraft(file: OperatorDraft, changes: GameChanges, index?: TranslationIndex) {
  const amended = amendDraft(file, changes);
  if (amended !== file && changes.lines.length) amended.edited = true;
  if (!index || index.language !== file.lang) return amended;
  registerTerms(index, file.terms, changes);
  return { ...amended, onRead: (source: string, value: string) =>
    index.passage(gameDocument(file.id), draftKey(source), source, value) };
}

export function readerClient<T extends RecordTextFile | OperatorStoryFile>(file: T, changes: GameChanges, index?: TranslationIndex) {
  const amended = amendClient(file, changes);
  if (index && index.language === file.lang) {
    if ('terms' in file) registerTerms(index, file.terms, changes);
    const original = new Map<string, string>();
    if (amended !== file) visitClientText(file, (path, value) => original.set(path, value));
    visitClientText(amended, (path, value) => {
      index.passage(gameDocument(file.id), nativeKey(path), original.get(path) ?? value, value);
    });
  }
  return amended;
}
