import { useCallback, useEffect, useState } from 'react';
import { REVIEW_UPDATE } from '@/lib/i18n/review/index';
import type { ReportGroup, ReportPage, ReportState, TranslationRef } from '@/lib/i18n/review/model';
import type { ReviewDocument, ReviewLine, ReviewMenu, ReviewSave } from '@/lib/i18n/review/types';
import { gameSection } from '@/lib/i18n/review/game';
import type { OperatorSection } from '@/lib/operators/operatorHref';

export interface EditLocation { language: string; document: string; key: string }
export interface EditTarget extends EditLocation {
  /** The exact version picked in the reader, if any. */
  expected?: TranslationRef;
  report?: ReportGroup;
}
export const translationHref = (language: string, document = 'site', q = '') =>
  '/dashboard/translations?' + new URLSearchParams({ language, document, ...(q && { q }) });

const anchors: Partial<Record<string, OperatorSection>> = {
  skills: 'skills', skillControls: 'skills', talents: 'talents', modules: 'modules', baseSkills: 'baseSkills',
  potentials: 'potential', profile: 'characterInfo', basicInfo: 'characterInfo', physicalExam: 'characterInfo',
  files: 'files', voices: 'voiceLines',
};
export function readerHref(doc: Pick<ReviewDocument, 'document' | 'language' | 'href'>, section?: string) {
  if (!doc.href?.startsWith('/') || doc.href.startsWith('//')) return;
  const [path, fragment] = doc.href.split('#');
  const target = fragment || (doc.document.startsWith('operator:') && section && anchors[section]);
  return path + (path.includes('?') ? '&' : '?') + 'lang=' + encodeURIComponent(doc.language) + (target ? '#' + target : '');
}

export const originName = { client: 'Game client', source: 'No translation', ai: 'AI draft', manual: 'Edited' };
export const stateName = { missing: 'Missing', unchecked: 'Needs review', reviewed: 'Reviewed', outdated: 'Outdated' };
export const reportName: Record<ReportState, string> = {
  open: 'Open', dismissed: 'Dismissed', confirmed: 'Confirmed', resolved: 'Resolved',
};

export function describe(doc: ReviewDocument, line: ReviewLine) {
  return [doc.sections?.[line.section] ?? gameSection(line.section), line.label].filter(Boolean).join(' · ');
}

export function issue(error: unknown) {
  return error instanceof Error && error.name === 'ReviewError' ? error.message : 'Could not reach Admin. Check your connection and try again.';
}

async function read<T>(response: Response): Promise<T> {
  if (response.ok && response.headers.get('content-type')?.includes('application/json')) return await response.json() as T;
  const message = await response.json().catch(() => null) as {error?: string} | null;
  const fallback = response.status === 409 ? 'The wording or report changed. Reload it before continuing.'
    : response.status === 403 || response.redirected ? 'You do not have access to this language. Check your Admin sign-in.'
      : 'Could not load this item. Try again.';
  const error = new Error(message?.error || fallback);
  error.name = 'ReviewError';
  throw error;
}

const submit = (body: unknown): RequestInit => ({
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), cache: 'no-store',
});

export async function reviewMenu(signal: AbortSignal) {
  return read<ReviewMenu>(await fetch('/api/dashboard/translations?view=menu', { signal, cache: 'no-store' }));
}

export async function readDocument(query: string, signal: AbortSignal) {
  return read<ReviewDocument>(await fetch(`/api/dashboard/translations?${query}`, { signal, cache: 'no-store' }));
}

export async function readReports(query: string, signal: AbortSignal) {
  return read<ReportPage>(await fetch(`/api/dashboard/translation-reports?${query}`, { signal, cache: 'no-store' }));
}

export async function saveTranslation(body: ReviewSave) {
  await read(await fetch('/api/dashboard/translations', submit(body)));
  window.dispatchEvent(new Event(REVIEW_UPDATE));
}

export async function moderateReport({ ref, revision }: ReportGroup, state: ReportState) {
  const { item } = await read<{ item: ReportGroup }>(await fetch('/api/dashboard/translation-reports', submit({ ref, revision, state })));
  return item;
}

/** One active request per picker. Keep a previous result while refreshing that
 * exact record, but never show it under another language or operator name. */
export function useReviewData<T>(query: string, load: (query: string, signal: AbortSignal) => Promise<T>) {
  const [version, update] = useState(0);
  const [result, setResult] = useState<{ query: string; version: number; data?: T; error?: string } | null>(null);
  const reload = useCallback(() => update(v => v + 1), []);
  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const { signal } = controller;
    load(query, signal).then(data => {
      if (!signal.aborted) setResult({ query, version, data });
    }, error => {
      if (!signal.aborted) setResult({ query, version, error: issue(error) });
    });
    return () => controller.abort();
  }, [query, load, version]);
  const current = result?.query === query ? result : undefined;
  return { data: current?.data, error: current?.error, pending: !!query && current?.version !== version, reload };
}

export function loadMenu(_: string, signal: AbortSignal) {
  return reviewMenu(signal);
}
