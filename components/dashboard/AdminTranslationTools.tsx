import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import ModalDialog from '@/components/ui/ModalDialog';
import StyledSelect from '@/components/ui/StyledSelect';
import XButton from '@/components/ui/XButton';
import { canOpenReader } from '@/lib/i18n/review/types';
import type { TranslationIndex } from '@/lib/i18n/review/index';
import { validTranslationRef, type TranslationRef } from '@/lib/i18n/review/model';
import { hasRef, interactive, observeFlags, pickText, pointerTarget, selectionTarget } from '@/components/translations/selection';
import TranslationEditor from './translations/TranslationEditor';
import { loadMenu, translationHref, useReviewData, type EditTarget } from './translations/client';
import styles from './translations/OnPage.module.css';

async function pendingReports(language: string, signal: AbortSignal): Promise<TranslationRef[]> {
  const query = new URLSearchParams({ language, state: 'pending' });
  const response = await fetch(`/api/dashboard/translation-reports?${query}`, { signal, cache: 'no-store' });
  if (!response.ok) throw Error('Reports unavailable');
  const { pending } = await response.json() as { pending: TranslationRef[] };
  return pending.filter(validTranslationRef);
}

export default function AdminTranslationTools({ index }: { index?: TranslationIndex }) {
  const router = useRouter();
  const { data } = useReviewData('menu', loadMenu);
  const languages = data?.languages.filter(row => canOpenReader(row.status)) ?? [];
  const language = languages.find(row => row.code === index?.language);
  const { data: marks, reload: refresh, error } = useReviewData(language?.code ?? '', pendingReports);
  const [editing, setEditing] = useState(false);
  const [active, setActive] = useState<EditTarget | null>(null);
  const [choices, setChoices] = useState<TranslationRef[] | null>(null);
  const [message, announce] = useState('');
  const trigger = useRef<HTMLButtonElement>(null);
  const choose = useCallback((expected: TranslationRef) => {
    setChoices(null);
    setActive({ ...expected, expected });
  }, []);
  const pick = useCallback((refs: TranslationRef[]) => {
    announce('');
    if (refs.length === 1) choose(refs[0]);
    else if (refs.length > 1) setChoices(refs);
  }, [choose]);

  useEffect(() => {
    if (!language || !index || !marks?.length) return;
    return observeFlags(index, marks, 'Review translation report', true, styles.mark);
  }, [language, index, marks]);

  useEffect(() => {
    if (!index || !language || active || choices || (!editing && !marks?.length)) return;
    let over: HTMLElement | undefined;
    function indicate(element?: HTMLElement) {
      if (over === element) return;
      over?.classList.remove(styles.over);
      over = element;
      over?.classList.add(styles.over);
    }
    const hover = (event: MouseEvent) => { indicate(pointerTarget(index, event)?.element); };
    const focus = (event: FocusEvent) => { indicate(event.target instanceof HTMLElement ? pickText(index, event.target)?.element : undefined); };
    const click = (event: MouseEvent) => {
      if (event.button || event.altKey || event.ctrlKey || event.metaKey || !(event.target instanceof Element)) return;
      const marker = event.target.closest<HTMLElement>('[data-translation-flag="pending"]');
      if (!editing && (!marker || event.target.closest(interactive))) return;
      const picked = marker ? pickText(index, marker) : pointerTarget(index, event);
      if (picked && (editing || (picked.refs.length === 1 && hasRef(marks ?? [], picked.refs[0])))) {
        event.preventDefault();
        event.stopPropagation();
        pick(picked.refs);
      } else if (editing && !event.target.closest('[data-translation-tools],dialog,form,button,a,input,select,textarea')) {
        announce('No translation was found here. Try the workspace.');
      }
    };
    const key = (event: KeyboardEvent) => {
      if (!(event.target instanceof Element) || event.target.closest('input,textarea,select,[contenteditable]')) return;
      if (event.key === 'Escape' && editing && !event.target.closest('dialog')) {
        event.preventDefault();
        setEditing(false);
        trigger.current?.focus({ preventScroll: true });
        return;
      }
      if (event.key !== 'Enter' && event.key !== ' ') return;
      const marker = event.target.closest<HTMLElement>('[data-translation-flag="pending"]');
      if (!editing && (!marker || event.target.closest(interactive))) return;
      const target = (editing && selectionTarget(index)) || pickText(index, marker ?? event.target);
      if (target && (editing || (target.refs.length === 1 && hasRef(marks ?? [], target.refs[0])))) {
        event.preventDefault();
        event.stopPropagation();
        pick(target.refs);
      }
    };
    document.addEventListener('click', click, true);
    document.addEventListener('keydown', key, true);
    if (editing) {
      document.addEventListener('mouseover', hover);
      document.addEventListener('focusin', focus);
    }
    return () => {
      indicate();
      document.removeEventListener('click', click, true);
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('mouseover', hover);
      document.removeEventListener('focusin', focus);
    };
  }, [editing, language, index, active, marks, choices, pick]);

  if (!data?.languages.length) return null;
  function selectLanguage(lang: string) {
    const url = new URL(window.location.href);
    url.searchParams.set('lang', lang);
    announce('');
    void router.replace(url.pathname + url.search + url.hash, undefined, { shallow: true, scroll: false });
  }

  return <div data-translation-tools>
    <aside className={styles.tools} data-editing={editing || undefined} aria-label="Translation tools">
      {editing && <>
        <div className={styles.hint} role="status">{message || (language ? 'Tap text or select it and press Enter.' : 'Choose a language to edit this page.')}</div>
        {error && <button className="ghost btn-sm" type="button" onClick={refresh}>Retry reports</button>}
        {languages.length > 0 && <StyledSelect label="Editing language" placeholder="Language" value={language?.code ?? ''}
          options={languages.map(row => ({ value: row.code, label: row.nativeName }))} align="end" onChange={selectLanguage} />}
        <Link className="ghost btn-sm" href={translationHref(language?.code ?? data.languages[0].code)} prefetch={false}>Workspace</Link>
      </>}
      {!editing && message && <span role="status" className={styles.hint}>{message}</span>}
      <button type="button" ref={trigger} className="filter-chip" aria-pressed={editing}
        onClick={() => { announce(''); setEditing(enabled => !enabled); }}>{editing ? 'Done' : 'Edit translations'}</button>
    </aside>
    {choices && <ModalDialog className={styles.choice} ariaLabel="Choose translation" onClose={() => setChoices(null)}>
      <div className={styles.top}><h2>Choose translation</h2><XButton label="Close choices" onClick={() => setChoices(null)} /></div>
      <p>This wording appears in more than one place. Which use do you want to edit?</p>
      {choices.map(ref => <button type="button" key={ref.document + ref.key} className="ghost btn-sm" onClick={() => choose(ref)}>
        {ref.document} · {ref.key}{hasRef(marks ?? [], ref) ? ' · Reported' : ''}
      </button>)}
    </ModalDialog>}
    {active && language && active.language === language.code && <TranslationEditor key={active.document + active.key}
      target={active} language={language} onSelect={setActive} onChange={message => { announce(message); refresh(); }} />}
  </div>;
}
