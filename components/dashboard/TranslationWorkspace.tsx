import { useDeferredValue, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import PageHeader from '@/components/ui/PageHeader';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import Tabs, { tabPanelProps } from '@/components/ui/Tabs';
import { gameSection } from '@/lib/i18n/review/game';
import { validDocument } from '@/lib/i18n/review/model';
import { canOpenReader, groupedWording, reviewState, type LanguageAccess, type ReviewDocument,
  type ReviewLine, type ReviewMenu } from '@/lib/i18n/review/types';
import TranslationEditor from './translations/TranslationEditor';
import { describe, loadMenu, originName, readerHref, readDocument, readReports, reportName,
  stateName, useReviewData, type EditTarget } from './translations/client';
import styles from './translations/Workspace.module.css';

const tabs = [{ value: 'words', label: 'Translations' }, { value: 'reports', label: 'Reports' }] as const;
const content = [
  { value: 'site', label: 'Site text' }, { value: 'operator', label: 'Operator records' },
  { value: 'guide', label: 'Mastery guides' }, { value: 'operator:synergies', label: 'Synergies' },
  { value: 'glossary', label: 'Game terms' }, { value: 'announcement', label: 'Announcements' },
];
const statusOptions = [{ value: '', label: 'All statuses' }, ...Object.entries(stateName).map(([value, label]) => ({ value, label }))];
const reportOptions = [...Object.entries(reportName).map(([value, label]) => ({ value, label })), { value: 'all', label: 'All reports' }];
const span = 32;
const only = (entry?: string | string[]) => typeof entry === 'string' ? entry : '';

function ErrorMessage({ error, retry }: { error: string; retry: () => void }) {
  return <div role="alert" className={styles.actions}>{error}<button type="button" className="ghost btn-sm" onClick={retry}>Retry</button></div>;
}

function Picker({ menu, value, onChange }: { menu: ReviewMenu; value: string; onChange: (document: string) => void }) {
  const domain = value === 'operator:synergies' ? value : value.split(':')[0];
  const [search, setSearch] = useState('');
  const choosing = domain === 'operator' || domain === 'guide';
  const op = choosing && menu.operators.find(row => row.id === value.split(':')[1]);
  const needle = search.trim().toLowerCase();
  const matches = menu.operators.filter(row => (row.name + ' ' + row.id).toLowerCase().includes(needle)).slice(0, 35);
  return <>
    <StyledSelect label="Content" value={domain} options={content} onChange={type => {
      setSearch('');
      if (type === 'announcement' && menu.announcements.length) return onChange(type + ':' + menu.announcements[0].id);
      onChange((type === 'operator' || type === 'guide') && op ? type + ':' + op.id : type);
    }} />
    {choosing && <SearchInput label="Find operator" placeholder={op ? op.name : 'Find an operator'} value={search}
      onChange={setSearch} suggestions={matches} suggestOnEmpty suggestLabel="Matching operators"
      emptyText="No matching operators" getKey={row => row.id} renderSuggestion={row => row.name}
      onPick={row => { setSearch(''); onChange(domain + ':' + row.id); }} />}
    {domain === 'announcement' && menu.announcements.length > 0 && <StyledSelect label="Announcement" value={value}
      options={menu.announcements.map(row => ({ label: row.title, value: 'announcement:' + row.id }))} onChange={onChange} />}
  </>;
}

function Usage({ doc, line, uses, open }: { doc: ReviewDocument; line: ReviewLine; uses: ReviewLine[]; open: () => void }) {
  const state = reviewState(line);
  const variants = new Set(uses.map(item => item.value)).size;
  return <li>
    <button type="button" className={'btn-bare ' + styles.word} onClick={open}>
      <span className={styles.source}>
        <span className={styles.label}>{describe(doc, line)}{uses.length > 1 && ' · ' + uses.length + ' uses'}
          {variants > 1 && ' · ' + variants + ' versions'}</span>
        <span className={styles.snippet} dir="auto">{line.english}</span>
      </span>
      <span className={styles.source}>
        <span className={styles.label} data-state={state}>{stateName[state]}{line.value && ' · ' + originName[line.origin]}</span>
        <span className={styles.snippet} lang={doc.language} dir="auto">{line.value || line.previous || 'Add translation'}</span>
      </span>
    </button>
  </li>;
}

function WordList({ doc, language, q, refresh, statusMessage, change }: {
  doc: ReviewDocument; language: LanguageAccess; q: string; refresh: () => void;
  statusMessage: string; change: (message: string) => void;
}) {
  const [section, setSection] = useState('');
  const [state, setState] = useState('');
  const [search, setSearch] = useState(q);
  const [page, setPage] = useState(0);
  const [target, select] = useState<EditTarget | null>(null);
  const needle = useDeferredValue(search.trim().toLowerCase());
  const sections = useMemo(() => {
    const keys = new Set(doc.lines.flatMap(entry => entry.uses ?? [entry.section]));
    return [{ value: '', label: 'All sections' }, ...Array.from(keys, value => ({ value, label: doc.sections?.[value] ?? gameSection(value) }))];
  }, [doc]);
  const entries = useMemo(() => doc.lines.map(line => ({
    line, state: reviewState(line), match: [line.english, line.source, line.value, line.previous,
      line.key, describe(doc, line), originName[line.origin], stateName[reviewState(line)]].join('\n').toLowerCase(),
  })), [doc]);
  const groups = useMemo(() => groupedWording(entries.filter(row => {
    if (section && section !== row.line.section && !row.line.uses?.includes(section)) return false;
    if (state && state !== row.state) return false;
    return !needle || row.match.includes(needle);
  }).map(row => row.line)), [entries, section, state, needle]);
  const start = Math.max(0, Math.min(page, Math.ceil(groups.length / span) - 1)) * span;
  const end = Math.min(groups.length, start + span);
  const editTargetFor = (line: ReviewLine) => ({ language: doc.language, document: doc.document, key: line.key });
  const here = target ? groups.findIndex(group => group.lines.some(row => row.key === target.key)) : -1;
  const next = here >= 0 && groups[here + 1] ? editTargetFor(groups[here + 1].lines[0]) : undefined;
  const href = canOpenReader(language.status) && readerHref(doc, section);

  return <>
    <div className={styles.split}>
      <h2 className="entity-title">{doc.title}</h2>
      {href && <a className="ghost btn-sm" target="_blank" rel="noreferrer" href={href}>View on page</a>}
      {language.status === 'hidden' && <span className="sub">Hidden from readers</span>}
    </div>
    {doc.lines.length ? <>
      <div className={styles.filters}>
        <SearchInput label="Search translations" placeholder="Search text or keys" value={search} onChange={value => { setSearch(value); setPage(0); }} />
        <StyledSelect label="Section" value={section} options={sections} onChange={value => { setSection(value); setPage(0); }} />
        <StyledSelect label="Status" value={state} options={statusOptions} onChange={value => { setState(value); setPage(0); }} />
      </div>
      <div className={styles.split}>
        <div role="status" className={styles.meta}>{statusMessage && <strong>{statusMessage} </strong>}
          {groups.length ? (start + 1) + '–' + end + ' of ' + groups.length + (groups.length === 1 ? ' phrase' : ' phrases') : 'No matches'}</div>
        {groups.length > span && <div className={styles.actions}>
          <button type="button" className="ghost btn-sm" disabled={start === 0} onClick={() => setPage(start / span - 1)}>Previous</button>
          <button type="button" className="ghost btn-sm" disabled={end === groups.length} onClick={() => setPage(start / span + 1)}>Next</button>
        </div>}
      </div>
      {!groups.length && <button type="button" className="ghost btn-sm" onClick={() => { setState(''); setSection(''); setSearch(''); setPage(0); }}>Clear filters</button>}
      <ul className={styles.list}>
        {groups.slice(start, end).map(group => <Usage key={group.lines[0].key} doc={doc} line={group.lines[0]} uses={group.lines}
          open={() => select(editTargetFor(group.lines[0]))} />)}
      </ul>
    </> : <p className="sub">There are no translated records for this language and section yet.</p>}
    {!!doc.earlier?.length && <details>
      <summary>Earlier source text ({doc.earlier.length})</summary>
      <p className="sub">These edits no longer match the source. They are hidden from readers.</p>
      {doc.earlier.map(row => <div key={row.key} className={styles.pair}><div>{row.source}</div><div lang={doc.language}>{row.value}</div></div>)}
    </details>}
    {target && <TranslationEditor key={target.key} target={target} language={language} record={doc} next={next} onSelect={select}
      onChange={(message, kind) => { change(message); if (kind === 'text') refresh(); }} />}
  </>;
}

function Reports({ language }: { language: LanguageAccess }) {
  const [state, setState] = useState('open');
  const [cursors, setCursors] = useState<string[]>([]);
  const [target, select] = useState<EditTarget | null>(null);
  const [message, change] = useState('');
  const cursor = cursors.at(-1);
  const { data, pending, error, reload } = useReviewData(new URLSearchParams({
    language: language.code, state, ...(cursor && { cursor }),
  }).toString(), readReports);
  return <>
    <div className={styles.split}>
      <StyledSelect label="Report status" value={state} options={reportOptions} onChange={value => { setState(value); setCursors([]); change(''); }} />
      <div className={styles.actions}>
        <button type="button" className="ghost btn-sm" disabled={pending} onClick={reload}>Refresh</button>
        {cursor && <button type="button" className="ghost btn-sm" onClick={() => setCursors(cursors.slice(0, -1))}>Previous</button>}
        {data?.next && <button type="button" className="ghost btn-sm" onClick={() => setCursors([...cursors, data.next!])}>Next</button>}
      </div>
    </div>
    <p className="sub" role="status">{pending ? 'Loading reports…' : message}</p>
    {error && <ErrorMessage error={error} retry={reload} />}
    {data && (data.items.length ? <ul className={styles.list}>{data.items.map(row =>
      <li key={JSON.stringify(row.ref)}>
        <button className={'btn-bare ' + styles.word} type="button" onClick={() => select({ ...row.ref, report: row })}>
          <span className={styles.source}><span className={styles.label}>{row.context}</span>
            <span className={styles.snippet} dir="auto">{row.english}</span></span>
          <span className={styles.source}><span className={styles.label}>{reportName[row.state]} · {row.count} {row.count === 1 ? 'report' : 'reports'}
            {!!row.suggestions.length && ' · ' + row.suggestions.length + (row.suggestions.length === 1 ? ' suggestion' : ' suggestions')}</span>
            <span className={styles.snippet} lang={language.code} dir="auto">{row.value}</span></span>
        </button>
      </li>)}</ul> : <p className="sub">No reports in this view.</p>)}
    {target && <TranslationEditor key={target.document + target.key} target={target} language={language} onSelect={select}
      onChange={message => { change(message); reload(); }} />}
  </>;
}

function Workspace({ menu }: { menu: ReviewMenu }) {
  const router = useRouter();
  const requested = only(router.query.document);
  const [code, setCode] = useState(only(router.query.language));
  const language = menu.languages.find(row => row.code === code) ?? menu.languages[0];
  const [document, setDocument] = useState(validDocument(requested) ? requested : 'site');
  const [tab, setTab] = useState<'words' | 'reports'>(router.query.tab === 'reports' ? 'reports' : 'words');
  const [q, setQ] = useState(only(router.query.q));
  const [message, change] = useState('');
  const query = language && validDocument(document) && tab === 'words' ? new URLSearchParams({ language: language.code, document }).toString() : '';
  const record = useReviewData(query, readDocument);
  function choose(lang: string, doc: string, view = tab) {
    setTab(view);
    setCode(lang);
    setDocument(doc);
    setQ('');
    change('');
    void router.replace({ pathname: router.pathname, query: {
      language: lang, ...(validDocument(doc) && { document: doc }), ...(view === 'reports' && { tab: view }),
    } }, undefined, { shallow: true, scroll: false });
  }

  return <>
    <PageHeader slim compact className={styles.heading} eyebrow={menu.admin ? <Link href="/dashboard/campaigns?tab=languages" prefetch={false}>Admin / Languages</Link> : 'Admin / Languages'}
      title="Review translations" actions={language && <StyledSelect label="Language" value={language.code}
        renderValue={option => <span className={styles.locale}>{option.label}</span>}
        options={menu.languages.map(item => ({ value: item.code, label: item.nativeName + ' · ' + item.code }))}
        onChange={lang => choose(lang, document)} />} />
    <main className={styles.workspace}>
      {language ? <>
        <Tabs label="Review" id="review" options={tabs} value={tab} onChange={key => choose(language.code, document, key)} />
        <section className={styles.panel} {...tabPanelProps('review', tab)}>
          {tab === 'reports' ? <Reports key={language.code} language={language} /> : <>
            <div className={styles.filters}>
              <Picker menu={menu} value={document} onChange={doc => choose(language.code, doc)} />
            </div>
            {record.error ? <ErrorMessage error={record.error} retry={record.reload} />
              : record.data ? <WordList key={query} doc={record.data} language={language} q={q} refresh={record.reload} statusMessage={message} change={change} />
                : <p role="status" className="sub">{record.pending ? 'Loading translations…'
                  : document === 'announcement' ? 'No published announcements.' : 'Find an operator by name to review their text.'}</p>}
          </>}
        </section>
      </> : <p className="sub">No languages are assigned to you yet.</p>}
    </main>
  </>;
}

export default function TranslationWorkspace() {
  const { data, error, reload } = useReviewData('menu', loadMenu);
  if (error) return <main className={styles.workspace}><ErrorMessage error={error} retry={reload} /></main>;
  return data ? <Workspace menu={data} /> : <main className={styles.workspace}><p role="status">Loading translations…</p></main>;
}
