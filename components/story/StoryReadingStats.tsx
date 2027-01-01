import { useMemo, useState, type ReactNode } from 'react';
import type { StoryChapters } from '@/lib/story/storyChapters';
import { useStoryProgress } from '@/lib/story/storyProgress';
import { hasStoryWords, readingDays, readingMinutes, readingWords, validDailyMinutes } from '@/lib/story/storyReadingStats';
import type { ShelfEntry } from '@/lib/story/storyShelf';
import { defaultWordsPerMinute } from '@/lib/story/storyWordCount.mjs';
import { useStoryWords } from './useStoryWords';
import styles from './StoryLibraryTools.module.css';

const number = new Intl.NumberFormat('en');

export default function StoryReadingStats({ entries, sections, children }: {
  entries: ShelfEntry[]; sections?: StoryChapters; children: ReactNode;
}) {
  const { t } = useStoryWords();
  const progress = useStoryProgress();
  const [estimate, setEstimate] = useState(false);
  const [speed, setSpeed] = useState(String(defaultWordsPerMinute));
  const [daily, setDaily] = useState('20');
  const stats = useMemo(() => hasStoryWords && sections ? readingWords(entries, sections, progress) : null,
    [entries, sections, progress]);
  if (!stats?.groups.length) return children;
  const { groups, longest, total } = stats;
  const wpm = Number(speed);
  const full = readingMinutes(total.words, wpm);
  const left = readingMinutes(total.words - total.read, wpm);
  const days = readingDays(left, Number(daily));
  function duration(minutes?: number) {
    if (minutes === undefined) return '—';
    return minutes < 60 ? t('stats.minutes', { minutes }) :
      t('stats.duration', { hours: Math.floor(minutes / 60), minutes: minutes % 60 });
  }
  const cells = (row: typeof total) => <>
    <td>{number.format(row.words)}</td>
    <td>{number.format(row.read)}</td>
    <td>{duration(readingMinutes(row.words - row.read, wpm))}</td>
  </>;
  return <>
    <div className={styles.views} role="group" aria-label={t('library.stats')}>
      <button type="button" className="btn-bare" aria-pressed={!estimate} onClick={() => setEstimate(false)}>{t('stats.titles')}</button>
      <button type="button" className="btn-bare" aria-pressed={estimate} onClick={() => setEstimate(true)}>{t('stats.estimate')}</button>
    </div>
    {!estimate ? children : <>
      <div className={styles.pace}>
        <label>{t('stats.wpm')}
          <input type="number" min="1" step="1" inputMode="numeric" autoComplete="off" value={speed}
            aria-invalid={full === undefined} onChange={event => setSpeed(event.target.value)} />
        </label>
        <label>{t('stats.daily')}
          <input type="number" min="1" max="1440" step="1" inputMode="numeric" autoComplete="off" value={daily}
            aria-invalid={!validDailyMinutes(Number(daily))} onChange={event => setDaily(event.target.value)} />
        </label>
      </div>
      <p className={styles.estimate} role="status">
        {full === undefined ? t('stats.invalidSpeed') : days === undefined ? t('stats.invalidDay') :
          <><strong>{days ? t('stats.remaining', { days, shown: number.format(days) }) : t('stats.complete')}</strong> · {t('stats.all', { time: duration(full) })}</>}
      </p>
      <table className={`${styles.stats} ${styles.words}`}>
        <caption>{t('stats.source')}</caption>
        <thead><tr>
          <th scope="col">{t('stats.category')}</th>
          <th scope="col">{t('stats.words')}</th>
          <th scope="col">{t('progress.read')}</th>
          <th scope="col">{t('stats.left')}</th>
        </tr></thead>
        <tbody>{groups.map(([id, group]) => <tr key={id}>
          <th scope="row">{t(`category.${id}`)}</th>{cells(group)}
        </tr>)}</tbody>
        <tfoot><tr><th scope="row">{t('library.total')}</th>{cells(total)}</tr></tfoot>
      </table>
      {!!longest.length && <details className={styles.longest}>
        <summary>{t('stats.longest')}</summary>
        <ol>{longest.map(({ entry, words }) => <li key={entry.id}>
          <span lang={entry.lang}>{entry.name}</span>
          <span>{number.format(words)} · {duration(readingMinutes(words, wpm))}</span>
        </li>)}</ol>
      </details>}
    </>}
  </>;
}
