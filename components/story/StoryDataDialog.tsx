import { useRef, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import { saveToFile } from '@/lib/planner/fileTransfer';
import { SaidError, saidOf } from '@/lib/i18n/said';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { STORY_TEXT } from './strings';
import { formatStoryFile, MAX_STORY_BYTES, parseStoryFile, readStoryProgress, storyFilename, writeStoryProgress } from '@/lib/story/storyProgress';

export default function StoryDataDialog({ onClose }: { onClose: () => void }) {
  const input = useRef<HTMLInputElement>(null);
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
    try { writeStoryProgress(parseStoryFile(value)); setNote(t('data.imported')); }
    catch (error) { setNote(problem(error, 'saveFailed')); }
  }
  async function exportFile() {
    try {
      const saved = await saveToFile(formatStoryFile(readStoryProgress(window.localStorage)), storyFilename());
      setNote(saved ? t('data.saved', { name: saved.name }) : t('data.nothing'));
    } catch { setNote(t('data.exportFailed')); }
  }
  return <ImportDialog title={t('data.title')} className="data-dialog" onClose={onClose}>
    <div className="data-dialog-body">
      <p className="hint">{t('data.note')}</p>
      <div className="data-dialog-acts">
        <button type="button" className="ghost btn-sm" onClick={() => input.current?.click()}>{t('data.importFile')}</button>
        <button type="button" className="primary btn-sm" onClick={() => void exportFile()}>{t('data.export')}</button>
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
      <details className="data-dialog-paste"><summary>{t('data.paste')}</summary>
        <textarea className="planner-depot-text" rows={4} aria-label={t('data.text')} value={text} onChange={event => setText(event.target.value)} />
        <div className="data-dialog-acts">
          <button type="button" className="ghost btn-sm" disabled={!text.trim()} onClick={() => importText(text)}>{t('data.importText')}</button>
          <button type="button" className="ghost btn-sm" onClick={() => { try { setText(formatStoryFile(readStoryProgress(window.localStorage))); } catch { setNote(t('data.readFailed')); } }}>{t('data.getText')}</button>
        </div>
      </details>
      <p className="hint data-dialog-note" role="status">{note}</p>
    </div>
  </ImportDialog>;
}
