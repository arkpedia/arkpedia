import { useEffect, useId, useRef, useState } from 'react';
import ModalDialog from '@/components/ui/ModalDialog';
import XButton from '@/components/ui/XButton';
import { TRANSLATION_LIMIT } from '@/lib/i18n/languageModel';
import { gameSection } from '@/lib/i18n/review/game';
import { sameTranslation, type ReportGroup, type ReportState } from '@/lib/i18n/review/model';
import { canOpenReader, referenceFor, reviewState, sharedCandidate, type LanguageAccess,
  type ReviewDocument, type ReviewLine } from '@/lib/i18n/review/types';
import { describe, issue, moderateReport, originName, readDocument, readerHref, readReports, reportName,
  saveTranslation, stateName, translationHref, useReviewData, type EditTarget } from './client';
import styles from './Workspace.module.css';

export interface EditorProps {
  target: EditTarget;
  language: LanguageAccess;
  record?: ReviewDocument;
  next?: EditTarget;
  onSelect: (next: EditTarget | null) => void;
  onChange: (message: string, kind: 'report' | 'text') => void;
}

function ReportReview({ group, current, busy, act, insert }: {
  group: ReportGroup; current: boolean; busy: boolean;
  act: (state: ReportState) => void; insert: (value: string) => void;
}) {
  const done = group.state === 'resolved' || group.state === 'dismissed';
  return <section className={styles.report} aria-label="Translation reports">
    <div className={styles.split}>
      <strong>{group.count === 1 ? '1 report' : group.count + ' reports'} · {reportName[group.state]}</strong>
      <div className={styles.actions}>
        {!done && group.state !== 'confirmed' && current && <button className="ghost btn-sm" type="button" disabled={busy} onClick={() => act('confirmed')}>Confirm and underline</button>}
        {!done && <button className="ghost btn-sm" type="button" disabled={busy} onClick={() => act('resolved')}>Resolve</button>}
        {!done && <button className="ghost btn-sm" type="button" disabled={busy} onClick={() => act('dismissed')}>Dismiss</button>}
        {done && <button className="ghost btn-sm" type="button" disabled={busy} onClick={() => act('open')}>Reopen</button>}
      </div>
    </div>
    {!current && <p>The reported wording has changed. The report applies only to this earlier version.</p>}
    {current && !done && <p className="sub">{group.state === 'confirmed' ? 'Readers see an underline until the wording changes or the report closes.' : 'Only editors see this report. Confirm it to underline this wording for readers.'}</p>}
    {!current && <div className={styles.passage} lang={group.ref.language}>{group.value}</div>}
    {group.suggestions.length > 0 && <details open={current && !done}>
      <summary>{group.suggestions.length === 1 ? 'Reader suggestion' : 'Reader suggestions'}</summary>
      {group.suggestions.map((value, i) => <div key={i} className={styles.suggestion}>
        <span className={styles.passage} lang={group.ref.language} dir="auto">{value}</span>
        {current && <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => insert(value)}>Use suggestion</button>}
      </div>)}
    </details>}
  </section>;
}

export default function TranslationEditor(props: EditorProps) {
  const { target, record, language, onSelect } = props;
  const lookup = useReviewData(record ? '' : new URLSearchParams({ language: language.code, document: target.document, ...(target.document === 'site' && { focus: target.key }) }).toString(), readDocument);
  const doc = record ?? lookup.data;
  const line = doc?.lines.find(entry => entry.key === target.key);
  if (doc && line) return <EditForm key={target.key} {...props} doc={doc} line={line} />;
  return <ModalDialog ariaLabel="Edit translation" onClose={() => onSelect(null)} className={styles.message}>
    <div className={styles.split}><h2>Edit translation</h2><XButton label="Close translation" onClick={() => onSelect(null)} /></div>
    {lookup.error ? <p role="alert">{lookup.error}</p> : lookup.pending ? <p role="status">Loading translation…</p>
      : <p role="alert">This source is no longer available for {language.nativeName}.</p>}
    {!lookup.pending && target.report && <OrphanReport {...props} group={target.report} />}
    {lookup.error && <button type="button" className="ghost" onClick={lookup.reload}>Reload</button>}
  </ModalDialog>;
}

function OrphanReport({ group, onChange, onSelect }: EditorProps & { group: ReportGroup }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function act(state: ReportState) {
    setBusy(true);
    try {
      await moderateReport(group, state);
      onChange('Report updated.', 'report');
      onSelect(null);
    } catch (error) { setError(issue(error)); setBusy(false); }
  }
  return <>
    <ReportReview group={group} current={false} busy={busy} act={act} insert={() => {}} />
    {error && <p role="alert">{error}</p>}
  </>;
}

