import { useRef, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { saveToFile } from '@/lib/planner/fileTransfer';
import { SaidError, saidOf } from '@/lib/i18n/said';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { STORY_TEXT } from './strings';
import styles from './StoryUtility.module.css';
import { exportStoryFile, MAX_STORY_BYTES, storyFileStores, storyFilename } from '@/lib/story/storyProgress';
import { applyBackup } from '@/lib/account/backup';

export default function StoryDataDialog({ onClose }: { onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  const t = useSiteText(STORY_TEXT);
  /** A refusal of the file's in the reader's words; a browser's own error as it came. */
  const problem = (error: unknown, fallback: 'saveFailed' | 'fileFailed') => {
    const said = saidOf(error, fallback);
    return !said ? '' : 'text' in said ? said.text
      : said.kind === 'saveFailed' || said.kind === 'fileFailed' ? t(`data.${said.kind}`) : t(`error.${said.kind}`);
  };
  function importText(value: string) {
    try { applyBackup({ savedAt: null, stores: storyFileStores(value) }); setNote(t('data.imported')); }
    catch (error) { setNote(problem(error, 'saveFailed')); }
  }
  async function exportFile() {
    try {
      const saved = await saveToFile(exportStoryFile(window.localStorage), storyFilename());
      setNote(saved ? t('data.saved', { name: saved.name }) : t('data.nothing'));
    } catch { setNote(t('data.exportFailed')); }
  }
  function getText() {
    try {
      setText(exportStoryFile(window.localStorage));
      setNote('');
      requestAnimationFrame(() => area.current?.select());
    } catch { setNote(t('data.readFailed')); }
  }
  return <ImportDialog title={t('data.title')} className={styles.dialog} onClose={onClose}>
    <div className={styles.transfer}>
      <p className={styles.explanation}>{t('data.note')}</p>
      <div className={styles.actions}>
        <button type="button" className="btn-bare" onClick={() => input.current?.click()}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 16v5h18v-5M12 16V3m-6 6 6-6 6 6" /></svg>
          {t('data.importFile')}
        </button>
        <button type="button" className={`btn-bare ${styles.primary}`} onClick={() => void exportFile()}>
          <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 16v5h18v-5M12 3v13M6 10l6 6 6-6" /></svg>
          {t('data.export')}
        </button>
      </div>
      <input ref={input} type="file" accept=".json,application/json" hidden onChange={async event => {
        const file = event.target.files?.[0];
        if (!file) return;
        try {
          if (file.size > MAX_STORY_BYTES) throw new SaidError('tooLarge', 'Choose a story progress file smaller than 2 MB.');
          importText(await file.text());
        } catch (error) { setNote(problem(error, 'fileFailed')); }
        finally { if (input.current) input.current.value = ''; }
      }} />
      <details className={styles.paste}><summary>{t('data.paste')}</summary>
        <textarea ref={area} rows={4} aria-label={t('data.text')} value={text} onChange={event => { setText(event.target.value); setNote(''); }} />
        <div className={styles.actions}>
          <button type="button" className="btn-bare" disabled={!text.trim()} onClick={() => importText(text)}>{t('data.importText')}</button>
          <button type="button" className="btn-bare" onClick={getText}>{t('data.getText')}</button>
        </div>
      </details>
      <p className={styles.note} role="status">{note}</p>
    </div>
  </ImportDialog>;
}
