import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import CombatText from '@/components/operators/CombatText';
import { ENGLISH_GUIDE, MasteryPriorityGrid, RecommendationBadge } from '@/components/operators/MasteryPriorities';
import OperatorGameIcon from '@/components/operators/OperatorGameIcon';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import Rarity, { type RarityLevel } from '@/components/ui/Rarity';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import StyledSelect from '@/components/ui/StyledSelect';
import { getBranchIconPath, getClassIconPath, getFactionIconPath } from '@/lib/operators/classBranchIcons';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { operatorHref } from '@/lib/operators/operatorHref';
import { operatorSearchMatcher } from '@/lib/operators/operatorSearch';
import { masteryPriorityGroups } from '@/lib/operators/skillRecommendation';
import { useOperatorSearchCatalogue } from '@/lib/operators/useOperatorSearchCatalogue';
import type { GuideDocument, GuideField, GuideRosterRow, GuideSkillContext, GuideValue } from '@/lib/dashboard/operatorGuide';
import { byNewestRelease } from '@/lib/dashboard/operatorGuideOrder';
import type { SkillRecommendationEntry } from '@/lib/operators/operatorTypes';
import { EmptyState, IconAction, SaveBar, Skeleton, StatusPill } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import { useConfirm } from './admin/ConfirmDialog';
import {
  dashboardErrorMessage,
  publicSiteOrigin,
  readDashboardJson,
  useDashboardRequest,
  useUnsavedChangesGuard,
} from './DashboardRequest';
import styles from './OperatorGuides.module.css';
import GuideTranslations from './GuideTranslations';
import type { LanguagesAnswer } from '@/lib/i18n/languageModel';
import type { GuideOverview, GuideOverviewRow } from '@/lib/i18n/guideDrafts';

/** Reader-facing words of this editor, kept together for the planned site-language layer. */
const TEXT = {
  pickerTitle: 'Operators',
  search: 'Search operators',
  searchPlaceholder: 'Name or alias…',
  rarity: 'Rarity',
  operatorClass: 'Class',
  recent: 'Recently opened',
  noMatch: 'No operator matches these filters.',
  editedOnly: (count: number) => `Edited only (${count})`,
  editedMark: (count: number) => `${count} edited ${count === 1 ? 'skill' : 'skills'}`,
  loadingRoster: 'Loading operators…',
  emptyTitle: 'Pick an operator',
  emptyBody: 'Choose a face on the left to set which skills to master first, and why. A published change shows on the operator page at once.',
  noSkills: 'This operator has no skills to recommend.',
  manageVideos: 'Manage videos',
  viewOperator: 'View operator',
  skillPicker: 'Skills',
  recommendationsTitle: 'Recommendations',
  noEntries: 'No recommendation yet. Add one to set a priority, a mastery level and the reason.',
  add: 'Add recommendation',
  priority: 'Priority',
  mastery: 'Mastery level',
  order: 'Order',
  explanation: 'Explanation',
  previewTitle: 'On the operator page',
  previewList: 'Mastery priorities',
  previewEmpty: 'Nothing is shown on the operator page for this operator yet. A priority, an order or an explanation makes a recommendation appear.',
  loadSource: 'Load source version',
  publish: 'Publish changes',
  restore: 'Restore source version',
  loadFailed: 'Could not load this operator’s guides.',
  language: 'Guide language',
  englishGuide: 'English · edit the guide',
  translate: (name: string) => `${name} · translate`,
  toReview: (count: number) => `Guides to review (${count})`,
  translationMark: (row: GuideOverviewRow) => `${row.translated} of ${row.lines} ${row.lines === 1 ? 'line' : 'lines'} translated, ${row.ai} AI ${row.ai === 1 ? 'draft' : 'drafts'} to review, ${row.reviewed} reviewed`,
  overview: (row: Pick<GuideOverviewRow, 'lines' | 'translated' | 'ai' | 'reviewed'>, guides: number, language: string) =>
    `${language}: ${row.translated} of ${row.lines} guide lines translated, in ${guides} guides. ${row.ai} AI ${row.ai === 1 ? 'draft' : 'drafts'} to review, ${row.reviewed} reviewed.`,
  overviewLoading: 'Counting translations…',
  overviewMissing: 'The guide translation table is not in this database yet (migration 0044). Ask the owner to apply it.',
  fillAll: 'Fill AI drafts for every guide',
  fillAllTitle: (language: string) => `Fill AI drafts for every guide in ${language}?`,
  fillAllBody: (language: string) => `Every guide line with nothing stored in ${language} gets the AI draft shipped with the site, marked as not reviewed. Stored translations are kept as they are.`,
  fillFailed: 'Could not fill the AI drafts.',
  publishFailed: 'Could not confirm publication.',
} as const;