function EditForm({ target, language, doc: currentDoc, line: currentLine, next, onChange, onSelect }: EditorProps & { doc: ReviewDocument; line: ReviewLine }) {
  // A background refresh must never replace the stamp underneath a draft.
  const [{ doc, line }] = useState(() => ({ doc: currentDoc, line: currentLine }));
  const id = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const [value, setValue] = useState(line.value);
  const [reviewed, setReviewed] = useState(line.reviewed);
  const [also, setAlso] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState<'discard' | 'restore' | null>(null);
  const [report, setReport] = useState(target.report);
  const current = referenceFor(doc, line);
  const missing = !!target.expected && !sameTranslation(target.expected, current);
  const reportKey = target.expected ?? current;
  const details = useReviewData(!report && line.value ? new URLSearchParams({ ...reportKey }).toString() : '', readReports);
  const group = report ?? details.data?.items[0];
  const applies = !!group && sameTranslation(group.ref, current);
  const pending = applies && (group?.state === 'open' || group?.state === 'confirmed');
  const dirty = value !== line.value || reviewed !== line.reviewed || also.length > 0;
  const uses = doc.lines.filter(other => other.english === line.english && other.source === line.source);
  const maxLength = line.maxLength ?? (doc.document === 'site' ? TRANSLATION_LIMIT : 30000);
  const href = canOpenReader(language.status) && readerHref(doc, line.section);
  const maySave = !busy && !!value.trim() && dirty;
  const canReview = !!value.trim() && !reviewed && !busy;
  const otherUses = uses.filter(other => other.key !== line.key);
  const sourceTitle = line.source && line.source === line.english
    ? (doc.document === 'glossary' ? 'Original term' : 'Game client') : /[\u3400-\u9fff]/.test(line.english) && !/[a-z]{3}/i.test(line.english) ? 'Chinese source' : 'English';
  const saveButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!dirty) return;
    const protect = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = true; };
    window.addEventListener('beforeunload', protect);
    return () => window.removeEventListener('beforeunload', protect);
  }, [dirty]);

  function close() {
    if (busy) return;
    if (confirm) return setConfirm(null);
    if (dirty) setConfirm('discard');
    else onSelect(null);
  }

  function replace(nextValue: string) {
    if (line.reviewed && value === line.value && nextValue !== line.value) setReviewed(false);
    setValue(nextValue);
    setError('');
  }

  async function act(state: ReportState) {
    if (!group || busy) return;
    setBusy(true);
    setError('');
    try {
      setReport(await moderateReport(group, state));
      onChange('Report updated.', 'report');
    } catch (error) { setError(issue(error)); } finally { setBusy(false); }
  }

  async function save(mode: 'restore' | 'save' | 'resolve' | 'next' | 'review') {
    const restore = mode === 'restore';
    if (busy || (!restore && !value.trim())) return;
    setBusy(true);
    setConfirm(null);
    setError('');
    try {
      const targets = [line, ...(restore ? [] : otherUses.filter(row => also.includes(row.key)))].map(({ key, stamp }) => ({ key, stamp }));
      await saveTranslation({ language: doc.language, document: doc.document, targets, value: restore ? null : value, reviewed: !restore && (mode === 'review' || reviewed) });
      let message = restore ? 'Original wording restored.' : targets.length > 1 ? targets.length + ' translations saved.' : 'Translation saved.';
      if (mode === 'resolve' && group && pending) {
        try { await moderateReport(group, 'resolved'); message = 'Translation saved and report resolved.'; }
        catch { message = 'Translation saved. Reopen the report to check its latest status.'; }
      }
      onChange(message, 'text');
      onSelect((mode === 'next' || mode === 'review') && next && !also.includes(next.key) ? next : null);
    } catch (error) { setBusy(false); setError(issue(error)); }
  }

  return <ModalDialog ariaLabelledBy={id + '-title'} initialFocusRef={input} className={styles.dialog} onClose={close}>
    <header className={styles.split}>
      <div>
        <h2 id={id + '-title'}>{doc.title}</h2>
        <div className={styles.meta}>{describe(doc, line)} · {originName[line.origin]} · {stateName[reviewState(line)]}</div>
      </div>
      <div className={styles.actions}>
        {href && <a href={href} target="_blank" rel="noreferrer">View on page</a>}
        <XButton label="Close translation" disabled={busy} onClick={close} />
      </div>
    </header>
    <div className={styles.body}>
      {missing && <p role="status">This page showed an older version. The editor has the latest wording.</p>}
      {group && <ReportReview group={group} current={applies} busy={busy} act={act} insert={v => { replace(v); input.current?.focus(); }} />}
      {details.error && <p className="sub" role="status">Reports unavailable. <button className="ghost btn-sm" onClick={details.reload}>Retry</button></p>}
      <div className={styles.pair}>
        <div className={styles.reference}>
          <strong>{sourceTitle}</strong>
          <div className={styles.passage} dir="auto">{line.english}</div>
          {line.source && line.source !== line.english && <><strong>{doc.document === 'glossary' ? 'Original term' : 'Game client'}</strong>
            <div className={styles.passage} dir="auto" lang={doc.language}>{line.source}</div></>}
          {line.previous && <><strong>Earlier translation</strong><div className={styles.passage} lang={doc.language}>{line.previous}</div></>}
        </div>
        <div className={styles.input}>
          <label htmlFor={id}><strong lang={language.code}>{language.nativeName}</strong></label>
          <textarea ref={input} id={id} lang={language.code} dir="auto" value={value}
            rows={Math.max(3, Math.min(13, Math.ceil(Math.max(line.english.length, line.value.length) / 44) + 1))}
            maxLength={maxLength} disabled={busy} onChange={e => replace(e.target.value)}
            onKeyDown={event => {
              if ((event.metaKey || event.ctrlKey) && event.key === 'Enter' && !event.nativeEvent.isComposing && !confirm) {
                event.preventDefault();
                saveButton.current?.click();
              }
            }} />
          <div className={styles.split}>
            <label className="check"><input type="checkbox" checked={reviewed} disabled={busy || !value.trim()} onChange={e => setReviewed(e.target.checked)} />Reviewed</label>
            <small>{value.length} / {maxLength}</small>
          </div>
        </div>
      </div>
      {!!line.linkedTerms?.length && <div className={styles.locked}>
        Keep these words in the translation to preserve their tooltips. Edit each tooltip in Game terms.
        <div className={styles.actions}>{line.linkedTerms.map(({ word, id }) =>
          <a key={word + id} href={translationHref(doc.language, 'glossary', id)} target="_blank" rel="noreferrer">{word}</a>)}</div>
      </div>}
      {line.uses && <p className="sub">One translation across {line.uses.map(gameSection).join(', ')}.</p>}
      {doc.document === 'glossary' && <p className="sub">This changes the game tooltip everywhere it uses this term. The wording around it stays intact.</p>}
      {otherUses.length ? <details className={styles.uses}>
        <summary>{uses.length} uses · {also.length + 1} selected</summary>
        <p className="sub">{doc.document === 'site' ? 'Select matching drafts to change together. Reviewed or independently edited uses stay separate.' : 'Open another use to edit it separately.'}</p>
        {uses.map(other => {
          const primary = other.key === line.key;
          const selectable = doc.document === 'site' && sharedCandidate(line, other);
          const included = also.includes(other.key);
          return <div className={styles.use} key={other.key}>
            {doc.document === 'site' && <label className="check"><input type="checkbox" aria-label={'Also update ' + other.key}
              checked={primary || included} disabled={busy || primary || !selectable || (also.length >= 31 && !included)}
              onChange={() => setAlso(keys => included ? keys.filter(k => k !== other.key) : [...keys, other.key])} /></label>}
            <div><strong>{describe(doc, other)}</strong> · {stateName[reviewState(other)]}
              <div className={styles.key}>{other.key}</div><span lang={doc.language}>{other.value}</span></div>
            {!primary && <button className="ghost btn-sm" disabled={busy || dirty} onClick={() => onSelect({ language: doc.language, document: doc.document, key: other.key })}>Open</button>}
          </div>;
        })}
      </details> : <div className={styles.key}>{line.key}</div>}
    </div>
    <footer>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {confirm ? <div className={styles.split}>
        <strong>{confirm === 'discard' ? 'Discard your changes?' : 'Remove this edit and use the original wording?'}</strong>
        <div className={styles.actions}>
          <button type="button" className="ghost btn-sm" onClick={() => setConfirm(null)}>Keep editing</button>
          <button type="button" className="ghost danger btn-sm" onClick={() => confirm === 'discard' ? onSelect(null) : save('restore')}>{confirm === 'discard' ? 'Discard changes' : 'Restore original'}</button>
        </div>
      </div> : <div className={styles.split}>
        <div className={styles.actions}>
          {line.reset && <button type="button" className="ghost btn-sm" disabled={busy} onClick={() => setConfirm('restore')}>Restore original</button>}
          {next && <button type="button" className="ghost btn-sm" disabled={busy || dirty} onClick={() => onSelect(next)}>Skip</button>}
        </div>
        <div className={styles.actions}>
          <button type="button" className="ghost btn-sm" disabled={busy} onClick={close}>Cancel</button>
          {pending && <button type="button" className="ghost btn-sm" disabled={!maySave} onClick={() => save('save')}>Save only</button>}
          <button type="button" ref={saveButton} className="primary btn-sm" disabled={!maySave && !(canReview && !pending)}
            onClick={() => save(pending ? 'resolve' : !dirty ? 'review' : next ? 'next' : 'save')}>
            {busy ? 'Saving…' : pending ? 'Save and resolve' : (dirty ? 'Save' : 'Review') + (next ? ' and next' : '')}
          </button>
        </div>
      </div>}
    </footer>
  </ModalDialog>;
}
