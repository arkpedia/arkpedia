import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import { translatedShare, translationValue, LANGUAGE_STATUSES, type ImportAs, type LanguageDetail, type LanguageProgress, type LanguageRow,
  type LanguageStatus, type LanguageSummary, type LanguagesAnswer, type Refusal, type TextState } from '@/lib/i18n/languageModel';
import { KNOWN_LANGUAGES, LANGUAGE_CODE, STARTER_LANGUAGES } from '@/lib/i18n/languages';
import { termProblems } from '@/lib/i18n/gameTermCheck';
import { translationProblem } from '@/lib/i18n/siteText';
import { downloadBlob } from '@/lib/ui/downloadBlob';
import { dashboardErrorMessage, publicSiteOrigin, readDashboardJson, useDashboardRequest, useUnsavedChangesGuard } from './DashboardRequest';
import { ADMIN_ICON, EmptyState, IconAction, SaveBar, Skeleton, StatusPill, type PillTone } from './admin/AdminKit';
import { useAdminNotify } from './admin/AdminNotifications';
import { useConfirm } from './admin/ConfirmDialog';
import styles from './SiteLanguages.module.css';

const API = '/api/dashboard/languages';
const ROW_BATCH = 40;
const SAVE_BATCH = 400;
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
const percent = (share: number) => `${share > 0 && share < 0.01 ? '<1' : share < 1 && share > 0.99 ? 99 : Math.round(share * 100)}%`;

const TEXT = {
  heading: 'Languages',
  intro: 'The languages the site’s own text can be read in. Add one, fill it in, check it, then make it live. English is the source and is always there.',
  add: 'Add language',
  loading: 'Loading the languages…',
  loadFailed: 'The languages could not be loaded.',
  retry: 'Try again',
  notReady: 'The language tables are not in this database yet',
  notReadyBody: 'Account migration 0043 creates them. Until it has run here, nothing in this view can be saved and readers see English.',
  none: 'No languages yet',
  noneBody: 'Add the first one. Six start with an AI translation of every string, each marked as not checked, so you can review instead of typing.',
  list: 'Languages',
  status: { hidden: 'Hidden', preview: 'Preview', live: 'Live' } satisfies Record<LanguageStatus, string>,
  statusHelp: {
    hidden: 'Only Admin sees it. Readers are not offered it and the preview link does not open.',
    preview: 'Not offered to readers. Anyone with the preview link can read the site in it.',
    live: 'Every reader can choose it in Settings.',
  } satisfies Record<LanguageStatus, string>,
  statusGroup: 'Who can read it',
  translated: (share: string) => `${share} translated`,
  checked: (share: string) => `${share} checked`,
  state: { missing: 'Missing', outdated: 'Outdated', unchecked: 'To check', reviewed: 'Checked' } satisfies Record<TextState, string>,
  all: 'All',
  progressLabel: (progress: LanguageProgress) => `${progress.reviewed} checked, ${progress.unchecked} to check, ${progress.outdated} outdated and ${progress.missing} missing, of ${progress.total}`,
  sections: 'By part of the site',
  everySection: 'Every part',
  openPreview: 'Open the site in this language',
  openSite: 'Open site',
  previewHidden: 'A hidden language does not open on the site. Set it to Preview first.',
  rename: 'Edit names',
  earlier: 'Move earlier in the reader’s list',
  later: 'Move later in the reader’s list',
  remove: 'Remove language',
  removeTitle: (name: string) => `Remove ${name}?`,
  removeBody: (count: number) => `This deletes the language and ${plural(count, 'translation', 'translations')} stored for it. A reader who chose it reads English again. It cannot be undone; export the translations first if you may want them back.`,
  removeConfirm: 'Remove language',
  removed: (name: string) => `${name} removed`,
  notRemoved: (name: string) => `${name} not removed`,
  goLiveTitle: (name: string) => `Make ${name} live?`,
  goLiveBody: (progress: LanguageProgress) => [
    'Every reader will be offered it in Settings at once.',
    progress.unchecked ? `${plural(progress.unchecked, 'string is', 'strings are')} translated but not checked by a person; readers will see ${progress.unchecked === 1 ? 'it' : 'them'} as it stands.` : '',
    progress.missing + progress.outdated ? `${plural(progress.missing + progress.outdated, 'string is', 'strings are')} missing or outdated and will show in English.` : '',
  ].filter(Boolean).join(' '),
  goLiveConfirm: 'Make live',
  statusSaved: (name: string, status: LanguageStatus) => `${name} is now ${TEXT.status[status].toLowerCase()}`,
  statusDetail: { hidden: 'Readers who chose it read English again.', preview: 'Open it with the preview link.', live: 'Readers can choose it in Settings.' } satisfies Record<LanguageStatus, string>,
  notSaved: (name: string) => `${name} not saved`,
  viewLive: 'Open the site',
  search: 'Search the text',
  searchPlaceholder: 'English, translation or key',
  filter: 'Show',
  exportMissing: (count: number) => `Export untranslated (${count})`,
  exportMissingTip: 'A file of the English that is missing or outdated, to translate and import back.',
  exportAll: 'Export translations',
  exportAllTip: 'A file of every translation stored now.',
  importOpen: 'Import…',
  fill: 'Fill from the AI translation',
  fillTip: 'Adds the AI translation shipped with the app for every string that is missing or outdated, unchecked. Translations that stand are left as they are.',
  filling: 'Filling…',
  filled: (count: number, name: string) => `${plural(count, 'translation', 'translations')} added from the AI translation · ${name}`,
  filledNone: (name: string) => `The AI translation has nothing new for ${name}`,
  filledDetail: 'Each one is waiting to be checked.',
  fillFailed: 'Not filled',
  checkShown: (count: number) => `Tick all shown as checked (${count})`,
  listChanged: 'Some rows changed state since the list was drawn.',
  refreshList: 'Update the list',
  english: 'English',
  translation: (name: string) => `${name} translation`,
  translationFor: (key: string) => `Translation of ${key}`,
  checkedBox: 'Checked',
  checkedFor: (key: string) => `${key} is checked`,
  origin: { ai: 'AI', manual: 'By hand' },
  unsaved: 'Unsaved',
  outdatedNote: 'The English changed after this was translated. Readers see the English until it is checked again.',
  missingNote: 'Readers see the English.',
  terms: 'Game terms',
  termsHelp: 'Translations that name a game term with another word than the game’s own. A note, not an error: a sentence may leave the word out.',
  termNote: (en: string, forms: readonly string[]) => (forms.length === 1 && en.includes(forms[0])
    ? `Keep “${forms[0]}” in English, as the game writes it.`
    : `“${en}” is ${forms.map(form => `“${form}”`).join(' or ')} in the game.`),
  noRows: 'No text matches.',
  rowsShown: (shown: number, total: number) => `${shown} of ${total} shown`,
  save: 'Save translations',
  saving: 'Saving…',
  saved: 'Saved',
  dirty: 'Unsaved changes',
  idle: 'No unsaved changes',
  discard: 'Discard changes',
  subject: (count: number, name: string) => (count ? `${plural(count, 'string', 'strings')} · ${name}` : name),
  fixFirst: (count: number) => `${plural(count, 'translation does', 'translations do')} not fit the English. Fix the marked ${count === 1 ? 'row' : 'rows'} before saving.`,
  savedNotice: (count: number, name: string) => `${plural(count, 'translation', 'translations')} saved · ${name}`,
  savedDetail: (status: LanguageStatus) => (status === 'live' ? 'Readers get them on their next page.' : status === 'preview' ? 'Visible through the preview link.' : 'Not visible to readers while the language is hidden.'),
  saveFailed: 'The translations could not be saved.',
  switchTitle: 'Discard unsaved translations?',
  switchBody: 'The changes typed here have not been saved. Opening another language discards them.',
  switchConfirm: 'Discard changes',
  keep: 'Keep editing',
  coverage: 'What a language can reach',
  coverageBody: (messages: number, inline: number) => `${messages} strings are on the text layer, so a language can replace them: the header, the menus and search. About ${inline.toLocaleString('en')} more are still written into the pages themselves and stay English in every language until they are moved over, part by part.`,
  coverageBar: (share: string) => `${share} of the site’s text can be translated`,
  coverageRest: 'of the site’s text can be translated today',
  translatedWord: 'translated',
  checkedWord: 'checked',
  coverageWhere: 'Where the rest is',
  addTitle: 'Add a language',
  addWhich: 'Language',
  addOther: 'Another language…',
  addCode: 'Code',
  addCodeHelp: 'Like ja, pt-BR or zh-TW.',
  addName: 'Name in English',
  addNative: 'Its own name',
  addNativeHelp: 'What readers see in Settings.',
  addStarter: (count: number) => `Start from the bundled AI translation (${plural(count, 'string', 'strings')}, all marked as not checked)`,
  addNoStarter: 'There is no bundled translation for this language. It starts empty: export the English, translate it, then import the file.',
  addHidden: 'It starts hidden. Readers see nothing until you set it to Preview or Live.',
  addConfirm: 'Add language',
  adding: 'Adding…',
  added: (name: string) => `${name} added`,
  addedDetail: (progress: LanguageProgress) => (progress.unchecked ? `${plural(progress.unchecked, 'string', 'strings')} filled in by AI, none checked yet.` : 'It starts empty and hidden.'),
  notAdded: 'Language not added',
  addInvalid: 'Check the code and both names.',
  cancel: 'Cancel',
  renameTitle: (name: string) => `Edit ${name}’s names`,
  renameSave: 'Save names',
  renamed: (name: string) => `${name}’s names saved`,
  importTitle: (name: string) => `Import ${name} translations`,
  importHelp: 'A JSON file shaped like the export: each message’s key with its translation. Keys the site does not know and translations that drop a {placeholder} are refused, and the rest go in.',
  importFile: 'File',
  importPaste: 'Or paste the JSON',
  importAs: 'File these as',
  importAi: 'AI text, still to check. Fills what is missing or outdated and never replaces a translation that stands.',
  importReviewed: 'Checked by a person. Replaces whatever is stored.',
  importConfirm: 'Import',
  importing: 'Importing…',
  importBad: 'That is not JSON of keys and translations.',
  imported: (count: number, name: string) => `${plural(count, 'translation', 'translations')} imported · ${name}`,
  importDetail: (kept: number, refused: number) => [kept ? `${kept} left as they were` : '', refused ? `${refused} refused` : ''].filter(Boolean).join(' · '),
  importFailed: 'Import failed',
  refusedTitle: (count: number) => `${plural(count, 'entry was', 'entries were')} not imported`,
  dismiss: 'Dismiss',
} as const;

