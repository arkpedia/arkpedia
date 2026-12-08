import { useEffect, useId, useMemo, useState } from 'react';
import { ENGLISH_GUIDE, MasteryPriorityGrid } from '@/components/operators/MasteryPriorities';
import { useContentUrl } from '@/lib/content/context';
import { guideRoster } from '@/lib/i18n/guideDrafts';
import { guideTextKey, missingOperators, translationProblem, type GuideTranslationDocument, type GuideTranslationLine } from '@/lib/i18n/guideText';
import { loadOfficialNames, officialNameLanguage, officialNamesPath, type OfficialNameSlice } from '@/lib/i18n/officialRecordNames';
import type { GuideText } from '@/lib/i18n/useGuideText';
import { masteryPriorityGroups } from '@/lib/operators/skillRecommendation';
import type { SkillRecommendationEntry } from '@/lib/operators/operatorTypes';
import { EmptyState, SaveBar, StatusPill } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import { useConfirm } from './admin/ConfirmDialog';
import { dashboardErrorMessage, readDashboardJson, useDashboardRequest, useUnsavedChangesGuard } from './DashboardRequest';
import styles from './OperatorGuides.module.css';

/** Reader-facing words of this editor, kept together for the planned site-language layer. */
const TEXT = {
  title: (language: string) => `Translation · ${language}`,
  intro: 'Each line beside the English it translates. A line shows on the operator page in this language only while its English stays as it is; change the English and the line is shown in English again until it is translated anew.',
  fill: (count: number) => `Fill ${count} AI ${count === 1 ? 'draft' : 'drafts'}`,
  fillAll: 'Fill AI drafts for every guide',
  english: 'English',
  translation: 'Translation',
  reviewed: 'Reviewed',
  missing: 'Not translated',
  ai: 'AI draft',
  manual: 'Edited',
  checked: 'Reviewed',
  names: (names: string[]) => `Names none of ${names.join(', ')}. Check the operator names.`,
  earlier: 'Earlier translations',
  earlierIntro: 'Stored for English this guide no longer shows. Readers never see them; copy what still helps, then remove them.',
  remove: 'Remove',
  save: 'Save translations',
  noLines: 'This operator\'s guide has no written explanation to translate.',
  missingTable: 'The guide translation table is not in this database yet (migration 0044). Ask the owner to apply it.',
  loadFailed: 'Could not load this guide\'s translations.',
  saveFailed: 'Could not save the translations.',
  previewTitle: 'On the operator page',
} as const;

type Draft = { value: string; reviewed: boolean };

function stateOf(line: GuideTranslationLine): { tone: 'muted' | 'waiting' | 'edited' | 'live'; label: string } {
  if (!line.translation) return { tone: 'muted', label: TEXT.missing };
  if (line.translation.reviewed) return { tone: 'live', label: TEXT.checked };
  return line.translation.origin === 'ai' ? { tone: 'waiting', label: TEXT.ai } : { tone: 'edited', label: TEXT.manual };
}

/**
 * Admin's guide editor in a site language: one operator's mastery explanations beside their
 * English in force, saved per line (api/dashboard/guide-text.ts). A line that leaves out a
 * number its English states is refused by the server; one that names none of an operator's
 * names is flagged here, for a person to judge (a translation may rightly say "she").
 */