const blankEntry: SkillRecommendationEntry = { mastery: 'm3', priority: 'main', order: null, explanation: null };
const ranks = ['', '1st', '2nd', '3rd', '4th', '5th', '6th'];
const priorities = [{ value: 'main', label: 'Main' }, { value: 'sub', label: 'Sub' }, { value: '', label: 'Unranked' }] as const;
const masteries = ['m1', 'm2', 'm3'] as const;
const RARITIES: readonly RarityLevel[] = [6, 5, 4, 3, 2, 1];
const EXPLANATION_LENGTH = 5000;
const GRID_BATCH = 60;
const RECENT_KEY = 'arkpedia-admin-recent-operators';
const RECENT_SIZE = 6;

function readRecent(): string[] {
  try {
    const rows = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as unknown;
    return Array.isArray(rows) ? rows.filter((row): row is string => typeof row === 'string').slice(0, RECENT_SIZE) : [];
  } catch { return []; }
}

const ICON = {
  up: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 14 6-6 6 6" /></svg>,
  down: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 10 6 6 6-6" /></svg>,
  remove: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.800" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 7h14" /><path d="M10 7V5h4v2" /><path d="M7 7l1 12h8l1-12" /><path d="M10 11v5M14 11v5" /></svg>,
};

function SkillFacts({ skill }: { skill: GuideSkillContext }) {
  const facts = [
    skill.recoveryType, skill.activationType,
    skill.spCost != null && skill.spCost !== '' ? `SP ${skill.spCost}` : null,
    skill.initialSp != null && skill.initialSp !== '' ? `Initial SP ${skill.initialSp}` : null,
    skill.duration != null && skill.duration !== '' ? `Duration ${skill.duration}` : null,
  ].filter((fact): fact is string => Boolean(fact));
  return <div className={styles.skillContext}>
    {facts.length > 0 && <ul className={styles.skillFacts} aria-label="Skill facts at its highest rank">{facts.map(fact => <li key={fact}>{fact}</li>)}</ul>}
    {skill.description && <p className={styles.skillText}><CombatText text={skill.description} /></p>}
  </div>;
}

function MasteryFields({ entries, change }: { entries: SkillRecommendationEntry[]; change: (next: SkillRecommendationEntry[]) => void }) {
  const confirm = useConfirm();
  const id = useId();
  function update(index: number, patch: Partial<SkillRecommendationEntry>) {
    change(entries.map((entry, i) => (i === index ? { ...entry, ...patch } : entry)));
  }
  function move(index: number, delta: -1 | 1) {
    const next = index + delta;
    if (next < 0 || next >= entries.length) return;
    const copy = [...entries];
    [copy[index], copy[next]] = [copy[next], copy[index]];
    change(copy);
  }
  async function remove(index: number) {
    const entry = entries[index];
    // An empty recommendation holds nothing worth asking about.
    const filled = Boolean(entry.explanation?.trim()) || Boolean(entry.order);
    if (filled && !await confirm({
      title: `Remove recommendation ${index + 1}?`,
      body: <p>Its priority, order and explanation are removed from this draft. Nothing changes on the operator page until you publish.</p>,
      confirmLabel: 'Remove', tone: 'danger',
    })) return;
    change(entries.filter((_, i) => i !== index));
  }
  return (
    <>
      {!entries.length && <p className="sub">{TEXT.noEntries}</p>}
      {entries.map((entry, i) => {
        const priority = String(entry.priority) === 'primary' ? 'main' : entry.priority ?? '';
        const length = entry.explanation?.length ?? 0;
        return (
          <fieldset className={styles.entry} key={i} data-admin-entry data-priority={priority || 'none'}>
            <legend className="label-tag">Recommendation {i + 1}</legend>
            <div className={styles.entryActions}>
              {entries.length > 1 && <>
                <IconAction label="Move up" icon={ICON.up} disabled={i === 0} onClick={() => move(i, -1)} />
                <IconAction label="Move down" icon={ICON.down} disabled={i === entries.length - 1} onClick={() => move(i, 1)} />
              </>}
              <IconAction label={`Remove recommendation ${i + 1}`} icon={ICON.remove} danger onClick={() => void remove(i)} />
            </div>
            <div className={styles.entryControls}>
              <div>
                <span className="label-tag">{TEXT.priority}</span>
                <SegmentedControl label={TEXT.priority} options={priorities} value={priority} onChange={value => update(i, { priority: value || null })} />
              </div>
              <div>
                <span className="label-tag">{TEXT.mastery}</span>
                <div className={styles.masteryPicker} role="group" aria-label={TEXT.mastery}>
                  {masteries.map(level => (
                    <button key={level} type="button" className={`filter-chip ${styles.masteryChip}`} aria-pressed={entry.mastery === level}
                      aria-label={level.toUpperCase()} onClick={() => update(i, { mastery: entry.mastery === level ? null : level })}>
                      <span aria-hidden="true"><OperatorGameIcon essential={level.toUpperCase()} label={level.toUpperCase()} color size={26} /></span>
                      <span aria-hidden="true">{level.toUpperCase()}</span>
                    </button>
                  ))}
                </div>
              </div>
              <label>
                <span className="label-tag">{TEXT.order}</span>
                <StyledSelect
                  label={TEXT.order}
                  value={entry.order ?? ''}
                  onChange={order => update(i, { order: order || null })}
                  options={[...new Set([...ranks, entry.order ?? ''])].map(value => ({ value, label: value || 'Unspecified' }))}
                />
              </label>
            </div>
            <label className={styles.explanation} htmlFor={`${id}-explanation-${i}`}>
              <span className="label-tag">{TEXT.explanation}</span>
              <span className={styles.count} data-near={length > EXPLANATION_LENGTH * 0.9 || undefined}>{length} / {EXPLANATION_LENGTH}</span>
            </label>
            <textarea
              id={`${id}-explanation-${i}`}
              className="prose-input"
              rows={4}
              maxLength={EXPLANATION_LENGTH}
              value={entry.explanation ?? ''}
              onChange={e => update(i, { explanation: e.target.value || null })}
            />
          </fieldset>
        );
      })}
      <button className={`ghost btn-sm ${styles.add}`} type="button" disabled={entries.length >= 12} onClick={() => change([...entries, { ...blankEntry }])}>
        <span aria-hidden="true">+</span> {TEXT.add}
      </button>
    </>
  );
}

