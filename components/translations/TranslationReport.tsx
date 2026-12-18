import { useEditionHref } from '@/lib/edition/pageEdition';
import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/router';
import ImportDialog from '@/components/account/ImportDialog';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { SiteTextContext, useSiteText } from '@/lib/i18n/useSiteText';
import type { TranslationIndex } from '@/lib/i18n/review/index';
import { sameTranslation, validTranslationRef, type TranslationRef } from '@/lib/i18n/review/model';
import { observeFlags, pickText, selectionTarget } from './selection';
import { REPORT_TEXT } from './strings';
import styles from './Reports.module.css';

interface Passage { ref: TranslationRef; excerpt: string }
interface Anchor { ref: TranslationRef; offset: number; box: DOMRect; owner: Element; element: HTMLElement }
type Failure = 'changed' | 'invalid' | 'wait' | 'failed';

function ReportDialog({ target, preview, close }: { target: Passage; preview: boolean; close: () => void }) {
  const link = useEditionHref();
  const t = useSiteText(REPORT_TEXT);
  const [suggestion, setSuggestion] = useState('');
  const [status, setStatus] = useState<'ready' | 'busy' | 'sent' | Failure>('ready');
  const pending = status === 'busy';
  const sending = useRef<AbortController | null>(null);
  useEffect(() => () => {
    sending.current?.abort();
    sending.current = null;
  }, []);
  async function send() {
    if (sending.current || pending || status === 'sent') return;
    const controller = new AbortController();
    sending.current = controller;
    const timer = window.setTimeout(() => controller.abort(), 12_000);
    setStatus('busy');
    try {
      const proposed = suggestion.trim();
      const response = await fetch('/api/translation-reports', {
        method: 'POST', credentials: 'omit', referrerPolicy: 'origin', headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ ref: target.ref, preview, ...(proposed && { suggestion: proposed }) }),
      });
      if (response.ok && (await response.json() as {received?: boolean}).received === true) {
        setSuggestion('');
        setStatus('sent');
      } else if (response.status === 409) setStatus('changed');
      else if (response.status === 429) setStatus('wait');
      else if ([400, 422].includes(response.status)) setStatus('invalid');
      else setStatus('failed');
    } catch {
      if (sending.current) setStatus('failed');
    } finally {
      window.clearTimeout(timer);
      sending.current = null;
    }
  }

  return <ImportDialog title={t('action')} onClose={close}>
    {status === 'sent' ? <p role="status" data-translation-sent>{t('thanks')}</p> :
      <form className={styles.form} data-translation-tools onSubmit={event => { event.preventDefault(); void send(); }}>
        {target.excerpt && <blockquote lang={target.ref.language} dir="auto">{target.excerpt}</blockquote>}
        <label>{t('suggestion')}
          <textarea rows={4} maxLength={1000} value={suggestion} dir="auto" lang={target.ref.language} disabled={pending}
            onChange={event => { setSuggestion(event.target.value); if (status === 'invalid') setStatus('ready'); }} />
        </label>
        <p className="sub">{t('privacy')} <a href={link('/privacy#translation-reports')} target="_blank" rel="noreferrer">{t('more')}</a></p>
        {status !== 'ready' && status !== 'busy' && <p role="alert">{t(status)}</p>}
        <button type="submit" className="primary btn-sm" disabled={pending || status === 'changed'}>{t(pending ? 'sending' : 'send')}</button>
      </form>}
  </ImportDialog>;
}

