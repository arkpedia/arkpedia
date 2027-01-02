import { useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import ImportDialog from '@/components/account/ImportDialog';
import XButton from '@/components/ui/XButton';
import { takeDialogueReturn, type DialogueReturn } from '@/lib/story/dialogueReturn';
import { takeNextGuide } from '@/lib/story/nextGuideReturn';
import { startGuide, type Guide } from '@/lib/story/storyNext';
import { saveStoryMark, useStoryMarks, type StoryMark } from '@/lib/story/storyMarks';
import { readingStats, type ShelfEntry, type ShelfFilters } from '@/lib/story/storyShelf';
import type { StoryChapters } from '@/lib/story/storyChapters';
import { useClientLayoutEffect } from '@/lib/ui/useClientLayoutEffect';
import { useStoryWords } from './useStoryWords';
import utility from './StoryUtility.module.css';
import StoryReadingStats from './StoryReadingStats';
import styles from './StoryLibraryTools.module.css';

const DialogueSearch = dynamic(() => import('./StoryDialogueSearch'));
const StoryNext = dynamic(() => import('./StoryNext'));

export function NextTool({ entries, matches, sections, filters }: {
  entries: ShelfEntry[]; matches: ShelfEntry[]; sections?: StoryChapters; filters: ShelfFilters;
}) {
  const { t } = useStoryWords();
  const launch = useRef<HTMLButtonElement>(null);
  const [guide, setGuide] = useState<Guide>();
  const recent = useRef<{ scope: string; guide: Guide }>(undefined);
  const scope = JSON.stringify(filters);
  useClientLayoutEffect(() => {
    const saved = takeNextGuide();
    if (!saved) return;
    launch.current?.focus({ preventScroll: true });
    setGuide(saved.guide);
    requestAnimationFrame(() => window.scrollTo({ top: saved.scroll, behavior: 'instant' }));
  }, []);
  const title = t('next.title');
  return <>
    <button type="button" ref={launch} title={title} aria-label={title} aria-haspopup="dialog"
      className={`btn-bare ${styles.next}`} onClick={event => {
        event.currentTarget.focus({ preventScroll: true });
        setGuide(recent.current?.scope === scope ? recent.current.guide : startGuide(filters));
      }}>
      {t('next.button')}<span aria-hidden="true">→</span>
    </button>
    {guide && createPortal(<ImportDialog title={title} className={`${utility.dialog} ${styles.guide}`} onClose={() => {
      recent.current = { scope, guide };
      setGuide(undefined);
    }}>
      <StoryNext entries={entries} matches={matches} sections={sections} guide={guide} change={setGuide} />
    </ImportDialog>, document.body)}
  </>;
}

export function ChapterMarks({ id }: { id: string }) {
  const { t } = useStoryWords();
  const name = useId();
  const first = useRef<HTMLInputElement>(null);
  const { later, stars } = useStoryMarks()[id] ?? { later: false, stars: 0 };
  const [failed, setFailed] = useState(false);
  function save(patch: Partial<StoryMark>) {
    const saved = saveStoryMark(id, patch);
    setFailed(!saved);
    return saved;
  }
  return <div className={styles.marks} role="group" aria-label={t('library.local')} title={t('library.local')}>
    <button type="button" className={`btn-bare ${styles.later}`} aria-pressed={later} onClick={() => save({ later: !later })}>
      <svg width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.8" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d={later ? 'm7 12 3.5 3.5 6.5-7' : 'M12 6v6l4 2'} />
      </svg>
      {t('library.later')}
    </button>
    <div className={styles.rating}>
      <div role="radiogroup" aria-label={t('library.myRating')}>
        {[1, 2, 3, 4, 5].map(value => {
          const label = t('library.stars', { count: value });
          return <label key={value} title={label} data-filled={value <= stars}>
            <input type="radio" name={name} ref={value === 1 ? first : undefined} value={value}
              aria-label={label} checked={stars === value} onChange={() => save({ stars: value })} />
            <svg width="19" height="19" viewBox="0 0 24 24" strokeWidth="1.6" stroke="currentColor" strokeLinejoin="round"
              fill={value <= stars ? 'currentColor' : 'none'} aria-hidden="true">
              <path d="m12 2 3 6.5 7 .9-5.2 5 1.4 7-6.2-3.5-6.2 3.5 1.4-7-5.2-5 7-.9z" />
            </svg>
          </label>;
        })}
      </div>
      <XButton dense label={t('library.clearRating')} title={t('library.clearRating')} disabled={!stars}
        onClick={() => { if (save({ stars: 0 })) first.current?.focus({ preventScroll: true }); }} />
    </div>
    {failed && <span role="alert">{t('library.saveFailed')}</span>}
  </div>;
}

export function ReadingTools({ entries, sections }: { entries: ShelfEntry[]; sections?: StoryChapters }) {
  const { t } = useStoryWords();
  const [open, setOpen] = useState<'stats' | 'dialogue' | DialogueReturn>();
  const launcher = useRef<HTMLButtonElement>(null);
  useClientLayoutEffect(() => {
    const saved = takeDialogueReturn();
    if (saved) {
      launcher.current?.focus({ preventScroll: true });
      setOpen(saved);
    }
  }, []);
  const title = t('library.stats');
  const search = t('dialogue.title');
  return <>
    <button type="button" ref={launcher} className={`btn-bare ${styles.search}`} title={search} aria-label={search} aria-haspopup="dialog"
      onClick={event => { event.currentTarget.focus({ preventScroll: true }); setOpen('dialogue'); }}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
        <path d="M10 17H7l-4 3V4h17v6M7 8h9m-9 4h3m10 7 3 3" />
        <circle cx="16.5" cy="15.5" r="4.5" />
      </svg>
      <span>{t('dialogue.short')}</span>
    </button>
    <button type="button" className="btn-bare story-density" title={title} aria-label={title} aria-haspopup="dialog"
      onClick={event => { event.currentTarget.focus({ preventScroll: true }); setOpen('stats'); }}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M3 21h18M5 18v-7m7 7V3m7 15V7" />
      </svg>
    </button>
    {open === 'stats' && <ImportDialog title={title} className={`${utility.dialog} ${styles.reading}`} onClose={() => setOpen(undefined)}>
      <StoryReadingStats entries={entries} sections={sections}><ReadingTable entries={entries} /></StoryReadingStats>
    </ImportDialog>}
    {open && open !== 'stats' && createPortal(
      <ImportDialog title={search} className={`${utility.dialog} ${styles.dialogue}`} onClose={() => setOpen(undefined)}>
        <DialogueSearch entries={entries} sections={sections} saved={open === 'dialogue' ? undefined : open}
          onRestored={() => setOpen('dialogue')} />
      </ImportDialog>, document.body)}
  </>;
}

function ReadingTable({ entries }: { entries: ShelfEntry[] }) {
  const { t } = useStoryWords();
  const { groups, total } = readingStats(entries);
  if (!groups.length) return <p className={utility.explanation}>{t('library.noStats')}</p>;
  const cells = (counts: typeof total) => <><td>{counts.read}</td><td>{counts.partial}</td><td>{counts.unread}</td></>;
  return <>
    <table className={styles.stats}>
      <caption>{t('library.statsScope')}</caption>
      <thead><tr>
        <th scope="col">{t('library.category')}</th>
        <th scope="col">{t('progress.read')}</th>
        <th scope="col">{t('chapter.started')}</th>
        <th scope="col">{t('progress.unread')}</th>
      </tr></thead>
      <tbody>{groups.map(([id, row]) => <tr key={id}>
        <th scope="row">{t(`category.${id}`)}</th>{cells(row)}
      </tr>)}</tbody>
      <tfoot><tr><th scope="row">{t('library.total')}</th>{cells(total)}</tr></tfoot>
    </table>
    <p className={utility.note}>{t('library.local')}</p>
  </>;
}