export default function GuideTranslations({ operator, language, languageName, siteNames, skills }: {
  operator: string;
  language: string;
  languageName: string;
  /** Every site operator's English name: what the names check reads the English for. */
  siteNames: readonly string[];
  /** The guide's skill fields in force (s1, s2 …), for the preview. */
  skills: readonly { key: string; name: string | null; icon: string | null; recommendation: readonly SkillRecommendationEntry[] }[];
}) {
  const request = useDashboardRequest();
  const notify = useAdminNotify();
  const confirm = useConfirm();
  const contentUrl = useContentUrl();
  const formId = useId();
  const [doc, setDoc] = useState<GuideTranslationDocument | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [refused, setRefused] = useState<Record<string, string>>({});
  const [official, setOfficial] = useState<OfficialNameSlice | null>(null);
  const url = `/api/dashboard/guide-text?operator=${encodeURIComponent(operator)}&language=${encodeURIComponent(language)}`;

  useEffect(() => {
    const controller = new AbortController();
    setDoc(null); setDrafts({}); setError(''); setRefused({}); setSaved(false);
    request(url, { signal: controller.signal, cache: 'no-store' }).then(async response => {
      const result = await readDashboardJson<GuideTranslationDocument & { error?: string }>(response);
      if (controller.signal.aborted) return;
      if (!response.ok || !result) throw new Error(dashboardErrorMessage(response, result, TEXT.loadFailed));
      setDoc(result);
    }).catch(err => { if (!controller.signal.aborted) setError(err instanceof Error && err.message || TEXT.loadFailed); });
    return () => controller.abort();
  }, [url, request]);

  // The client's names for this language, for the names check: one small file per language.
  useEffect(() => {
    const client = officialNameLanguage(language);
    setOfficial(null);
    if (!client) return;
    let current = true;
    void loadOfficialNames(contentUrl(officialNamesPath(client)), client).then(found => { if (current) setOfficial(found); });
    return () => { current = false; };
  }, [language, contentUrl]);

  const roster = useMemo(() => guideRoster(siteNames, english => official?.operators[english]), [siteNames, official]);
  const dirtyKeys = Object.keys(drafts).filter(key => {
    const line = doc?.lines.find(row => row.key === key);
    const stored = line?.translation;
    return drafts[key].value.trim() !== (stored?.value ?? '') || drafts[key].reviewed !== (stored?.reviewed ?? false);
  });
  const dirty = dirtyKeys.length > 0;
  useUnsavedChangesGuard(dirty);

  const shown = (line: GuideTranslationLine): Draft => drafts[line.key] ?? { value: line.translation?.value ?? '', reviewed: line.translation?.reviewed ?? false };
  // The preview reads the lines as they stand in this editor, unsaved words included.
  const previewText: GuideText = (field, english) => {
    const line = doc?.lines.find(row => row.key === guideTextKey(field, english));
    const value = line && shown(line).value.trim();
    return value ? { text: value, lang: language } : ENGLISH_GUIDE(field, english);
  };
  // Each skill at its own place, so a line's field (s3) is the skill the page shows it under.
  const placed = useMemo(() => {
    const list: { name: string | null; icon: string | null; recommendation: readonly SkillRecommendationEntry[] }[] = [];
    for (const skill of skills) list[Number(skill.key.slice(1)) - 1] = skill;
    return Array.from(list, skill => skill ?? { name: null, icon: null, recommendation: [] });
  }, [skills]);
  const previewGroups = masteryPriorityGroups(placed, index => placed[index].icon);

  async function send(body: Record<string, unknown>): Promise<(GuideTranslationDocument & { stored?: number }) | null> {
    setBusy(true); setError(''); setRefused({}); setSaved(false);
    try {
      const response = await request('/api/dashboard/guide-text', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ language, ...body }) });
      const result = await readDashboardJson<GuideTranslationDocument & { stored?: number; error?: string; refused?: { key: string; problem: string }[] }>(response);
      if (!response.ok || !result) {
        if (result?.refused) setRefused(Object.fromEntries(result.refused.map(row => [row.key, row.problem])));
        throw new Error(dashboardErrorMessage(response, result, TEXT.saveFailed));
      }
      return result;
    } catch (err) {
      const reason = err instanceof Error && err.message || TEXT.saveFailed;
      setError(reason);
      notify({ tone: 'error', title: `${operator}: translations not saved`, detail: reason });
      return null;
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    const edits = dirtyKeys.map(key => ({ key, value: drafts[key].value.trim() || null, reviewed: drafts[key].reviewed }));
    const result = await send({ action: 'save', operator, edits });
    if (!result) return;
    setDoc(result); setDrafts({}); setSaved(true);
    notify({ tone: 'success', title: `Saved ${operator}'s ${languageName} guide`, detail: `${edits.length} ${edits.length === 1 ? 'line' : 'lines'}` });
  }

  async function fill() {
    const result = await send({ action: 'fill', operator });
    if (!result) return;
    setDoc(result);
    notify({ tone: 'success', title: `Filled ${result.stored ?? 0} AI ${result.stored === 1 ? 'draft' : 'drafts'}`, detail: `${operator} · ${languageName}` });
  }

  async function fillAll() {
    if (!await confirm({ title: `Fill AI drafts for every guide in ${languageName}?`, body: <p>Every guide line with nothing stored in {languageName} gets the AI draft shipped with the site, marked as not reviewed. Stored translations are kept as they are.</p>, confirmLabel: 'Fill drafts' })) return;
    const result = await send({ action: 'fill' });
    if (!result) return;
    notify({ tone: 'success', title: `Filled ${result.stored ?? 0} AI drafts`, detail: `Every guide · ${languageName}` });
    setDoc(null);
    const response = await request(url, { cache: 'no-store' });
    const again = await readDashboardJson<GuideTranslationDocument>(response);
    if (response.ok && again) setDoc(again);
  }

  async function removeEarlier(key: string) {
    const result = await send({ action: 'save', operator, edits: [{ key, value: null, reviewed: false }] });
    if (result) setDoc(result);
  }

  if (error && !doc) return <p role="alert" className="notice notice-danger">{error}</p>;
  if (!doc) return <p className="sub" role="status">Loading translations…</p>;
  if (!doc.available) return <p className="notice" role="status">{TEXT.missingTable}</p>;

  const fields = [...new Set(doc.lines.map(line => line.field))];
  return (
    <div className={styles.editor} data-admin-reveal>
      <form id={formId} className={`panel ${styles.form}`} aria-label={TEXT.title(languageName)} onSubmit={event => { event.preventDefault(); void save(); }}>
        <div className={styles.formHead}>
          <h2 className="section-title">{TEXT.title(languageName)}</h2>
          <span className={styles.headerActions}>
            {doc.drafts > 0 && <button type="button" className="ghost btn-sm" disabled={busy || dirty} onClick={() => void fill()}>{TEXT.fill(doc.drafts)}</button>}
            <button type="button" className="ghost btn-sm" disabled={busy || dirty} onClick={() => void fillAll()}>{TEXT.fillAll}</button>
          </span>
        </div>
        <p className="sub">{TEXT.intro}</p>
        {!doc.lines.length ? <EmptyState title={TEXT.noLines} /> : fields.map(field => (
          <fieldset key={field} className={styles.fields} disabled={busy}>
            <legend className="section-title">{doc.lines.find(line => line.field === field)?.title}</legend>
            {doc.lines.filter(line => line.field === field).map(line => {
              const draft = shown(line);
              const state = stateOf(line);
              const value = draft.value.trim();
              const problem = refused[line.key] ?? (value ? translationProblem(line.english, value) : null);
              const names = value ? missingOperators(line.english, value, roster) : [];
              const id = `${formId}-${line.key}`;
              return (
                <div key={line.key} className={styles.entry} data-priority={line.translation?.reviewed ? 'main' : undefined}>
                  <div className={styles.explanation}>
                    <span className="label-tag">{TEXT.english}</span>
                    <StatusPill tone={state.tone}>{state.label}</StatusPill>
                  </div>
                  <p className={styles.skillText}>{line.english}</p>
                  <label className={styles.explanation} htmlFor={id}><span className="label-tag">{TEXT.translation}</span></label>
                  <textarea id={id} rows={3} lang={language} value={draft.value} maxLength={5000}
                    aria-invalid={problem ? true : undefined} aria-describedby={problem || names.length ? `${id}-note` : undefined}
                    onChange={event => { setSaved(false); setDrafts(current => ({ ...current, [line.key]: { ...draft, value: event.target.value } })); }} />
                  {(problem || names.length > 0) && <p id={`${id}-note`} className={`notice ${problem ? 'notice-danger' : ''}`} role={problem ? 'alert' : undefined}>{problem ?? TEXT.names(names)}</p>}
                  <label className="check"><input type="checkbox" checked={draft.reviewed} disabled={!value}
                    onChange={event => { setSaved(false); setDrafts(current => ({ ...current, [line.key]: { ...draft, reviewed: event.target.checked } })); }} />{TEXT.reviewed}</label>
                </div>
              );
            })}
          </fieldset>
        ))}
        {doc.earlier.length > 0 && <fieldset className={styles.fields} disabled={busy}>
          <legend className="section-title">{TEXT.earlier}</legend>
          <p className="sub">{TEXT.earlierIntro}</p>
          {doc.earlier.map(row => (
            <div key={row.key} className={styles.entry}>
              <p className={styles.skillText}>{row.source}</p>
              <p className={styles.skillText} lang={language}>{row.value}</p>
              <div className={styles.entryActions}><button type="button" className="ghost btn-sm" onClick={() => void removeEarlier(row.key)}>{TEXT.remove}</button></div>
            </div>
          ))}
        </fieldset>}
        {error && <p role="alert" className="notice notice-danger">{error}</p>}
        <SaveBar dirty={dirty} saving={busy} saved={saved} subject={TEXT.title(languageName)} impact="instant" saveLabel={TEXT.save}
          savingLabel="Saving…" savedLabel="Saved" dirtyLabel="Unsaved translations" idleLabel="No unsaved translations"
          onDiscard={() => { setDrafts({}); setError(''); setRefused({}); }} disabled={dirtyKeys.some(key => {
            const line = doc.lines.find(row => row.key === key);
            const value = drafts[key].value.trim();
            return !!line && !!value && !!translationProblem(line.english, value);
          })} />
      </form>
      <aside className={`panel ${styles.preview}`} aria-label={TEXT.previewTitle}>
        <div className={styles.previewHead}>
          <span className="label-tag">{TEXT.previewTitle}</span>
          {dirty && <StatusPill tone="waiting">Unsaved</StatusPill>}
        </div>
        <MasteryPriorityGrid groups={previewGroups} skillNames={placed.map(skill => skill.name)} guideText={previewText} />
      </aside>
    </div>
  );
}
