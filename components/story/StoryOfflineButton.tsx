import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import ImportDialog from '@/components/account/ImportDialog';
import type { StoryEpisode } from '@/lib/story/nativeStory';
import { offlineFilename, offlineHtml, offlineTranscript, type OfflineSource } from '@/lib/story/storyOffline';
import { downloadBlob } from '@/lib/ui/downloadBlob';
import { useStoryWords } from './useStoryWords';
import styles from './StoryOfflineButton.module.css';
import utility from './StoryUtility.module.css';

type Props = OfflineSource & { id: string; section: StoryEpisode; title: string };

export default function StoryOfflineButton(props: Props) {
  const { t } = useStoryWords();
  const [open, setOpen] = useState(false);
  const label = t('offline.title');
  return <>
    <button type="button" className={`ghost btn-sm ${styles.trigger}`} aria-label={label} title={label}
      aria-haspopup="dialog" onClick={event => { event.currentTarget.focus({ preventScroll: true }); setOpen(true); }}>
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
        <path d="M3 16v5h18v-5M12 3v13M6 10l6 6 6-6" />
      </svg>
      <span>{t('offline.short')}</span>
    </button>
    {open && createPortal(<ImportDialog title={label} className={utility.dialog} onClose={() => setOpen(false)}>
      <OfflineOptions {...props} />
    </ImportDialog>, document.body)}
  </>;
}

function OfflineOptions({ id, title, section, getLines, answers, position, tag, fallback }: Props) {
  const { t } = useStoryWords();
  const [note, setNote] = useState('');
  const data = useMemo(() => {
    try { return offlineTranscript({ getLines, answers, position, tag, fallback }); }
    catch { return null; }
  }, [getLines, answers, position, tag, fallback]);
  if (!data) return <p role="alert">{t('offline.failed')}</p>;
  const side = section.tag === 'before' || section.tag === 'after' ? t(`chapter.${section.tag}`) : undefined;
  const name = [section.code, section.title, side].filter(Boolean).join(' · ') || t('chapter.partNumber', { number: section.index + 1 });
  const scope = t('offline.scope', { language: t(`reader.${data.language}`) });
  const through = t('offline.through', { number: data.through });
  const entire = t('offline.entire');
  const remaining = position + 1 < data.rows.length;
  const save = (all: boolean) => {
    try {
      const filename = offlineFilename(id, section.index, data, all);
      const file = offlineHtml(data, {
        title, section: name, scope, range: all ? entire : through,
        choice: t('offline.choice'), unanswered: t('offline.unanswered'), english: t('reader.en'),
      }, all);
      downloadBlob(new Blob([file], { type: 'text/html;charset=utf-8' }), filename);
      setNote(t('offline.started', { name: filename }));
    } catch { setNote(t('offline.failed')); }
  };
  return <div className={utility.transfer}>
    <strong className={styles.section}>{title} · {name}</strong>
    <p className={utility.note}>{scope}</p>
    <p className={utility.explanation}>{t('offline.info')}</p>
    {remaining && <p className={utility.note}>{t('offline.spoilers')}</p>}
    <div className={utility.actions}>
      <button type="button" className={`btn-bare ${utility.primary}`} onClick={() => save(!remaining)}>{remaining ? through : entire}</button>
      {remaining && <button type="button" className="btn-bare" onClick={() => save(true)}>{entire}</button>}
    </div>
    <p className={utility.note} role="status">{note}</p>
  </div>;
}
