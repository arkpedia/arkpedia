import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { ENDFIELD_POLL } from '@/lib/polls/endfield';
import { endfieldResults, endfieldPercent } from '@/lib/polls/endfield-results';
import { pullIntent, type Ballot, type PollBanner } from '@/lib/polls/pull-poll';
import { resultChoices } from '@/lib/polls/pull-poll-share';
import { usePullPollResults } from '@/lib/polls/usePullPollResults';
import { BannerArt } from './PullPollVisuals';
import { POLLS_TEXT } from './strings';
import styles from './EndfieldPollResults.module.css';

/** Mounted only for closed polls with public results, in either directory section. */
export function EndfieldResultPreview({ banners }: { banners: PollBanner[] }) {
  const { result, error } = usePullPollResults(ENDFIELD_POLL);
  const text = useSiteText(POLLS_TEXT);
  const leaders = endfieldResults(banners, result?.banners ?? []).filter(item => item.rank).slice(0, 3);
  return <div className={styles.preview}>
    {leaders.length ? <>
      <span className="label-tag">{text('results.highestPullRates')}</span>
      <div className={styles.leaders}>
        {leaders.map(({ banner, row, rank }) => row && <figure key={banner.id}>
          <BannerArt banner={banner} portraits={{}}/>
          <figcaption><span>#{rank}</span> <strong>{endfieldPercent(row.pull, row.answers)}%</strong></figcaption>
        </figure>)}
      </div>
    </> : <span role="status" className="hint">{text(error ? 'resultsError.loadFailed' : result ? 'results.noEntries' : 'results.loading')}</span>}
  </div>;
}

type ResultGridProps = {
  rows: ReturnType<typeof endfieldResults>;
  detailed: boolean;
  ballot: Ballot;
};

export function EndfieldResultGrid({ rows, detailed, ballot }: ResultGridProps) {
  const text = useSiteText(POLLS_TEXT);
  const locale = useSiteLocale();
  return <div className={styles.grid}>
    {rows.map(({ banner, row, rank }) => {
      const mine = pullIntent(ballot[banner.id]);
      const choices = row?.answers ? resultChoices(row) : [];
      return <article key={banner.id} className={`panel ${styles.card}`} aria-label={text('results.bannerLabel', { banner: banner.name })}>
        <BannerArt banner={banner} portraits={{}}/>
        {row?.answers ? <>
          <div className={styles.bar} aria-hidden="true">
            {choices.map(({ choice, count }) => <span key={choice} data-choice={choice} style={{ width: `${100 * count / row.answers}%` }}/>)}
          </div>
          <dl className={styles.split}>
            {choices.map(({ choice, count }) => <div key={choice} data-choice={choice}>
              <dt>{text(`choice.${choice}`)}</dt>
              <dd><strong>{endfieldPercent(count, row.answers)}%</strong>{detailed && <span>{count.toLocaleString(locale)}</span>}</dd>
            </div>)}
          </dl>
        </> : null}
        <div className={styles.meta}>
          {rank && <strong>#{rank}</strong>}
          <span className={`hint ${styles.answers}`}>{row?.answers ? text('image.answers', { answers: row.answers, n: row.answers.toLocaleString(locale) }) : text('image.noAnswers')}</span>
          {mine && <span className="poll-your-choice" data-stamp={mine}>{text('results.you', { choice: text(`mine.${mine}`) })}</span>}
        </div>
      </article>;
    })}
  </div>;
}