interface PickerRow extends GuideRosterRow { portraitPending?: boolean }

function Face({ row, size }: { row: PickerRow; size: number }) {
  return <ContentImg src={getOperatorIconPath(row)} width={size} height={size} alt="" />;
}

/** A guide's translation in the chosen language, drawn on the face's corner: lines translated
 *  of lines in force. Teal once every line is reviewed, amber while an AI draft waits. */
function TranslationMark({ id, row }: { id: string; row: GuideOverviewRow }) {
  const tone = row.reviewed === row.lines ? 'done' : row.translated < row.lines ? 'missing' : 'waiting';
  return <span id={id} className={styles.faceEdited} data-tone={tone} data-admin-dot title={TEXT.translationMark(row)}>
    <span aria-hidden="true">{row.translated}/{row.lines}</span><span className="visually-hidden">{TEXT.translationMark(row)}</span>
  </span>;
}

/** How many of an operator's skills carry an edit, drawn on the face's corner. It names the
 *  face it sits on through `aria-describedby`, so the button keeps the operator's name. */
function EditedMark({ id, count }: { id: string; count: number }) {
  return <span id={id} className={styles.faceEdited} data-admin-dot title={TEXT.editedMark(count)}>
    <span aria-hidden="true">{count}</span><span className="visually-hidden">{TEXT.editedMark(count)}</span>
  </span>;
}

