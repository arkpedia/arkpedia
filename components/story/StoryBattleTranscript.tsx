import { useEffect, useMemo, useState } from 'react';
import StyledSelect from '@/components/ui/StyledSelect';
import type { BattleStage } from '@/lib/story/storyBattle';
import { battleLine, battleTextFile, loadBattleText } from '@/lib/story/storyBattleText';
import { isStoryLanguage, storyLanguages, storyLanguageTags } from '@/lib/story/readerLanguage';
import { useStoryLanguagePreference } from './StoryReaderLanguage';
import { useDoctorName } from './StoryDoctorSetting';
import { useStoryWords } from './useStoryWords';
import styles from './ChapterDialog.module.css';

type Loaded = Awaited<ReturnType<typeof loadBattleText>>;

export default function StoryBattleTranscript({ stage, answers, answer }: {
  stage:BattleStage; answers:Record<number,string>; answer:(row:number, value:string) => void;
}) {
  const { t } = useStoryWords();
  const { language, selectLanguage } = useStoryLanguagePreference();
  const doctor = useDoctorName();
  const [ready, setReady] = useState(false);
  const [attempt, retry] = useState(0);
  const request = useMemo(() => ({ stage, language, attempt }), [stage, language, attempt]);
  const [result, setResult] = useState<{ request:typeof request; loaded:Loaded }>();
  // Read the local preference before fetching. A regional reader need
  // never request the English shard unless the requested edition fails.
  useEffect(() => { setReady(true); }, []);
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    loadBattleText(request.stage, request.language, controller.signal).then(loaded => {
      if (!controller.signal.aborted) setResult({ request, loaded });
    });
    return () => controller.abort();
  }, [request, ready]);
  const current = result?.request === request ? result : undefined;
  const loaded = current?.loaded;
  const unavailable = loaded && !battleTextFile(stage, language);
  const text = (value:string) => battleLine(value, loaded?.language ?? 'en', doctor);
  return <div data-battle-transcript={stage.id}>
    <div className={styles.battleHeader}>
      <strong>{t('chapter.inBattle')}</strong>
      <StyledSelect label={t('reader.storyLanguage')} value={language} align="end"
        options={storyLanguages.map(value => ({ value, label:t(`reader.${value}`) }))}
        onChange={value => { if (isStoryLanguage(value)) selectLanguage(value); }} />
    </div>
    {!current && <p role="status">{t('reader.languageLoading')}</p>}
    {current && loaded?.language !== language && <p role="status">
      {t(unavailable ? 'reader.languageMissing' : loaded ? 'reader.languageFailed' : 'chapter.battleFailed')}{' '}
      {!unavailable && <button className="ghost btn-sm" type="button" onClick={() => retry(n => n + 1)}>{t('reader.retry')}</button>}
    </p>}
    {loaded && <ol lang={storyLanguageTags[loaded.language]} className={styles.battleText}>
      {loaded.rows.map((row, i) => <li key={i}>
        {row.choices ? <fieldset>
          <legend>{t('reader.choice')}</legend>
          {row.choices.map(({ value, label }) => <button key={value} type="button" className="ghost"
            aria-pressed={answers[i] === value} data-battle-answer={value}
            onClick={() => answer(i, value)}>{text(label)}</button>)}
        </fieldset> : <>{row.speaker && <strong>{row.speaker}</strong>}<p>{text(row.text)}</p></>}
      </li>)}
    </ol>}
  </div>;
}