export default function TranslationReport({ index }: { index: TranslationIndex }) {
  const { preview = false, version } = useContext(SiteTextContext);
  const t = useSiteText(REPORT_TEXT);
  const trigger = useRef<HTMLButtonElement>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [target, setTarget] = useState<Passage | null>(null);
  const { events } = useRouter();
  const [marks, setMarks] = useState<TranslationRef[]>([]);
  const language = index.language;
  const confirmed = t('confirmed');

  useClientLayoutEffect(() => {
    const leave = () => { setAnchor(null); setTarget(null); };
    leave();
    events.on('routeChangeStart', leave);
    events.on('hashChangeStart', leave);
    return () => {
      events.off('routeChangeStart', leave);
      events.off('hashChangeStart', leave);
    };
  }, [events, index]);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let checked = 0;
    async function load() {
      if (document.hidden || Date.now() - checked < 60_000) return;
      checked = Date.now();
      try {
        const query = new URLSearchParams({ language, ...(preview && { preview: '1' }) });
        const response = await fetch(`/api/translation-reports?${query}`, { signal, credentials: 'omit', referrerPolicy: 'origin', cache: 'no-store' });
        const result = response.ok && await response.json() as { confirmed?: TranslationRef[] };
        if (signal.aborted) return;
        const next = result && Array.isArray(result.confirmed) ? result.confirmed.filter(validTranslationRef) : [];
        // An unchanged refresh on tab focus should not remove flags and walk the page again.
        setMarks(previous => previous.length === next.length && previous.every((ref, i) => sameTranslation(ref, next[i]))
          ? previous : next);
      } catch { if (!signal.aborted) setMarks([]); }
    }
    void load();
    document.addEventListener('visibilitychange', load);
    return () => { controller.abort(); document.removeEventListener('visibilitychange', load); };
  }, [language, preview, version]);
  useEffect(() => observeFlags(index, marks, confirmed, false, styles.confirmed), [index, marks, confirmed]);

  const find = useCallback(() => {
    const pick = selectionTarget(index);
    if (!pick || pick.refs.length !== 1 || pick.box.bottom <= 0 || pick.box.top >= innerHeight
      || pick.box.right <= 0 || pick.box.left >= innerWidth) return null;
    const ref = pick.refs[0];
    return { ref, offset: pick.offset, element: pick.element, box: pick.box,
      owner: pick.element.closest('.base-skill-keyword-tip,dialog[open]') ?? document.body };
  }, [index]);

  useEffect(() => {
    if (target) return;
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (!trigger.current || document.activeElement !== trigger.current) setAnchor(find());
      });
    };
    function onScroll() {
      // Selection and scrolling often finish in the same frame on touch devices.
      if (frame || trigger.current) update();
    }
    function dismiss() {
      cancelAnimationFrame(frame);
      frame = 0;
      setAnchor(null);
    }
    function onKey(event: KeyboardEvent) {
      const menu = trigger.current;
      if (!menu) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        dismiss();
      } else if (event.key === 'Tab' && !event.shiftKey && document.activeElement !== menu && find()) {
        event.preventDefault();
        menu.focus({ preventScroll: true });
      }
    }
    document.addEventListener('selectionchange', update);
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', dismiss);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('selectionchange', update);
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', dismiss);
    };
  }, [find, target]);

  useClientLayoutEffect(() => {
    const button = trigger.current;
    if (!anchor || !button) return;
    const { box } = anchor;
    const x = Math.max(8, Math.min(innerWidth - button.offsetWidth - 8, box.left + (box.width - button.offsetWidth) / 2));
    const below = box.bottom + 10;
    const y = below + button.offsetHeight < innerHeight - 8 ? below : Math.max(8, box.top - button.offsetHeight - 10);
    button.style.left = Math.round(x) + 'px';
    button.style.top = Math.round(y) + 'px';
  }, [anchor]);

  if (target) return <ReportDialog target={target} preview={preview} close={() => setTarget(null)} />;
  return anchor && createPortal(<button ref={trigger} type="button" className={'ghost btn-sm ' + styles.trigger}
    data-translation-tools aria-haspopup="dialog" onMouseDown={event => event.preventDefault()}
    onBlur={() => setAnchor(null)} onClick={() => {
      const selected = find();
      const current = selected ? [selected.ref] : anchor.element.isConnected && pickText(index, anchor.element)?.refs;
      if (!current || current.length !== 1 || !sameTranslation(current[0], anchor.ref)) return setAnchor(null);
      setTarget({ ref: anchor.ref, excerpt: index.excerpt(anchor.ref, anchor.offset) });
      setAnchor(null);
    }}>{t('action')}</button>, anchor.owner);
}