export default function OperatorGuides({ sample = false, onManageVideos }: { sample?: boolean; onManageVideos: (name: string) => void }) {
  const request = useDashboardRequest();
  const notify = useAdminNotify();
  const confirm = useConfirm();
  const { operators: catalogue, loading: catalogueLoading } = useOperatorSearchCatalogue(true);
  const [roster, setRoster] = useState<GuideRosterRow[] | null>(null);
  const [query, setQuery] = useState('');
  const [rarity, setRarity] = useState<RarityLevel | 0>(0);
  const [operatorClass, setOperatorClass] = useState('');
  const [editedOnly, setEditedOnly] = useState(false);
  const [shown, setShown] = useState(GRID_BATCH);
  const [recent, setRecent] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [doc, setDoc] = useState<GuideDocument | null>(null);
  const [key, setKey] = useState('');
  const [draft, setDraft] = useState<GuideValue | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedKey, setSavedKey] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [languages, setLanguages] = useState<{ code: string; name: string }[]>([]);
  const [language, setLanguage] = useState('');
  const [overview, setOverview] = useState<GuideOverview | null>(null);
  const [overviewTick, setOverviewTick] = useState(0);
  const [toReview, setToReview] = useState(false);
  const [filling, setFilling] = useState(false);
  // Fill for every guide reloads an open translation; a save inside it does not.
  const [filled, setFilled] = useState(0);
  const preferredKeyRef = useRef('');
  const formId = useId();

  const masteryFields = useMemo(() => doc?.fields.filter(row => row.source.kind === 'mastery') ?? [], [doc]);
  const field = masteryFields.find(row => row.key === key);
  const value = draft ?? field?.value;
  const restoring = !!field?.customized && draft === field.source;
  const dirty = restoring || (!!draft && JSON.stringify(draft) !== JSON.stringify(field?.value));

  useUnsavedChangesGuard(dirty);
  useEffect(() => setRecent(readRecent()), []);

  // The published operator list carries each operator's class. Without it (an older
  // deployment, or the list unavailable) the search catalogue still fills the grid.
  useEffect(() => {
    const controller = new AbortController();
    request('/api/dashboard/operator-guides?view=roster', { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        const rows = await readDashboardJson<GuideRosterRow[]>(response);
        if (response.ok && Array.isArray(rows) && !controller.signal.aborted) setRoster(rows);
      })
      .catch(() => { /* The search catalogue is the fallback. */ });
    return () => controller.abort();
  }, [request]);

  // The site's languages, for translating a guide. None (or no language tables yet): English only.
  useEffect(() => {
    const controller = new AbortController();
    request('/api/dashboard/languages', { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        const answer = await readDashboardJson<LanguagesAnswer>(response);
        if (response.ok && answer?.available && !controller.signal.aborted) setLanguages(answer.languages.map(row => ({ code: row.code, name: row.name })));
      })
      .catch(() => { /* English only. */ });
    return () => controller.abort();
  }, [request]);

  async function pickLanguage(next: string) {
    if (next === language || saving) return;
    if (dirty && !await askDiscard()) return;
    setDraft(null);
    setError('');
    setMessage('');
    setToReview(false);
    setLanguage(next);
  }

  // Every guide's state in the chosen language, for the marks, the filter and the totals.
  useEffect(() => {
    setOverview(null);
    if (!language) return;
    const controller = new AbortController();
    request(`/api/dashboard/guide-text?view=overview&language=${encodeURIComponent(language)}`, { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        const answer = await readDashboardJson<GuideOverview>(response);
        if (response.ok && answer && !controller.signal.aborted) setOverview(answer);
      })
      .catch(() => { /* The faces go without marks. */ });
    return () => controller.abort();
  }, [language, overviewTick, request]);
  const states = useMemo(() => new Map(overview?.available ? overview.operators.map(row => [row.name, row]) : []), [overview]);
  const totals = useMemo(() => [...states.values()].reduce((sum, row) => ({
    lines: sum.lines + row.lines, translated: sum.translated + row.translated, ai: sum.ai + row.ai, reviewed: sum.reviewed + row.reviewed,
  }), { lines: 0, translated: 0, ai: 0, reviewed: 0 }), [states]);
  const languageName = languages.find(row => row.code === language)?.name ?? language;

  async function fillAll() {
    if (filling || !await confirm({ title: TEXT.fillAllTitle(languageName), body: <p>{TEXT.fillAllBody(languageName)}</p>, confirmLabel: 'Fill drafts' })) return;
    setFilling(true);
    try {
      const response = await request('/api/dashboard/guide-text', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ language, action: 'fill' }) });
      const result = await readDashboardJson<{ stored?: number; error?: string }>(response);
      if (!response.ok || !result) throw new Error(dashboardErrorMessage(response, result, TEXT.fillFailed));
      notify({ tone: 'success', title: `Filled ${result.stored ?? 0} AI drafts`, detail: `Every guide · ${languageName}` });
      setOverviewTick(tick => tick + 1);
      setFilled(count => count + 1);
    } catch (err) {
      notify({ tone: 'error', title: TEXT.fillFailed, detail: err instanceof Error ? err.message : '' });
    } finally {
      setFilling(false);
    }
  }

  const rows = useMemo<PickerRow[]>(() => {
    const pending = new Map(catalogue.map(op => [op.name, op.portraitPending]));
    const source: PickerRow[] = roster
      ? roster.map(row => ({ ...row, portraitPending: pending.get(row.name) }))
      : catalogue.map(op => ({ name: op.name, rarity: op.rarity, class: null, portraitPending: op.portraitPending }));
    return source.slice().sort(byNewestRelease);
  }, [roster, catalogue]);
  const classes = useMemo(() => [...new Set(rows.map(row => row.class).filter((value): value is string => Boolean(value)))].sort(), [rows]);
  const filtered = useMemo(() => {
    const aliases = new Map(catalogue.map(op => [op.name, op]));
    const rank = query.trim() ? operatorSearchMatcher(query) : null;
    const waiting = (row: PickerRow) => { const state = states.get(row.name); return !!state && state.reviewed < state.lines; };
    const matched = rows.filter(row => (!rarity || row.rarity === rarity) && (!operatorClass || row.class === operatorClass)
      && (language ? !toReview || waiting(row) : !editedOnly || !!row.edited));
    if (!rank) return matched;
    const scored = matched.map(row => ({ row, score: rank(aliases.get(row.name) ?? { name: row.name }) })).filter(item => Number.isFinite(item.score));
    return scored.sort((a, b) => a.score - b.score || a.row.name.localeCompare(b.row.name)).map(item => item.row);
  }, [rows, catalogue, query, rarity, operatorClass, editedOnly, language, toReview, states]);
  const editedCount = useMemo(() => rows.filter(row => row.edited).length, [rows]);
  const reviewCount = useMemo(() => [...states.values()].filter(state => state.reviewed < state.lines).length, [states]);
  useEffect(() => setShown(GRID_BATCH), [query, rarity, operatorClass, editedOnly, toReview, language]);
  const recentRows = useMemo(() => recent.flatMap(recentName => rows.find(row => row.name === recentName) ?? []), [recent, rows]);
  const rosterLoading = !rows.length && catalogueLoading;

  useEffect(() => {
    if (!name) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await request(`/api/dashboard/operator-guides?operator=${encodeURIComponent(name)}`, {
          signal: controller.signal,
          cache: 'no-store',
        });
        const result = await readDashboardJson<GuideDocument & { error?: string }>(response);
        if (!response.ok || !result || !Array.isArray(result.fields)) {
          throw new Error(dashboardErrorMessage(response, result, TEXT.loadFailed));
        }
        if (controller.signal.aborted) return;
        setDoc(result);
        const preferred = preferredKeyRef.current
          ? result.fields.find(row => row.key === preferredKeyRef.current)
          : undefined;
        const target = preferred ?? result.fields.find(row => row.source.kind === 'mastery');
        setKey(target?.key ?? '');
        preferredKeyRef.current = '';
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err instanceof Error && err.message || TEXT.loadFailed);
        }
      }
    }
    void load();
    return () => controller.abort();
  }, [name, attempt, request]);

  function open(operatorName: string, preserveSelection = false) {
    preferredKeyRef.current = preserveSelection ? key : '';
    setName(operatorName);
    setAttempt(n => n + 1);
    setDoc(null);
    if (!preserveSelection) setKey('');
    setDraft(null);
    setMessage('');
    setError('');
    setSavedKey('');
    setRecent(prev => {
      const next = [operatorName, ...prev.filter(row => row !== operatorName)].slice(0, RECENT_SIZE);
      try { localStorage.setItem(RECENT_KEY, JSON.stringify(next)); } catch { /* Only the shortcut row is lost. */ }
      return next;
    });
  }

  const askDiscard = () => confirm({
    title: 'Discard unpublished edits?',
    body: <p>Your edits to <strong>{field?.title}</strong> have not been published. Discarding them cannot be undone.</p>,
    confirmLabel: 'Discard edits', cancelLabel: 'Keep editing', tone: 'danger',
  });

  async function pickOperator(operatorName: string) {
    if (saving || operatorName === name && doc) return;
    if (dirty && !await askDiscard()) return;
    open(operatorName);
  }

  async function selectField(next: string) {
    if (next === key || saving) return;
    if (dirty && !await askDiscard()) return;
    setKey(next);
    setDraft(null);
    setError('');
    setMessage('');
    setSavedKey('');
  }

  async function publish(next: GuideValue | null) {
    if (!field || !doc || saving) return;
    setSaving(true);
    setMessage('');
    setError('');
    setSavedKey('');
    try {
      const response = await request(`/api/dashboard/operator-guides?operator=${encodeURIComponent(name)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key, revision: field.revision, source: field.source, value: next }),
      });
      const result = await readDashboardJson<GuideField & { refreshed?: boolean; error?: string }>(response);
      if (!response.ok || !result || !('key' in result)) {
        throw new Error(dashboardErrorMessage(response, result, TEXT.publishFailed));
      }
      const fields = doc.fields.map(row => (row.key === key ? { ...row, ...(result as GuideField) } : row));
      setDoc({ ...doc, fields });
      // The picker's mark follows the server's answer: this operator's edited skills now.
      const edited = fields.filter(row => row.customized && row.source.kind === 'mastery').length;
      setRoster(current => current?.map(row => (row.name === doc.name ? { ...row, edited: edited || undefined } : row)) ?? current);
      setDraft(null);
      setSavedKey(key);
      const live = `${publicSiteOrigin(sample)}${operatorHref(name, 'mastery')}`;
      if (result.refreshed) {
        setMessage('Published to the operator page.');
        notify({ tone: 'success', title: `Published to ${doc.name}’s page`, detail: field.title, link: { href: live, label: 'View live' } });
      } else {
        setMessage('Saved. The operator page will update on its next refresh.');
        notify({ tone: 'info', title: `Saved for ${doc.name}`, detail: `${field.title} · the operator page updates on its next refresh.`, link: { href: live, label: 'View operator' } });
      }
    } catch (e) {
      const reason = e instanceof Error ? e.message : TEXT.publishFailed;
      setError(reason);
      notify({ tone: 'error', title: `${doc.name}: not published`, detail: reason });
    } finally {
      setSaving(false);
    }
  }

  // The reader's page lists every skill's recommendations together, so the preview does
  // too: each skill's published value, with the open skill's draft in its place.
  const previewSkills = masteryFields.map(row => {
    const shownValue = row.key === key && value ? value : row.value;
    return { name: row.skill?.name ?? null, icon: row.icon ?? null, recommendation: shownValue.kind === 'mastery' ? shownValue.entries : [] };
  });
  const previewGroups = masteryPriorityGroups(previewSkills, index => previewSkills[index].icon);
  const operator = doc?.operator;
  const pickerRow = rows.find(row => row.name === (doc?.name ?? name));
  const operatorRarity = operator?.rarity ?? pickerRow?.rarity ?? null;
  const classIcon = getClassIconPath(operator?.class);
  const branchIcon = getBranchIconPath(operator?.branch);
  const factionIcon = getFactionIconPath(operator?.faction);

  return (
    <section className={styles.guides} aria-label="Operator guides">
      <aside className={`panel ${styles.picker}`} aria-label="Find an operator">
        <h2 className="section-title">{TEXT.pickerTitle}</h2>
        {languages.length > 0 && <StyledSelect label={TEXT.language} value={language} onChange={value => void pickLanguage(value)}
          options={[{ value: '', label: TEXT.englishGuide }, ...languages.map(row => ({ value: row.code, label: TEXT.translate(row.name) }))]} />}
        {language && <div className={styles.overview} role="status" aria-label={`${languageName} guides`}>
          {!overview ? <p className="sub">{TEXT.overviewLoading}</p>
            : !overview.available ? <p className="notice">{TEXT.overviewMissing}</p>
              : <>
                <p>{TEXT.overview(totals, states.size, languageName)}</p>
                <meter min={0} max={totals.lines || 1} value={totals.reviewed} aria-label={`${languageName} lines reviewed`} />
                <button type="button" className="ghost btn-sm" disabled={filling || totals.translated === totals.lines} onClick={() => void fillAll()}>{TEXT.fillAll}</button>
              </>}
        </div>}
        <SearchInput label={TEXT.search} placeholder={TEXT.searchPlaceholder} value={query} onChange={setQuery} />
        <div className={styles.filters}>
          <div className={styles.chips} role="group" aria-label={TEXT.rarity}>
            {RARITIES.map(level => (
              <button key={level} type="button" className={`filter-chip ${styles.rarityChip}`} aria-pressed={rarity === level} aria-label={`${level}-star`}
                onClick={() => setRarity(rarity === level ? 0 : level)}><Rarity n={level} /></button>
            ))}
          </div>
          {classes.length > 0 && <div className={styles.chips} role="group" aria-label={TEXT.operatorClass}>
            {classes.map(value => (
              <button key={value} type="button" className={`filter-chip ${styles.classChip}`} aria-pressed={operatorClass === value} aria-label={value} data-admin-tip data-tip={value}
                onClick={() => setOperatorClass(operatorClass === value ? '' : value)}>
                <span aria-hidden="true"><OperatorGameIcon src={getClassIconPath(value)!} label={value} size={20} /></span>
              </button>
            ))}
          </div>}
          {language ? <label className="check"><input type="checkbox" checked={toReview} disabled={!reviewCount && !toReview}
            onChange={event => setToReview(event.target.checked)} />{TEXT.toReview(reviewCount)}</label>
            : <label className="check"><input type="checkbox" checked={editedOnly} disabled={!editedCount && !editedOnly}
              onChange={event => setEditedOnly(event.target.checked)} />{TEXT.editedOnly(editedCount)}</label>}
        </div>
        {recentRows.length > 0 && !query && !rarity && !operatorClass && !editedOnly && !toReview && <div className={styles.recent}>
          <span className="label-tag">{TEXT.recent}</span>
          <div className={styles.recentRow}>
            {recentRows.map((row, index) => (
              <span key={row.name} className={styles.faceItem}>
                <button type="button" className={`btn-bare ${styles.recentFace} tier-${row.rarity ?? 1}`} aria-label={`${row.name}, recently opened`} data-admin-tip data-admin-pick data-tip={row.name}
                  aria-describedby={row.edited ? `${formId}-recent-edited-${index}` : undefined}
                  aria-pressed={row.name === name} onClick={() => void pickOperator(row.name)}><Face row={row} size={44} /></button>
                {row.edited ? <EditedMark id={`${formId}-recent-edited-${index}`} count={row.edited} /> : null}
              </span>
            ))}
          </div>
        </div>}
        <div className={styles.gridBox}>
          {rosterLoading ? <div className={styles.grid} aria-hidden="true">{Array.from({ length: 12 }, (_, i) => <Skeleton key={i} height={96} />)}</div>
            : filtered.length ? <ul className={styles.grid} aria-label="Operators">
              {filtered.slice(0, shown).map((row, index) => (
                <li key={row.name} className={styles.faceItem}>
                  <button type="button" className={`btn-bare ${styles.face}`} aria-pressed={row.name === name}
                    aria-describedby={(language ? states.has(row.name) : row.edited) ? `${formId}-edited-${index}` : undefined} onClick={() => void pickOperator(row.name)}>
                    <span className={`${styles.faceArt} tier-${row.rarity ?? 1}`} data-admin-pick><Face row={row} size={64} /></span>
                    <span className={styles.faceName}>{row.name}</span>
                  </button>
                  {/* Beside the button, not in it: the face keeps the operator's name as its own. */}
                  {language ? (states.has(row.name) ? <TranslationMark id={`${formId}-edited-${index}`} row={states.get(row.name)!} /> : null)
                    : row.edited ? <EditedMark id={`${formId}-edited-${index}`} count={row.edited} /> : null}
                </li>
              ))}
            </ul> : <p className="sub" role="status">{TEXT.noMatch}</p>}
          {rosterLoading && <p className="visually-hidden" role="status">{TEXT.loadingRoster}</p>}
          <LoadOnScroll shown={Math.min(shown, filtered.length)} total={filtered.length} onMore={() => setShown(count => count + GRID_BATCH)} />
        </div>
      </aside>

      <div className={styles.workspace}>
        {!name ? <div className="panel"><EmptyState title={TEXT.emptyTitle}
          art={<><OperatorGameIcon essential="M1" label="M1" color size={34} /><OperatorGameIcon essential="M2" label="M2" color size={34} /><OperatorGameIcon essential="M3" label="M3" color size={34} /></>}>{TEXT.emptyBody}</EmptyState></div>
          : <>
            <header className={`panel ${styles.header}`} data-admin-reveal data-rarity={operatorRarity ?? undefined}>
              {factionIcon && <span className={styles.faction} aria-hidden="true"><OperatorGameIcon src={factionIcon} label={operator?.faction ?? ''} size={150} /></span>}
              <span className={`${styles.portrait} tier-${operatorRarity ?? 1}`}>
                {pickerRow ? <Face row={pickerRow} size={96} /> : <Skeleton width={96} height={96} />}
              </span>
              <div className={styles.identity}>
                <h2 className="entity-title entity-title-name">{doc?.name ?? name}</h2>
                <div className={styles.traits}>
                  {operatorRarity ? <Rarity n={operatorRarity as RarityLevel} format="stars" /> : null}
                  {operator?.class && <span className={styles.trait}>{classIcon && <OperatorGameIcon src={classIcon} label={operator.class} size={20} />}{operator.class}</span>}
                  {operator?.branch && <span className={styles.trait}>{branchIcon && <OperatorGameIcon src={branchIcon} label={operator.branch} size={20} />}{operator.branch}</span>}
                  {operator?.faction && <span className={styles.trait}>{operator.faction}</span>}
                </div>
              </div>
              <div className={styles.headerActions}>
                <button className="ghost btn-sm" type="button" onClick={() => onManageVideos(name)}>{TEXT.manageVideos}</button>
                <a className="ghost btn-sm" href={`${publicSiteOrigin(sample)}${operatorHref(name, 'mastery')}`} target="_blank" rel="noopener noreferrer">{TEXT.viewOperator} <ExternalLinkIcon /></a>
              </div>
            </header>

            {!doc ? (error ? <p role="alert" className="notice notice-danger">
              {error}{' '}<button type="button" className="ghost btn-sm" onClick={() => open(name, true)}>Retry</button>
            </p> : <div className={styles.skills} role="status" aria-label="Loading guides…">
              {[0, 1, 2].map(i => <Skeleton key={i} height={84} />)}
            </div>) : !masteryFields.length ? <p className="notice" role="status">{TEXT.noSkills}</p> : language ? (
              <GuideTranslations key={`${doc.name}:${language}:${filled}`} operator={doc.name} language={language}
                languageName={languageName} siteNames={rows.map(row => row.name)} onChanged={() => setOverviewTick(tick => tick + 1)}
                skills={masteryFields.map(row => ({ key: row.key, name: row.skill?.name ?? null, icon: row.icon ?? null, recommendation: row.value.kind === 'mastery' ? row.value.entries : [] }))} />
            ) : <>
              <div className={styles.skills} role="group" aria-label={TEXT.skillPicker}>
                {masteryFields.map((row, index) => {
                  const shownValue = row.key === key && value ? value : row.value;
                  return (
                    <button type="button" key={row.key} className={`btn-bare ${styles.skill}`} data-admin-pick aria-label={row.title} aria-pressed={row.key === key} onClick={() => void selectField(row.key)}>
                      {row.icon ? <ContentImg className={styles.skillIcon} src={row.icon} width={64} height={64} alt="" /> : <span className={styles.skillIcon} />}
                      <span className={styles.skillLabel}>
                        <span className="label-tag">Skill {index + 1}</span>
                        <strong>{row.skill?.name ?? row.title.replace(/^Skill \d+( · )?/, '')}</strong>
                        <span className={styles.skillState}>
                          <RecommendationBadge entries={shownValue.kind === 'mastery' ? shownValue.entries : null} />
                          {row.customized && <StatusPill tone="edited">Edited</StatusPill>}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              {field && value?.kind === 'mastery' && <div className={styles.editor} data-admin-reveal>
                <form id={formId} className={`panel ${styles.form}`} aria-label={field.title}
                  onSubmit={e => { e.preventDefault(); void publish(restoring ? null : value); }}>
                  <div className={styles.formHead}>
                    <h2 className="section-title">{field.title}</h2>
                    {field.customized && !dirty && <button type="button" className="ghost btn-sm" onClick={() => setDraft(field.source)}>{TEXT.loadSource}</button>}
                  </div>
                  {field.skill && <SkillFacts skill={field.skill} />}
                  <fieldset className={styles.fields} disabled={saving}>
                    <legend className="section-title">{TEXT.recommendationsTitle}</legend>
                    <MasteryFields entries={value.entries} change={entries => { setSavedKey(''); setDraft({ kind: 'mastery', entries }); }} />
                  </fieldset>
                  {error && <p role="alert" className="notice notice-danger">
                    {error}{' '}
                    <button type="button" className="ghost btn-sm" onClick={async () => {
                      if (!dirty || await confirm({ title: 'Discard your edits and reload this guide?', body: <p>The guide is loaded again as it is published now. Your unpublished edits are lost.</p>, confirmLabel: 'Discard and reload', tone: 'danger' })) open(name, true);
                    }}>Reload guide</button>
                  </p>}
                  <p className="visually-hidden" role="status">{saving ? 'Publishing…' : dirty ? 'Unpublished edits' : message}</p>
                  <SaveBar dirty={dirty} saving={saving} saved={savedKey === key} subject={field.title} impact="instant"
                    saveLabel={restoring ? TEXT.restore : TEXT.publish} onDiscard={() => { setDraft(null); setError(''); }} />
                </form>

                <aside className={`panel ${styles.preview}`} aria-label={TEXT.previewTitle}>
                  <div className={styles.previewHead}>
                    <span className="label-tag">{TEXT.previewTitle}</span>
                    {dirty && <StatusPill tone="waiting">Unpublished</StatusPill>}
                  </div>
                  {previewGroups.length ? <>
                    <h3 className="label-tag">{TEXT.previewList}</h3>
                    <MasteryPriorityGrid groups={previewGroups} skillNames={previewSkills.map(skill => skill.name)} guideText={ENGLISH_GUIDE} />
                  </> : <p className="sub">{TEXT.previewEmpty}</p>}
                </aside>
              </div>}
            </>}
          </>}
      </div>
    </section>
  );
}
