import Link from 'next/link';
import { useEffect, useState } from 'react';
import Image from '@/components/content/ContentImage';
import { useListImage } from '@/components/content/ListThumbnail';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import MetaParts from '@/components/ui/MetaParts';
import SegmentedControl from '@/components/ui/SegmentedControl';
import StickyControls from '@/components/ui/StickyControls';
import { useTimingLabel } from '@/components/ui/useTimingQualifier';
import { bannerDisplayName } from '@/lib/gacha/bannerDisplayName';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import type { EventRowView } from '@/lib/schedule/eventRows';
import type { schedulePresentation } from '@/lib/schedule/schedulePresentation';
import type { PastScheduleEvent } from '@/lib/schedule/scheduleView';
import { codeNote, SCHEDULE_TEXT } from './strings';
import styles from './ScheduleEventList.module.css';

interface Props {
  upcoming: readonly EventRowView[];
  past: readonly PastScheduleEvent[];
  liveTiles: ReadonlySet<string>;
  showPast: boolean;
  presentation: ReturnType<typeof schedulePresentation>;
  onOpenBanner: (name: string) => void;
  onPeriodChange: (period: 'upcoming' | 'past') => void;
  onSync: () => void;
}

const ARCHIVE_BATCH = 24;
// Restore previously revealed rows before Back tries to restore scroll.
// Only the client effect writes this, so server renders start at one batch.
let rememberedPastVisible = ARCHIVE_BATCH;

function UpcomingDetails({ row }: { row: EventRowView }) {
  const text = useSiteText(SCHEDULE_TEXT);
  const qualifier = useTimingLabel();
  const official = useOfficialRecordNames();
  return (
    <>
      <span className={styles.date}>
        <MetaParts parts={[
          row.modeId ? text('list.launchDate', { date: row.dateRange }) : row.dateRange,
          /\d/.test(row.dateRange) ? qualifier(row.releaseTiming ?? (row.isPredicted ? 'estimated' : 'confirmed')) : null,
          row.modeId ? text('list.permanent') : null,
        ]} />
      </span>
      {row.featuredOperators.length > 0 && (
        <div className={styles.operators}>
          {row.featuredOperators.map(op => {
            const name = official.operatorName(op.name);
            return (
              <Image key={op.name} src={getOperatorIconPath(op)} alt={name} width={32} height={32}
                title={name} className={`tier-${op.rarity}`} />
            );
          })}
        </div>
      )}
    </>
  );
}

interface RowProps extends Pick<Props, 'presentation' | 'onOpenBanner'> {
  row: EventRowView | PastScheduleEvent;
  tile: boolean;
}

function ScheduleRow({ row, tile, presentation, onOpenBanner }: RowProps) {
  const text = useSiteText(SCHEDULE_TEXT);
  const { ready, ref } = useListImage(false);
  const current = 'isOngoing' in row ? row : null;
  const timingLabel = useTimingLabel();
  const own = presentation(row);
  const poster = own.art ?? row.poster;
  const content = (
    <>
      <div ref={ref} className={styles.poster} data-waiting={!ready || undefined}>
        {poster
          ? <Image src={poster} alt="" fill sizes={tile ? '(max-width: 1099px) 100vw, 620px' : '220px'}
              style={{ objectFit: current?.modeId ? 'contain' : 'cover' }} />
          : <span className="art-placeholder" aria-hidden="true">{text('list.noArt')}</span>}
        {current?.isOngoing && (
          <span className={`badge-live ${styles.badge}`}>{current.modeId ? text('list.launch') : text('list.live')}</span>
        )}
      </div>
      <div className={styles.info}>
        <span className={styles.name} lang={own.name ? own.lang : undefined}>
          {own.name ?? (current?.bannerName ? bannerDisplayName(row.name) : row.name)}
        </span>
        {'isOngoing' in row
          ? <UpcomingDetails row={row} />
          : <time className={styles.date} dateTime={new Date(row.start).toISOString()}><MetaParts parts={[codeNote(text, row.dateRange), timingLabel(row.releaseTiming)]} /></time>}
      </div>
    </>
  );

  return (
    <div className={tile ? 'events-row is-live' : 'events-row'}>
      {current?.bannerName
        ? <button type="button" className={`${styles.main} btn-bare`} onClick={() => onOpenBanner(row.name)}>{content}</button>
        : <Link prefetch={false} href={`/events/${encodeURIComponent(row.name)}`} className={styles.main}>{content}</Link>}
      {current?.pullBannerName && (
        <Link prefetch={false} className={`ghost btn-sm ${styles.plan}`} href={{ pathname: '/pull-planner', query: { banner: current.pullBannerName } }}>
          {text('list.planPulls')}
        </Link>
      )}
    </div>
  );
}

export default function ScheduleEventList({ upcoming, past, liveTiles, showPast, presentation, onOpenBanner, onPeriodChange, onSync }: Props) {
  const text = useSiteText(SCHEDULE_TEXT);
  const [pastVisible, setPastVisible] = useState(() => rememberedPastVisible);
  useEffect(() => { rememberedPastVisible = pastVisible; }, [pastVisible]);
  const rows = showPast ? past.slice(0, pastVisible) : upcoming;

  return (
    <section className="op-section" aria-label={text('list.label')}>
      <StickyControls className={styles.controls}>
        <SegmentedControl<'upcoming' | 'past'>
          label={text('list.period')}
          options={[{ value: 'upcoming', label: text('list.upcoming') }, { value: 'past', label: text('list.past') }]}
          value={showPast ? 'past' : 'upcoming'}
          onChange={period => {
            onPeriodChange(period);
            setPastVisible(ARCHIVE_BATCH);
          }}
        />
        <button type="button" className="ghost" aria-label={text('list.syncLabel')} aria-haspopup="dialog" onClick={onSync}>
          {text('list.sync')}<span className={styles.syncDetail}>{text('list.syncDetail')}</span>
        </button>
        <p className="hint">{showPast ? text('list.countPast', { count: past.length }) : text('list.countUpcoming', { count: upcoming.length })}</p>
      </StickyControls>
      {rows.length > 0 ? (
        <div className={styles.list}>
          {rows.map(row => (
            <ScheduleRow key={row.name} row={row} tile={!showPast && liveTiles.has(row.name)}
              presentation={presentation} onOpenBanner={onOpenBanner} />
          ))}
        </div>
      ) : showPast ? (
        <p className="hint">{text('list.noPast')}</p>
      ) : (
        <div className="waiting-box"><h2>{text('list.noUpcoming')}</h2></div>
      )}
      {showPast && past.length > 0 && (
        <LoadOnScroll shown={rows.length} total={past.length} onMore={() => setPastVisible(count => count + ARCHIVE_BATCH)} />
      )}
    </section>
  );
}
