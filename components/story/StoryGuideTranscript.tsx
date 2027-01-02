import { Fragment, useContext, useEffect, useMemo, useState } from 'react';
import { storyLanguages, storyLanguageTags } from '@/lib/story/readerLanguage';
import { battleLine } from '@/lib/story/storyBattleText';
import { loadGuide } from '@/lib/story/storyGuide';
import { useDoctorName } from './StoryDoctorSetting';
import { StoryTextContext } from './StoryReaderLanguage';
import { useStoryWords } from './useStoryWords';
import styles from './StoryGuideTranscript.module.css';

type Loaded = Awaited<ReturnType<typeof loadGuide>>;
const sections = ['first','transition','second'] as const;

export default function StoryGuideTranscript() {
  const { t } = useStoryWords();
  const { tag } = useContext(StoryTextContext);
  const language = storyLanguages.find(id => storyLanguageTags[id] === tag) ?? 'en';
  const doctor = useDoctorName();
  const [section, setSection] = useState<typeof sections[number]>('first');
  const [attempt, retry] = useState(0);
  const request = useMemo(() => ({ language,attempt }), [language,attempt]);
  const [result, setResult] = useState<{ request:typeof request; loaded:Loaded }>();
  useEffect(() => {
    const controller = new AbortController();
    loadGuide(request.language,controller.signal).then(loaded => {
      if (!controller.signal.aborted) setResult({ request, loaded });
    });
    return () => controller.abort();
  }, [request]);
  const current = result?.request === request ? result : undefined;
  const loaded = current?.loaded;
  const groups = section === 'transition' ? ['after','restart'] as const : [section];
  const lang = loaded && storyLanguageTags[loaded.language];
  return <section className={styles.guide} data-guide-transcript={section} aria-label={t('guide.section')}>
    {!current && <p role="status">{t('reader.languageLoading')}</p>}
    {current && loaded?.language !== language && <p role="status">
      {t(loaded ? 'reader.languageFailed' : 'guide.failed')}{' '}
      <button className="ghost btn-sm" type="button" onClick={() => retry(n => n+1)}>{t('reader.retry')}</button>
    </p>}
    {loaded && <>
      <p>{t('guide.about')}</p>
      <div className={styles.parts} role="group" aria-label={t('guide.section')}>
        {sections.map(id => <button key={id} type="button" className="ghost btn-sm"
          aria-pressed={section === id} onClick={() => setSection(id)}>{t(`guide.${id}`)}</button>)}
      </div>
      <div key={section} className={styles.text} tabIndex={0} role="region" aria-label={t(`guide.${section}`)}>
        {section === 'transition' && <p>{t('guide.branches')}</p>}
        {groups.map(key => <Fragment key={key}>
          {(key === 'after' || key === 'restart') && <h3>{t(`guide.${key}`)}</h3>}
          <ol data-guide-group={key}>
            {loaded.groups[key].flatMap(part => part.rows.map((row,i) => <li key={part.path + i}>
              <strong lang={lang}>{row.speaker}</strong>
              {row.instruction && <span className={styles.hint}>{t('guide.instruction')}</span>}
              <p lang={lang}>{row.runs.map((run,n) => n % 2 ? <b key={n}>{run}</b> : battleLine(run,loaded.language,doctor))}</p>
            </li>))}
          </ol>
        </Fragment>)}
      </div>
    </>}
  </section>;
}
