import { useEffect, useRef, useState } from 'react';
import StyledSelect from '@/components/ui/StyledSelect';
import { dialogueRows, type DialogueRow, type DialogueSection, type DialogueSource } from '@/lib/story/dialogueSearch';
import { dialogueSource } from '@/lib/story/dialogueSearchSource';
import { isStoryLanguage, storyLanguages, storyLanguageTags, type StoryLanguage } from '@/lib/story/storyLanguages';
import type { StoryAnswers } from '@/lib/story/storyChoices';
import { useStoryWords } from './useStoryWords';
import styles from './StoryDialogueSearch.module.css';

type Selection = { target: DialogueSection; revision: string; answers: StoryAnswers; row: DialogueRow };

/** A comparison is an explicit, one-line lookup. Never change the reader's
 * preferred language or submit the search term to a translation service. */
export default function DialogueComparison({ edition, ...props }: Selection & { edition: StoryLanguage }) {
  const { t } = useStoryWords();
  const [language, selectLanguage] = useState<StoryLanguage | ''>('');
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
    <StyledSelect label={t('dialogue.language')} value={language} options={[
      { value:'', label:t('dialogue.choose') },
      ...storyLanguages.filter(value => value !== edition).map(value => ({ value, label:t(`reader.${value}`) })),
    ]} onChange={value => { if (value === '' || isStoryLanguage(value)) selectLanguage(value); }} />
    {language && <ComparisonLine key={language} {...props} language={language} />}
  </div>;
}

function ComparisonLine({ target, row, revision, answers, language }: Selection & { language: StoryLanguage }) {
  const { t } = useStoryWords();
  const [source, setSource] = useState<DialogueSource | null>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    dialogueSource(controller.signal, language)(target).catch(() => null).then(value => {
      if (!controller.signal.aborted) setSource(value?.revision === revision ? value : null);
    });
    return () => controller.abort();
  }, [attempt, target, revision, language]);
  if (source === null) return <p role="status">
    {t('reader.languageFailed')}{' '}
    <button type="button" className="ghost btn-sm" onClick={() => {
      setSource(undefined); setAttempt(value => value + 1);
    }}>{t('reader.retry')}</button>
  </p>;
  if (!source) return <p role="status">{t('reader.languageLoading')}</p>;
  const local = source.notice !== 'missing' && source.notice !== 'mismatch' && !source.english?.has(row.index)
    ? dialogueRows(source.lines, answers).find(line => line.line === row.line && line.index === row.index) : undefined;
  if (!local) return <p role="status">{t('dialogue.missing')}</p>;
  return <>
    {source.notice === 'reflowed' && <p>{t('reader.languageReflowed')}</p>}
    <div role="status" lang={storyLanguageTags[language]}>{local.caption && <em>{local.caption} </em>}{local.speaker && <strong>{local.speaker} </strong>}{local.text}</div>
  </>;
}
