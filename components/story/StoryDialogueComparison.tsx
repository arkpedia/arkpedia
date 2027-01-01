import { useEffect, useRef, useState } from 'react';
import StyledSelect from '@/components/ui/StyledSelect';
import { dialogueRows, type DialogueRow, type DialogueSection, type DialogueSource } from '@/lib/story/dialogueSearch';
import { dialogueSource } from '@/lib/story/dialogueSearchSource';
import { isStoryLanguage, storyLanguages, type StoryLanguage } from '@/lib/story/readerLanguage';
import type { StoryAnswers } from '@/lib/story/storyChoices';
import { useRegionalScript } from './StoryReaderLanguage';
import { useStoryWords } from './useStoryWords';
import styles from './StoryDialogueSearch.module.css';

type Selection = { target: DialogueSection; revision: string; answers: StoryAnswers; row: DialogueRow };

/** A comparison is an explicit, one-line lookup. Never change the reader's
 * preferred language or submit the search term to a translation service. */
export default function DialogueComparison(props: Selection) {
  const { t } = useStoryWords();
  const [language, selectLanguage] = useState<StoryLanguage>('en');
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = panel.current;
    if (!el) return;
    // Both the language picker and its response can appear below the fold.
    const observer = new ResizeObserver(() => el.scrollIntoView({ block: 'nearest' }));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return <div ref={panel} className={styles.comparison}>
    <p>{t('dialogue.languageInfo')}</p>
    <StyledSelect label={t('dialogue.language')} value={language} options={storyLanguages.map(value => ({
      value, label: value === 'en' ? t('dialogue.choose') : t(`reader.${value}`),
    }))} onChange={value => { if (isStoryLanguage(value)) selectLanguage(value); }} />
    {language !== 'en' && <ComparisonLine {...props} language={language} selectLanguage={selectLanguage} />}
  </div>;
}

function ComparisonLine({ target, row, revision, answers, language, selectLanguage }: Selection & {
  language: StoryLanguage; selectLanguage: (language: StoryLanguage) => void;
}) {
  const { t } = useStoryWords();
  const [source, setSource] = useState<DialogueSource | null>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    dialogueSource(controller.signal)(target).catch(() => null).then(value => {
      if (!controller.signal.aborted) setSource(value?.revision === revision ? value : null);
    });
    return () => controller.abort();
  }, [attempt, target, revision]);
  const result = useRegionalScript(source?.lines, revision, target.id, target.part, source?.path ?? '', { language, selectLanguage });
  if (source === null || result.status === 'reader.languageFailed') return <p role="status">
    {t('reader.languageFailed')}{' '}
    <button type="button" className="ghost btn-sm" onClick={() => {
      if (source) result.retry();
      else { setSource(undefined); setAttempt(value => value + 1); }
    }}>{t('reader.retry')}</button>
  </p>;
  if (!source || result.status === 'reader.languageLoading') return <p role="status">{t('reader.languageLoading')}</p>;
  const local = result.lines && result.text.tag !== 'en' && !result.text.fallback.has(row.index)
    ? dialogueRows(result.lines, answers).find(line => line.line === row.line && line.index === row.index) : undefined;
  if (!local) return <p role="status">{t('dialogue.missing')}</p>;
  return <>
    {result.status && <p>{t(result.status)}</p>}
    <div role="status" lang={result.text.tag}>{local.caption && <em>{local.caption} </em>}{local.speaker && <strong>{local.speaker} </strong>}{local.text}</div>
  </>;
}
