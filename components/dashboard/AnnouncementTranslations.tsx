import { useEffect, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import StyledSelect from '@/components/ui/StyledSelect';
import type { LanguagesAnswer } from '@/lib/i18n/languageModel';
import { isAnnouncementLanguage, type AnnouncementLine } from '@/lib/site-updates/translations';
import type { UpdateDraft } from '@/lib/site-updates/types';
import { SaveBar } from './admin/AdminKit';
import { dashboardErrorMessage, readDashboardJson, useDashboardRequest, useUnsavedChangesGuard } from './DashboardRequest';
import styles from './SiteUpdates.module.css';

const ROUTE = '/api/dashboard/site-updates';

export default function AnnouncementTranslations({ update, onClose }: { update: UpdateDraft; onClose: () => void }) {
  const request = useDashboardRequest();
  const [languages, setLanguages] = useState<LanguagesAnswer['languages'] | null>(null);
  const [language, setLanguage] = useState('');
  const [lines, setLines] = useState<AnnouncementLine[] | null>(null);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const edits = lines?.filter(line => Object.hasOwn(draft, line.key) && draft[line.key].trim() !== line.value)
    .map(line => ({ key: line.key, value: draft[line.key] })) ?? [];
  const dirty = edits.length > 0;
  useUnsavedChangesGuard(dirty);

  useEffect(() => {
    const controller = new AbortController();
    request('/api/dashboard/languages', { signal: controller.signal, cache: 'no-store' }).then(async response => {
      const result = await readDashboardJson<LanguagesAnswer>(response);
      if (controller.signal.aborted) return;
      if (!response.ok || !result?.available) throw new Error(dashboardErrorMessage(response, result, 'Languages are unavailable.'));
      setLanguages(result.languages.filter(row => isAnnouncementLanguage(row.code)));
    }).catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Languages are unavailable.'); });
    return () => controller.abort();
  }, [request]);

  useEffect(() => {
    if (!language) return;
    const controller = new AbortController();
    const query = new URLSearchParams({ id: update.id, language });
    request(`${ROUTE}?${query}`, { signal: controller.signal, cache: 'no-store' }).then(async response => {
      const result = await readDashboardJson<{ lines?: AnnouncementLine[] }>(response);
      if (controller.signal.aborted) return;
      if (!response.ok || !result?.lines) throw new Error(dashboardErrorMessage(response, result, 'Translations could not be loaded.'));
      setLines(result.lines);
    }).catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Translations could not be loaded.'); });
    return () => controller.abort();
  }, [language, request, update.id]);

  async function save() {
    setBusy(true);
    setError('');
    try {
      const response = await request(ROUTE, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'translate', id: update.id, revision: update.revision, language, edits }),
      });
      const result = await readDashboardJson<{ lines?: AnnouncementLine[] }>(response);
      if (!response.ok || !result?.lines) throw new Error(dashboardErrorMessage(response, result, 'Translations could not be saved.'));
      setLines(result.lines);
      setDraft({});
      setSaved(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Translations could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  return <ImportDialog title="Announcement translations" onClose={onClose} dismissible={!busy && !dirty}>
    <form className={styles.fields} aria-label={update.title} onSubmit={event => { event.preventDefault(); if (!busy && dirty) void save(); }}>
      {error && <p role="alert" className="notice notice-danger">{error}</p>}
      {languages ? languages.length > 0 ? <StyledSelect label="Translation language" value={language} disabled={busy || dirty}
        options={[{ value: '', label: 'Choose a language' }, ...languages.map(row => ({ value: row.code, label: row.name }))]}
        onChange={next => { setLanguage(next); setLines(null); setDraft({}); setError(''); setSaved(false); }} />
        : <p className="hint">Add a language in Admin Languages to translate this announcement.</p>
        : !error && <p role="status" className="hint">Loading languages…</p>}
      {language && !lines && !error && <p role="status" className="hint">Loading translations…</p>}
      {lines && <fieldset className={styles.fields} disabled={busy}>
        <p className="hint">Leave a field blank to show the English source.</p>
        {lines.map(line => <label key={line.key}>
          <span className={styles.fieldLabel}>{line.label}<small className="hint">{line.value ? 'Translated' : 'English only'}</small></span>
          <span className="hint" lang="en">{line.source}</span>
          {line.field === 'body' ? <textarea aria-label={line.label} lang={language} rows={6} maxLength={line.maxLength}
            value={draft[line.key] ?? line.value} onChange={event => { setSaved(false); setDraft({ ...draft, [line.key]: event.target.value }); }} />
            : <input aria-label={line.label} lang={language} type="text" maxLength={line.maxLength}
              value={draft[line.key] ?? line.value} onChange={event => { setSaved(false); setDraft({ ...draft, [line.key]: event.target.value }); }} />}
        </label>)}
      </fieldset>}
      {lines && <SaveBar inline dirty={dirty} saving={busy} saved={saved} subject={update.title}
        saveLabel="Save translations" savedLabel="Translations saved"
        onDiscard={() => { setDraft({}); setError(''); }}
        action={<button className="primary btn-sm" type="submit" disabled={!dirty || busy}>{busy ? 'Saving…' : 'Save translations'}</button>} />}
    </form>
  </ImportDialog>;
}
