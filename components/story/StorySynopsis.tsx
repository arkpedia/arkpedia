import { useEffect, useState } from 'react';
import { storyLanguageTags, type StoryLanguage } from '@/lib/story/storyLanguages';
import { hasStorySynopsis, loadStorySynopsis, type SynopsisAddress, type SynopsisResult } from '@/lib/story/storySynopses';
import { cleanStoryText } from '@/lib/story/storyText';
import { useStoryWords } from './useStoryWords';
import styles from './ChapterDialog.module.css';

type Props = SynopsisAddress & { language:StoryLanguage };

function SynopsisText({ id, index, path, revision, summary, language }:Props) {
  const { t } = useStoryWords();
  const [result,setResult] = useState<SynopsisResult>();
  const [attempt,retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    loadStorySynopsis({ id, index, path, revision, summary }, language, controller.signal).then(value => {
      if (!controller.signal.aborted) setResult(value || { language:'en', notice:'failed' });
    });
    return () => controller.abort();
  }, [id,index,path,revision,summary,language,attempt]);
  if (!result) return <div role="status">{t('chapter.synopsisLoading')}</div>;
  return <>
    {result.notice && <div role="status">
      {t(!result.text ? 'chapter.synopsisUnavailable' : result.notice === 'missing'
        ? 'chapter.synopsisMissing' : 'chapter.synopsisFailed')}
      {result.notice === 'failed' && <button type="button" onClick={() => {
        setResult(undefined);
        retry(n => n + 1);
      }}>{t('reader.retry')}</button>}
    </div>}
    {result.text && <p lang={storyLanguageTags[result.language]}>{cleanStoryText(result.text)}</p>}
  </>;
}

/** Native find-in-page can reveal a bundled English paragraph even when
 * collapsed. Other editions and archive additions load only on opening. */
export function StorySynopsis(props:Props) {
  const { t } = useStoryWords();
  const [open,setOpen] = useState(false);
  if (!hasStorySynopsis(props)) return null;
  return <details className={styles.synopsis} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{t('chapter.synopsis')}</summary>
    {props.language === 'en' && props.summary ? <p lang="en">{cleanStoryText(props.summary)}</p>
      : open && <SynopsisText key={[props.id,props.index,props.language,props.path,props.revision].join(':')} {...props} />}
  </details>;
}
