import { useState } from 'react';
import dynamic from 'next/dynamic';
import ImportDialog from '@/components/account/ImportDialog';
import type { BattleStage } from '@/lib/story/storyBattle';
import { useStoryWords } from './useStoryWords';
import styles from './ChapterDialog.module.css';

const Transcript = dynamic(() => import('./StoryBattleTranscript'), { ssr:false });

/** The stage stays mounted while its transcript is closed, keeping answers
 * for this chapter visit only. No reader position or progress writes. */
export function StoryBattle({ stage, match, title, lang }: {
  stage:BattleStage; match:boolean; title?:string; lang?:string;
}) {
  const { t } = useStoryWords();
  const [open, setOpen] = useState(false);
  const [answers, setAnswers] = useState<Record<number,string>>({});
  const name = stage.code + ' · ' + (title || stage.title);
  return <>
    <button type="button" className={'btn-bare ' + styles.battle} aria-haspopup="dialog"
      data-story-battle={stage.id} data-story-match={match || undefined}
      onClick={event => {
        // Touch and WebKit clicks need an explicit origin for modal focus restoration.
        event.currentTarget.focus({ preventScroll:true });
        setOpen(true);
      }}>
      <strong>{t('chapter.inBattle')}</strong>
      <span lang={title ? lang : 'en'}>{name}</span>
      <span aria-hidden="true">›</span>
    </button>
    {open && <ImportDialog className={styles.transcript} title={name} titleLang={title ? lang : 'en'} onClose={() => setOpen(false)}>
      <Transcript stage={stage} answers={answers}
        answer={(row, value) => setAnswers(current => ({ ...current, [row]:value }))} />
    </ImportDialog>}
  </>;
}