const STATE_TONE: Record<TextState, PillTone> = { missing: 'muted', outdated: 'danger', unchecked: 'waiting', reviewed: 'live' };
const STATUS_TONE: Record<LanguageStatus, PillTone> = { hidden: 'muted', preview: 'waiting', live: 'live' };
const BAR_ORDER: readonly TextState[] = ['reviewed', 'unchecked', 'outdated', 'missing'];
const FILTERS: readonly (TextState | 'all')[] = ['all', 'missing', 'outdated', 'unchecked', 'reviewed'];

/** How far a language has come, as one bar: checked, to check, outdated, and what is missing left empty. */
function ProgressBar({ progress, slim = false }: { progress: LanguageProgress; slim?: boolean }) {
  return <span className={styles.bar} data-slim={slim || undefined} role="img" aria-label={TEXT.progressLabel(progress)}>
    {BAR_ORDER.filter(state => state !== 'missing').map(state => (
      <span key={state} data-state={state} style={{ width: `${progress.total ? (progress[state] / progress.total) * 100 : 0}%` }} />
    ))}
  </span>;
}

function partLabel({ label, progress, value }: { label: string; progress: LanguageProgress; value: string }) {
  return <span className={styles.section}>
    <span>{label}</span>
    <span className={styles.sectionCount}>{progress.reviewed + progress.unchecked} / {progress.total}</span>
    {value && <ProgressBar progress={progress} slim />}
  </span>;
}

/** English with its `{placeholders}` set apart, since a translation must keep each one. */
function English({ text }: { text: string }) {
  const parts = text.split(/(\{[A-Za-z][A-Za-z0-9]*\})/);
  return <>{parts.map((part, index) => (index % 2 ? <code key={index} className={styles.placeholder}>{part}</code> : part))}</>;
}

interface Draft { value: string; reviewed: boolean }
const baseline = (row: LanguageRow): Draft => ({ value: row.value ?? '', reviewed: row.state === 'reviewed' });
type DetailAnswer = LanguageDetail & { stored?: number; refused?: Refusal[]; kept?: number; error?: string };

export default function SiteLanguages({ active = true, sample = false }: { active?: boolean; sample?: boolean }) {
  const request = useDashboardRequest();
  const notify = useAdminNotify();
  const confirm = useConfirm();
  const formId = useId();
  const [answer, setAnswer] = useState<LanguagesAnswer | null>(null);
  const [loadError, setLoadError] = useState('');
  const [code, setCode] = useState<string | null>(null);
  const [detail, setDetail] = useState<LanguageDetail | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [filter, setFilter] = useState<TextState | 'all'>('all');
  const [termsOnly, setTermsOnly] = useState(false);
  const [feature, setFeature] = useState('');
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(ROW_BATCH);
  /** The state each row was in when the list was last drawn: a row ticked as checked stays
   *  in a "To check" list until the editor asks for the list again, so nothing slides away
   *  under the cursor and the page keeps its length. */
  const [basis, setBasis] = useState<Record<string, TextState>>({});
  const [busy, setBusy] = useState<'load' | 'save' | 'language' | 'fill' | null>(null);
  const [saved, setSaved] = useState(false);
  const [message, setMessage] = useState('');
  const [refused, setRefused] = useState<Refusal[]>([]);
  const [dialog, setDialog] = useState<'add' | 'rename' | 'import' | null>(null);
  const opened = useRef<string | null>(null);

  const post = useCallback(async <T,>(body: Record<string, unknown>): Promise<{ ok: boolean; data: T | null; error: string }> => {
    const response = await request(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await readDashboardJson<T & { error?: string }>(response);
    return { ok: response.ok, data, error: response.ok ? '' : dashboardErrorMessage(response, data, TEXT.saveFailed) };
  }, [request]);

  const loadList = useCallback(async (signal?: AbortSignal) => {
    const response = await request(API, { cache: 'no-store', signal });
    const body = await readDashboardJson<LanguagesAnswer & { error?: string }>(response);
    if (!response.ok || !body || !Array.isArray(body.languages)) throw new Error(dashboardErrorMessage(response, body, TEXT.loadFailed));
    return body;
  }, [request]);

  const reload = useCallback((signal?: AbortSignal) => {
    setLoadError('');
    return loadList(signal).then(body => {
      if (signal?.aborted) return;
      setAnswer(body);
      setCode(current => (current && body.languages.some(language => language.code === current) ? current : body.languages[0]?.code ?? null));
    }).catch(error => { if (!signal?.aborted) setLoadError(error instanceof Error && error.message || TEXT.loadFailed); });
  }, [loadList]);

  useEffect(() => {
    const controller = new AbortController();
    void reload(controller.signal);
    return () => controller.abort();
  }, [reload]);

  /** Puts a language's fresh state into the list and, when it is the open one, the editor. */
  const adopt = useCallback((next: LanguageDetail, redraw: boolean) => {
    setAnswer(current => current && { ...current,
      languages: [...current.languages.filter(language => language.code !== next.language.code), next.language].sort((a, b) => a.position - b.position || a.code.localeCompare(b.code)) });
    setDetail(next);
    if (redraw) setBasis(Object.fromEntries(next.rows.map(row => [row.key, row.state])));
  }, []);

  // Open the chosen language's text.
  useEffect(() => {
    if (!code) { setDetail(null); opened.current = null; return; }
    if (opened.current === code) return;
    opened.current = code;
    const controller = new AbortController();
    setBusy('load');
    setDetail(null);
    setDrafts({});
    setRefused([]);
    setMessage('');
    setSaved(false);
    request(`${API}?language=${encodeURIComponent(code)}`, { cache: 'no-store', signal: controller.signal })
      .then(async response => {
        const body = await readDashboardJson<DetailAnswer>(response);
        if (controller.signal.aborted) return;
        if (!response.ok || !body?.rows) throw new Error(dashboardErrorMessage(response, body, TEXT.loadFailed));
        adopt(body, true);
        setFilter('all'); setTermsOnly(false); setFeature(''); setQuery(''); setShown(ROW_BATCH);
      })
      .catch(error => { if (!controller.signal.aborted) { setMessage(error instanceof Error && error.message || TEXT.loadFailed); opened.current = null; } })
      .finally(() => { if (!controller.signal.aborted) setBusy(null); });
    return () => { controller.abort(); if (opened.current === code) opened.current = null; };
  }, [code, request, adopt]);

  const rows = useMemo(() => detail?.rows ?? [], [detail]);
  const byKey = useMemo(() => new Map(rows.map(row => [row.key, row])), [rows]);
  const draftOf = (row: LanguageRow): Draft => drafts[row.key] ?? baseline(row);
  const problems = useMemo(() => {
    const found: Record<string, string> = {};
    for (const [key, draft] of Object.entries(drafts)) {
      const row = byKey.get(key);
      const problem = row && draft.value.trim() ? translationProblem(row.english, translationValue(row.english, draft.value)) : null;
      if (problem) found[key] = problem;
    }
    return found;
  }, [drafts, byKey]);
  /* The game terms each translation names with another word (the glossary the API sends for
     this language): the stored text once per language, then whatever is being edited. */
  const glossary = detail?.glossary ?? null;
  const storedTermNotes = useMemo(() => {
    const found: Record<string, string> = {};
    if (!glossary) return found;
    for (const row of rows) {
      const terms = row.value ? termProblems(row.english, row.value, detail!.language.code, glossary, 'site', {}) : [];
      if (terms.length) found[row.key] = terms.map(term => TEXT.termNote(term.en, term.expected)).join(' ');
    }
    return found;
  }, [rows, glossary, detail]);
  const termNotes = useMemo(() => {
    if (!glossary) return storedTermNotes;
    const found = { ...storedTermNotes };
    for (const [key, draft] of Object.entries(drafts)) {
      const row = byKey.get(key);
      delete found[key];
      const terms = row && draft.value.trim() ? termProblems(row.english, draft.value, detail!.language.code, glossary, 'site', {}) : [];
      if (terms.length) found[key] = terms.map(term => TEXT.termNote(term.en, term.expected)).join(' ');
    }
    return found;
  }, [storedTermNotes, drafts, byKey, glossary, detail]);
  const termNoteCount = Object.keys(termNotes).length;
  const dirtyCount = Object.keys(drafts).length;
  const problemCount = Object.keys(problems).length;
  const hasChanges = dirtyCount > 0;
  useUnsavedChangesGuard(hasChanges);

  // The first edit brings Save up from the end of the form. Watch only the focused
  // translation and the bar while editing, so ordinary typing never moves the page.
  useEffect(() => {
    if (!active || !hasChanges) return;
    const editor = document.getElementById(formId);
    const bar = editor?.querySelector('[data-admin-save-bar]');
    if (!editor || !bar) return;
    const observer = new ResizeObserver(() => {
      const field = document.activeElement;
      if (!(field instanceof HTMLTextAreaElement) || field.form !== editor) return;
      const covered = field.getBoundingClientRect().bottom - bar.getBoundingClientRect().top;
      if (covered > 0) window.scrollBy({ top: covered + 8, behavior: 'instant' });
    });
    const followFocus = () => {
      observer.disconnect();
      const field = document.activeElement;
      if (field instanceof HTMLTextAreaElement && field.form === editor) {
        observer.observe(field);
        observer.observe(bar);
      }
    };
    followFocus();
    editor.addEventListener('focusin', followFocus);
    return () => { observer.disconnect(); editor.removeEventListener('focusin', followFocus); };
  }, [active, hasChanges, formId]);

  // Bulk review can tick a whole language pack. Copy the draft map only once per action.
  function edit(targets: readonly LanguageRow[], next: Partial<Draft>) {
    setSaved(false);
    setDrafts(current => {
      const updated = { ...current };
      for (const row of targets) {
        const before = baseline(row);
        const draft = { ...(current[row.key] ?? before), ...next };
        if (!draft.value.trim()) draft.reviewed = false;
        if (draft.value === before.value && draft.reviewed === before.reviewed) delete updated[row.key];
        else updated[row.key] = draft;
      }
      return updated;
    });
  }

  const needle = query.trim().toLowerCase();
  // The chip lists what had a note when it was pressed: fixing a word does not hide the row.
  const [termBasis, setTermBasis] = useState<ReadonlySet<string>>(new Set());
  const listed = useMemo(() => rows.filter(row => (filter === 'all' || (basis[row.key] ?? row.state) === filter)
    && (!termsOnly || termBasis.has(row.key))
    && (!feature || row.feature === feature)
    && (!needle || row.english.toLowerCase().includes(needle) || row.key.toLowerCase().includes(needle) || (row.value ?? '').toLowerCase().includes(needle))),
  [rows, basis, filter, termsOnly, termBasis, feature, needle]);
  const stale = filter !== 'all' && listed.some(row => basis[row.key] !== undefined && basis[row.key] !== row.state);
  const redraw = () => { setBasis(Object.fromEntries(rows.map(row => [row.key, row.state]))); setTermBasis(new Set(Object.keys(termNotes))); setShown(ROW_BATCH); };
  const pick = (run: () => void) => { run(); redraw(); };

  const language = detail?.language ?? answer?.languages.find(row => row.code === code) ?? null;
  const index = answer && language ? answer.languages.findIndex(row => row.code === language.code) : -1;
  const tickable = listed.filter(row => { const draft = draftOf(row); return !draft.reviewed && !!draft.value.trim() && !problems[row.key]; });

  async function choose(next: string) {
    if (next === code) return;
    if (dirtyCount && !await confirm({ title: TEXT.switchTitle, body: <p>{TEXT.switchBody}</p>, confirmLabel: TEXT.switchConfirm, cancelLabel: TEXT.keep, tone: 'danger' })) return;
    setCode(next);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!language || !dirtyCount || problemCount || busy) return;
    setBusy('save');
    setMessage('');
    const edits = Object.entries(drafts).map(([key, draft]) => ({ key, value: translationValue(byKey.get(key)?.english, draft.value) || null, reviewed: draft.reviewed }));
    try {
      let last: DetailAnswer | null = null;
      for (let at = 0; at < edits.length; at += SAVE_BATCH) {
        const result = await post<DetailAnswer>({ action: 'save', code: language.code, edits: edits.slice(at, at + SAVE_BATCH) });
        if (!result.ok || !result.data?.rows) throw new Error(result.error || TEXT.saveFailed);
        last = result.data;
      }
      if (last) adopt(last, false);
      setDrafts({});
      setSaved(true);
      notify({ tone: 'success', title: TEXT.savedNotice(edits.length, language.name), detail: TEXT.savedDetail(language.status) });
    } catch (error) {
      const reason = error instanceof Error && error.message || TEXT.saveFailed;
      setMessage(reason);
      notify({ tone: 'error', title: TEXT.notSaved(language.name), detail: reason });
    } finally { setBusy(null); }
  }

  /** A change to the language itself, announced from the server's answer. */
  async function update(change: Partial<Pick<LanguageSummary, 'status' | 'name' | 'nativeName' | 'position'>>, target: LanguageSummary = language!): Promise<boolean> {
    const { progress: _progress, ...stored } = target;
    const result = await post<DetailAnswer>({ action: 'update', language: { ...stored, ...change } });
    if (!result.ok || !result.data?.language) {
      notify({ tone: 'error', title: TEXT.notSaved(target.name), detail: result.error });
      setMessage(result.error);
      return false;
    }
    if (target.code === code) adopt(result.data, false);
    else setAnswer(current => current && { ...current, languages: current.languages.map(row => (row.code === target.code ? result.data!.language : row)).sort((a, b) => a.position - b.position || a.code.localeCompare(b.code)) });
    return true;
  }

  /** Lays the shipped AI translation under what this language still lacks, in one action:
   *  what an editor does after the site's text grew, instead of an export and an import. */
  async function fill() {
    if (!language || busy) return;
    setBusy('fill');
    setMessage('');
    try {
      const result = await post<DetailAnswer>({ action: 'fill', code: language.code });
      if (!result.ok || !result.data?.rows) { notify({ tone: 'error', title: TEXT.fillFailed, detail: result.error }); setMessage(result.error); return; }
      const stored = result.data.stored ?? 0;
      // Filled rows are text the list did not have: keep the editor's unsaved typing elsewhere.
      adopt(result.data, true);
      setRefused(result.data.refused ?? []);
      notify(stored ? { tone: 'success', title: TEXT.filled(stored, language.name), detail: TEXT.filledDetail }
        : { tone: 'info', title: TEXT.filledNone(language.name) });
    } finally { setBusy(null); }
  }

  async function setStatus(status: LanguageStatus) {
    if (!language || language.status === status || busy) return;
    if (status === 'live' && !await confirm({ title: TEXT.goLiveTitle(language.name), body: <p>{TEXT.goLiveBody(language.progress)}</p>, confirmLabel: TEXT.goLiveConfirm })) return;
    setBusy('language');
    setMessage('');
    try {
      if (await update({ status })) {
        notify({ tone: 'success', title: TEXT.statusSaved(language.name, status), detail: TEXT.statusDetail[status],
          link: status === 'hidden' ? undefined : { href: previewHref(language.code), label: TEXT.viewLive } });
      }
    } finally { setBusy(null); }
  }

  async function move(by: -1 | 1) {
    const other = answer?.languages[index + by];
    if (!language || !other || busy) return;
    setBusy('language');
    try {
      // Two rows trade places; if the second write fails the list is read again as it stands.
      if (await update({ position: other.position }) && !await update({ position: language.position }, other)) await reload();
    } finally { setBusy(null); }
  }

  async function remove() {
    if (!language || busy) return;
    const count = language.progress.total - language.progress.missing;
    if (!await confirm({ title: TEXT.removeTitle(language.name), body: <p>{TEXT.removeBody(count)}</p>, confirmLabel: TEXT.removeConfirm, tone: 'danger' })) return;
    setBusy('language');
    try {
      const result = await post<{ removed?: string }>({ action: 'remove', code: language.code, revision: language.revision });
      if (!result.ok) { notify({ tone: 'error', title: TEXT.notRemoved(language.name), detail: result.error }); setMessage(result.error); return; }
      notify({ tone: 'success', title: TEXT.removed(language.name) });
      setDrafts({});
      const rest = answer!.languages.filter(row => row.code !== language.code);
      setAnswer({ ...answer!, languages: rest });
      setCode(rest[0]?.code ?? null);
    } finally { setBusy(null); }
  }

  const previewHref = (lang: string) => `${sample ? '' : publicSiteOrigin()}/?lang=${encodeURIComponent(lang)}`;

  function exportFile(kind: 'missing' | 'all') {
    if (!language) return;
    const entries = kind === 'missing'
      ? rows.filter(row => row.state === 'missing' || row.state === 'outdated').map(row => [row.key, row.english])
      : rows.filter(row => row.value !== null).map(row => [row.key, row.value]);
    downloadBlob(new Blob([`${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`], { type: 'application/json' }),
      `arkpedia-${language.code}-${kind === 'missing' ? 'to-translate' : 'translations'}.json`);
  }

  if (loadError) return <section className={styles.root} aria-label={TEXT.heading}>
    <div className={`panel ${styles.card}`}><p role="alert">{loadError}</p><div><button type="button" className="btn btn-sm" onClick={() => void reload()}>{TEXT.retry}</button></div></div>
  </section>;

  const untranslated = rows.filter(row => row.state === 'missing' || row.state === 'outdated').length;
  // Offered while the shipped AI translation would add or replace something: a pack may lag the
  // English, so text it does not have yet stays missing after a fill.
  const fillable = (detail?.aiFill ?? 0) > 0;
  const coverage = answer ? answer.messages / Math.max(1, answer.messages + answer.inline) : 0;

  return <section className={styles.root} aria-label={TEXT.heading} data-active={active || undefined}>
    <div className={`panel ${styles.card}`}>
      <div className={styles.head}>
        <div>
          <h2 className="section-title">{TEXT.heading}</h2>
          <p className="sub">{TEXT.intro}</p>
        </div>
        <div className={styles.actions}>
          {!sample && !!answer?.languages.length && <a className="primary btn-sm" href={'/dashboard/translations' + (code ? '?language=' + encodeURIComponent(code) : '')}>Review translations</a>}
          <button type="button" className="ghost btn-sm" disabled={!answer?.available || !!busy} onClick={() => setDialog('add')}>{TEXT.add}</button>
        </div>
      </div>
      {!answer ? <>
        <p role="status" className="visually-hidden">{TEXT.loading}</p>
        <div className={styles.languages}>{[0, 1, 2].map(row => <Skeleton key={row} height={104} />)}</div>
      </> : !answer.available ? <EmptyState title={TEXT.notReady}>{TEXT.notReadyBody}</EmptyState>
        : !answer.languages.length ? <EmptyState title={TEXT.none}>{TEXT.noneBody}</EmptyState>
          : <ul className={styles.languages} aria-label={TEXT.list}>
            {answer.languages.map(row => (
              <li key={row.code}>
                <button type="button" className={`btn-bare ${styles.language}`} data-admin-pick aria-pressed={row.code === code} onClick={() => void choose(row.code)}>
                  <span className={styles.languageTop}>
                    <strong lang={row.code}>{row.nativeName}</strong>
                    <StatusPill tone={STATUS_TONE[row.status]}>{TEXT.status[row.status]}</StatusPill>
                  </span>
                  <span className={styles.languageName}>{row.name} <code>{row.code}</code></span>
                  <ProgressBar progress={row.progress} />
                  <span className={styles.languageNumbers}>
                    <span>{TEXT.translated(percent(translatedShare(row.progress)))}</span>
                    <span>{TEXT.checked(percent(row.progress.total ? row.progress.reviewed / row.progress.total : 0))}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>}
    </div>

    {answer?.available && language && <div className={`panel ${styles.card}`} data-language={language.code}>
      <div className={styles.head}>
        <div className={styles.title} data-admin-reveal key={language.code}>
          <h2 className="entity-title"><span className={styles.native} lang={language.code}>{language.nativeName}</span></h2>
          <span className="sub">{language.name} <code>{language.code}</code></span>
        </div>
        <div className={styles.actions}>
          {language.status === 'hidden'
            ? <span className={`ghost btn-sm ${styles.previewOff}`} aria-disabled="true" title={TEXT.previewHidden}>{TEXT.openSite} <ExternalLinkIcon /></span>
            : <a className="ghost btn-sm" aria-label={TEXT.openPreview} href={previewHref(language.code)} target="_blank" rel="noreferrer">{TEXT.openSite} <ExternalLinkIcon /></a>}
          <div className={styles.order}>
            <IconAction label={TEXT.rename} icon={ADMIN_ICON.edit} disabled={!!busy} onClick={() => setDialog('rename')} />
            <IconAction label={TEXT.earlier} tip="Move earlier" icon={ADMIN_ICON.earlier} disabled={!!busy || index <= 0} onClick={() => void move(-1)} />
            <IconAction label={TEXT.later} tip="Move later" icon={ADMIN_ICON.later} disabled={!!busy || index < 0 || index >= (answer.languages.length - 1)} onClick={() => void move(1)} />
            <IconAction edge danger label={TEXT.remove} icon={ADMIN_ICON.remove} disabled={!!busy} onClick={() => void remove()} />
          </div>
        </div>
      </div>

      <div className={styles.statusRow}>
        <div className={styles.chips} role="radiogroup" aria-label={TEXT.statusGroup}>
          {LANGUAGE_STATUSES.map(status => (
            <button key={status} type="button" role="radio" className="filter-chip" data-status={status} aria-checked={language.status === status}
              disabled={!!busy} onClick={() => void setStatus(status)}>{TEXT.status[status]}</button>
          ))}
        </div>
        <p className="sub" role="status">{TEXT.statusHelp[language.status]}</p>
      </div>

      <div className={styles.progress}>
        <div className={styles.big}>
          <span><strong>{percent(translatedShare(language.progress))}</strong> <span className="sub">{TEXT.translatedWord}</span></span>
          <span><strong data-tone="done">{percent(language.progress.total ? language.progress.reviewed / language.progress.total : 0)}</strong> <span className="sub">{TEXT.checkedWord}</span></span>
        </div>
        <ProgressBar progress={language.progress} />
        <StyledSelect label={TEXT.sections} className={styles.parts} value={feature} onChange={value => pick(() => setFeature(value))}
          options={[{ value: '', label: TEXT.everySection, progress: language.progress }, ...answer.features.flatMap(row => {
            const progress = language.progress.byFeature[row.feature];
            return progress ? [{ value: row.feature, label: row.title, progress }] : [];
          })]}
          renderOption={partLabel} renderValue={partLabel} />
      </div>

      <form id={formId} className={styles.editor} aria-label={TEXT.translation(language.name)} onSubmit={save}>
        <div className={styles.toolbar}>
          <div className={styles.chips} role="group" aria-label={TEXT.filter}>
            {FILTERS.map(state => {
              const count = state === 'all' ? language.progress.total : language.progress[state];
              return <button key={state} type="button" className={`filter-chip ${styles.stateChip}`} data-state={state} aria-pressed={filter === state}
                onClick={() => pick(() => setFilter(state))}>
                {state !== 'all' && <span className={styles.swatch} data-state={state} aria-hidden="true" />}
                {state === 'all' ? TEXT.all : TEXT.state[state]} <span className={styles.count}>{count}</span>
              </button>;
            })}
            {glossary && <button type="button" className={`filter-chip ${styles.stateChip}`} data-terms aria-pressed={termsOnly} title={TEXT.termsHelp}
              onClick={() => pick(() => setTermsOnly(on => !on))}>
              <span className={styles.swatch} data-terms aria-hidden="true" />{TEXT.terms} <span className={styles.count}>{termNoteCount}</span>
            </button>}
          </div>
          <SearchInput label={TEXT.search} placeholder={TEXT.searchPlaceholder} value={query} onChange={value => pick(() => setQuery(value))} className={styles.search} />
        </div>
        <div className={styles.tools}>
          <button type="button" className="btn btn-sm" disabled={!tickable.length || !!busy} onClick={() => edit(tickable, { reviewed: true })}>{TEXT.checkShown(tickable.length)}</button>
          <span className={styles.spacer} />
          <button type="button" className="ghost btn-sm" title={TEXT.exportMissingTip} disabled={!untranslated} onClick={() => exportFile('missing')}>{TEXT.exportMissing(untranslated)}</button>
          <button type="button" className="ghost btn-sm" title={TEXT.exportAllTip} disabled={untranslated === rows.length} onClick={() => exportFile('all')}>{TEXT.exportAll}</button>
          {fillable && <button type="button" className="btn btn-sm" title={TEXT.fillTip} disabled={!!busy || !detail} onClick={fill}>{busy === 'fill' ? TEXT.filling : TEXT.fill}</button>}
          <button type="button" className="btn btn-sm" disabled={!!busy || !detail} onClick={() => setDialog('import')}>{TEXT.importOpen}</button>
        </div>
        {refused.length > 0 && <div className={styles.refused} role="alert">
          <div className={styles.refusedHead}><strong>{TEXT.refusedTitle(refused.length)}</strong>
            <button type="button" className="ghost btn-sm" onClick={() => setRefused([])}>{TEXT.dismiss}</button></div>
          <ul>{refused.slice(0, 20).map(row => <li key={row.key}><code>{row.key}</code> {row.problem}</li>)}</ul>
        </div>}
        {stale && <p className={styles.stale} role="status">{TEXT.listChanged} <button type="button" className="ghost btn-sm" onClick={redraw}>{TEXT.refreshList}</button></p>}

        {busy === 'load' || !detail ? <div className={styles.rows} aria-hidden="true">{[0, 1, 2, 3, 4].map(row => <Skeleton key={row} height={84} />)}</div>
          : listed.length ? <>
            <div className={styles.columns} aria-hidden="true"><span>{TEXT.english}</span><span lang={language.code}>{language.nativeName}</span></div>
            <ul className={styles.rows} aria-label={TEXT.translation(language.name)}>
              {listed.slice(0, shown).map(row => {
                const draft = draftOf(row);
                const dirty = row.key in drafts;
                const problem = problems[row.key];
                const termNote = termNotes[row.key];
                const lines = Math.min(6, Math.max(1, Math.ceil(Math.max(row.english.length, draft.value.length) / 46)));
                const noteId = `${formId}-${row.key}-note`;
                return <li key={row.key} className={styles.row} data-admin-pick data-state={row.state} data-dirty={dirty || undefined} data-problem={problem ? true : undefined}>
                  <div className={styles.source}>
                    <p><English text={row.english} /></p>
                    <code className={styles.key}>{row.key}</code>
                  </div>
                  <div className={styles.target}>
                    <textarea rows={lines} lang={language.code} dir="auto" spellCheck value={draft.value} aria-label={TEXT.translationFor(row.key)}
                      aria-invalid={problem ? true : undefined} aria-describedby={noteId} maxLength={2000}
                      onChange={event => edit([row], { value: event.target.value })} />
                    <div className={styles.meta}>
                      <span id={noteId} className={styles.note}>
                        {dirty ? <StatusPill tone="edited">{TEXT.unsaved}</StatusPill> : <StatusPill tone={STATE_TONE[row.state]}>{TEXT.state[row.state]}</StatusPill>}
                        {row.origin && !dirty && <span className={styles.origin} data-origin={row.origin}>{TEXT.origin[row.origin]}</span>}
                        {problem ? <span className={styles.problem}>{problem}</span>
                          : !dirty && row.state === 'outdated' ? <span className="sub">{TEXT.outdatedNote}</span>
                            : !dirty && row.state === 'missing' ? <span className="sub">{TEXT.missingNote}</span> : null}
                        {!problem && termNote && <span className={styles.termNote} data-term-note>{termNote}</span>}
                      </span>
                      <label className={`check ${styles.tick}`}>
                        <input type="checkbox" checked={draft.reviewed} disabled={!draft.value.trim() || !!problem} aria-label={TEXT.checkedFor(row.key)}
                          onChange={event => edit([row], { reviewed: event.target.checked })} />{TEXT.checkedBox}
                      </label>
                    </div>
                  </div>
                </li>;
              })}
            </ul>
            <p className={`sub ${styles.shownLine}`}>{TEXT.rowsShown(Math.min(shown, listed.length), listed.length)}</p>
            <LoadOnScroll shown={Math.min(shown, listed.length)} total={listed.length} onMore={() => setShown(count => count + ROW_BATCH)} paused={!active} />
          </> : <p className="sub" role="status">{TEXT.noRows}</p>}

        {message && <p role="alert" className={styles.message}>{message}</p>}
        {problemCount > 0 && <p role="alert" className={styles.message}>{TEXT.fixFirst(problemCount)}</p>}
        <SaveBar dirty={hasChanges} saving={busy === 'save'} saved={saved} subject={TEXT.subject(dirtyCount, language.name)} impact="instant"
          saveLabel={TEXT.save} savingLabel={TEXT.saving} savedLabel={TEXT.saved} dirtyLabel={TEXT.dirty} idleLabel={TEXT.idle} discardLabel={TEXT.discard}
          disabled={problemCount > 0} onDiscard={() => { setDrafts({}); setMessage(''); }} />
      </form>
    </div>}

    {answer?.available && <div className={`panel ${styles.card}`}>
      <div>
        <h2 className="section-title">{TEXT.coverage}</h2>
        <p className="sub">{TEXT.coverageBody(answer.messages, answer.inline)}</p>
      </div>
      <span className={styles.bar} role="img" aria-label={TEXT.coverageBar(percent(coverage))}><span data-state="reviewed" style={{ width: `${Math.max(coverage * 100, 0.6)}%` }} /></span>
      <p className={styles.coverageLine}><strong>{percent(coverage)}</strong> <span className="sub">{TEXT.coverageRest}</span></p>
      <details className={styles.where}>
        <summary>{TEXT.coverageWhere}</summary>
        <ul>{answer.areas.map(row => <li key={row.area}><code>{row.area}</code><span>{row.count.toLocaleString('en')}</span></li>)}</ul>
      </details>
    </div>}

    {dialog === 'add' && answer && <AddLanguage taken={answer.languages.map(row => row.code)} messages={answer.messages} onClose={() => setDialog(null)}
      onAdd={async form => {
        const result = await post<DetailAnswer>({ action: 'add', ...form });
        if (!result.ok || !result.data?.language) { notify({ tone: 'error', title: TEXT.notAdded, detail: result.error }); return result.error || TEXT.notAdded; }
        if (dirtyCount) setDrafts({});
        opened.current = result.data.language.code;
        adopt(result.data, true);
        setCode(result.data.language.code);
        setFilter('all'); setFeature(''); setQuery(''); setShown(ROW_BATCH); setRefused([]); setMessage(''); setSaved(false);
        notify({ tone: 'success', title: TEXT.added(result.data.language.name), detail: TEXT.addedDetail(result.data.language.progress) });
        setDialog(null);
        return '';
      }} />}

    {dialog === 'rename' && language && <RenameLanguage language={language} onClose={() => setDialog(null)} onSave={async names => {
      setBusy('language');
      try {
        if (!await update(names)) return false;
        notify({ tone: 'success', title: TEXT.renamed(names.name) });
        setDialog(null);
        return true;
      } finally { setBusy(null); }
    }} />}

    {dialog === 'import' && language && <ImportTranslations name={language.name} onClose={() => setDialog(null)} onImport={async (entries, as) => {
      const result = await post<DetailAnswer>({ action: 'import', code: language.code, entries, as });
      if (!result.ok || !result.data?.rows) { notify({ tone: 'error', title: TEXT.importFailed, detail: result.error }); return result.error || TEXT.importFailed; }
      // Imported text replaces what was on screen: a draft of the same string would write over it.
      setDrafts({});
      adopt(result.data, true);
      setRefused(result.data.refused ?? []);
      notify({ tone: result.data.refused?.length ? 'info' : 'success', title: TEXT.imported(result.data.stored ?? 0, language.name),
        detail: TEXT.importDetail(result.data.kept ?? 0, result.data.refused?.length ?? 0) || undefined });
      setDialog(null);
      return '';
    }} />}
  </section>;
}

interface AddForm { code: string; name: string; nativeName: string; starter: boolean }

function AddLanguage({ taken, messages, onClose, onAdd }: { taken: readonly string[]; messages: number; onClose: () => void; onAdd: (form: AddForm) => Promise<string> }) {
  const offered = KNOWN_LANGUAGES.filter(language => !taken.includes(language.code));
  const [pickedCode, setPickedCode] = useState(offered[0]?.code ?? '');
  const [custom, setCustom] = useState({ code: '', name: '', nativeName: '' });
  const [starter, setStarter] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const known = KNOWN_LANGUAGES.find(language => language.code === pickedCode);
  const form = known ?? custom;
  const hasStarter = STARTER_LANGUAGES.includes(form.code);
  const valid = LANGUAGE_CODE.test(form.code) && form.code !== 'en' && !taken.includes(form.code) && !!form.name.trim() && !!form.nativeName.trim();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid) { setError(TEXT.addInvalid); return; }
    setBusy(true);
    setError(await onAdd({ code: form.code, name: form.name.trim(), nativeName: form.nativeName.trim(), starter: hasStarter && starter }));
    setBusy(false);
  }

  return <ImportDialog title={TEXT.addTitle} className={styles.dialog} onClose={onClose}>
    <form className={styles.dialogForm} onSubmit={submit}>
      <label>{TEXT.addWhich}
        <StyledSelect label={TEXT.addWhich} value={pickedCode} onChange={value => { setPickedCode(value); setError(''); }} menuMaxHeight={320}
          options={[...offered.map(language => ({ value: language.code, label: `${language.name} · ${language.nativeName}` })), { value: '', label: TEXT.addOther }]} />
      </label>
      {!known && <>
        <label>{TEXT.addCode}<input type="text" className="text-input" value={custom.code} maxLength={12} autoCapitalize="off" spellCheck={false}
          aria-describedby="add-language-code-help" onChange={event => setCustom({ ...custom, code: event.target.value.trim() })} />
        <small id="add-language-code-help" className="hint">{TEXT.addCodeHelp}</small></label>
        <label>{TEXT.addName}<input type="text" className="text-input" value={custom.name} maxLength={60} onChange={event => setCustom({ ...custom, name: event.target.value })} /></label>
        <label>{TEXT.addNative}<input type="text" className="text-input" value={custom.nativeName} maxLength={60} aria-describedby="add-language-native-help"
          onChange={event => setCustom({ ...custom, nativeName: event.target.value })} />
        <small id="add-language-native-help" className="hint">{TEXT.addNativeHelp}</small></label>
      </>}
      {hasStarter
        ? <label className="check"><input type="checkbox" checked={starter} onChange={event => setStarter(event.target.checked)} />{TEXT.addStarter(messages)}</label>
        : <p className="sub">{TEXT.addNoStarter}</p>}
      <p className="sub">{TEXT.addHidden}</p>
      {error && <p role="alert" className={styles.message}>{error}</p>}
      <div className={styles.dialogActions}>
        <button type="button" className="ghost btn-sm" onClick={onClose}>{TEXT.cancel}</button>
        <button type="submit" className="primary btn-sm" disabled={busy || !valid}>{busy ? TEXT.adding : TEXT.addConfirm}</button>
      </div>
    </form>
  </ImportDialog>;
}

function RenameLanguage({ language, onClose, onSave }: { language: LanguageSummary; onClose: () => void; onSave: (names: { name: string; nativeName: string }) => Promise<boolean> }) {
  const [name, setName] = useState(language.name);
  const [nativeName, setNativeName] = useState(language.nativeName);
  const [busy, setBusy] = useState(false);
  const valid = !!name.trim() && !!nativeName.trim() && (name.trim() !== language.name || nativeName.trim() !== language.nativeName);
  return <ImportDialog title={TEXT.renameTitle(language.name)} className={styles.dialog} onClose={onClose}>
    <form className={styles.dialogForm} onSubmit={async event => {
      event.preventDefault();
      if (!valid) return;
      setBusy(true);
      await onSave({ name: name.trim(), nativeName: nativeName.trim() });
      setBusy(false);
    }}>
      <label>{TEXT.addName}<input type="text" className="text-input" value={name} maxLength={60} onChange={event => setName(event.target.value)} /></label>
      <label>{TEXT.addNative}<input type="text" className="text-input" value={nativeName} maxLength={60} lang={language.code} aria-describedby="rename-language-native-help"
        onChange={event => setNativeName(event.target.value)} />
      <small id="rename-language-native-help" className="hint">{TEXT.addNativeHelp}</small></label>
      <div className={styles.dialogActions}>
        <button type="button" className="ghost btn-sm" onClick={onClose}>{TEXT.cancel}</button>
        <button type="submit" className="primary btn-sm" disabled={busy || !valid}>{TEXT.renameSave}</button>
      </div>
    </form>
  </ImportDialog>;
}

function ImportTranslations({ name, onClose, onImport }: { name: string; onClose: () => void; onImport: (entries: Record<string, unknown>, as: ImportAs) => Promise<string> }) {
  const [text, setText] = useState('');
  const [as, setAs] = useState<ImportAs>('ai');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const groupId = useId();

  async function submit(event: FormEvent) {
    event.preventDefault();
    let entries: unknown;
    try { entries = JSON.parse(text); } catch { entries = null; }
    if (!entries || typeof entries !== 'object' || Array.isArray(entries) || !Object.keys(entries).length) { setError(TEXT.importBad); return; }
    setBusy(true);
    setError(await onImport(entries as Record<string, unknown>, as));
    setBusy(false);
  }

  return <ImportDialog title={TEXT.importTitle(name)} className={styles.dialog} onClose={onClose}>
    <form className={styles.dialogForm} onSubmit={submit}>
      <p className="sub">{TEXT.importHelp}</p>
      <label>{TEXT.importFile}
        <input type="file" accept="application/json,.json" onChange={event => {
          const file = event.target.files?.[0];
          if (file) void file.text().then(content => { setText(content); setError(''); });
        }} />
      </label>
      <label>{TEXT.importPaste}
        <textarea rows={6} spellCheck={false} value={text} onChange={event => { setText(event.target.value); setError(''); }} />
      </label>
      <fieldset className={styles.choice}>
        <legend>{TEXT.importAs}</legend>
        <label className="check"><input type="radio" name={groupId} checked={as === 'ai'} onChange={() => setAs('ai')} />{TEXT.importAi}</label>
        <label className="check"><input type="radio" name={groupId} checked={as === 'reviewed'} onChange={() => setAs('reviewed')} />{TEXT.importReviewed}</label>
      </fieldset>
      {error && <p role="alert" className={styles.message}>{error}</p>}
      <div className={styles.dialogActions}>
        <button type="button" className="ghost btn-sm" onClick={onClose}>{TEXT.cancel}</button>
        <button type="submit" className="primary btn-sm" disabled={busy || !text.trim()}>{busy ? TEXT.importing : TEXT.importConfirm}</button>
      </div>
    </form>
  </ImportDialog>;
}
