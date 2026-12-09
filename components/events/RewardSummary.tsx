import type { EventWelfareOperator } from '@/lib/pulls/freeRewards';
import type { Skin } from '@/lib/skins/skinTypes';
import { useEffect, useState } from 'react';
import { RewardClick } from './RewardDetails';
import Image from '@/components/content/ContentImage';
import { eventTitle } from '@/lib/events/eventName.mjs';
import type { RewardSummary as Summary, SummaryItem } from '@/lib/events/rewardSummary';
import { withRewardRowTotal } from '@/lib/events/rewardRowTotals';
import { WISHING_WALL_ORUNDUM } from '@/lib/events/tableRewards';
import RewardImageDialog from './RewardImageDialog';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { EVENT_TEXT } from './strings';
import { useRewardLabel } from './useRewardLabel';

const EMPTY_SKINS: Skin[] = [];
const EMPTY_WELFARE: EventWelfareOperator[] = [];
const IMAGE_HASH = '#rewards/image';
const DAILY_FREE_ROLL = 'Daily free headhunting roll';

/* The page and saved infographic share the same reward totals. */
const fmt = (n: number) => n.toLocaleString('en-US');
const WIDE = 10;
/** A row's total: its value and unit (lib/events/rewardRowTotals.ts names two units). */
function totalLine(total: { value: number; unit: string }, text: ReturnType<typeof useSiteText<typeof EVENT_TEXT.messages>>): string {
  const value = total.value.toLocaleString('en-US', { maximumFractionDigits: 2 });
  if (total.unit === 'EXP') return text('summary.totalExp', { value });
  if (total.unit === 'pulls · incl. OP') return text('summary.totalPulls', { value });
  return text('summary.total', { value, unit: total.unit });
}
function packed<T extends { items: unknown[] }>(rows: T[]): T[] {
  return [...rows.filter((row) => row.items.length <= WIDE), ...rows.filter((row) => row.items.length > WIDE)];
}
function Tile({ item }: { item: SummaryItem }) {
  const isDailyRoll = item.name === DAILY_FREE_ROLL;
  const isWishingAvg = item.name === WISHING_WALL_ORUNDUM;
  const officialNames = useOfficialRecordNames();
  const text = useSiteText(EVENT_TEXT);
  const shown = officialNames.operatorName(item.name);
  return (
    <RewardClick name={item.name} className="reward-summary-tile">
      {item.iconPath ? (
        <span className="reward-summary-tile-icon">
          <Image src={item.iconPath} alt="" width={40} height={40} />
          {isDailyRoll && (
            <span className="reward-summary-tile-daily" aria-hidden="true">{text('summary.daily')}</span>
          )}
          {isWishingAvg && (
            <span className="reward-summary-tile-avg" aria-hidden="true">{text('summary.avg')}</span>
          )}
          <span className="visually-hidden">{shown}</span>
        </span>
      ) : (
        <span className="reward-summary-tile-name"><span lang={shown !== item.name ? officialNames.lang : undefined}>{shown}</span></span>
      )}
      <b>{isWishingAvg ? `~${fmt(item.count)}` : `×${fmt(item.count)}`}</b>
    </RewardClick>
  );
}

export function RewardSummaryCard({ eventName, summary, artwork, rewardNote, skins = EMPTY_SKINS, welfare = EMPTY_WELFARE }: { welfare?: EventWelfareOperator[]; skins?: Skin[]; eventName: string; summary: Summary; artwork?: string | null; rewardNote?: string | null }) {
  const [imageOpen, setImageOpen] = useState(false);
  const text = useSiteText(EVENT_TEXT);
  const rewardLabel = useRewardLabel();
  const title = eventTitle(eventName);
  useEffect(() => {
    const follow = () => setImageOpen(window.location.hash === IMAGE_HASH);
    follow();
    window.addEventListener('hashchange', follow);
    return () => window.removeEventListener('hashchange', follow);
  }, [eventName]);
  function showImage(open: boolean) {
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}${open ? IMAGE_HASH : '#rewards'}`);
    setImageOpen(open);
  }

  return (
    <div className="reward-summary">
      <div className="reward-summary-actions">
        <span className="hint">{text('summary.free', { sources: summary.sources.map(rewardLabel).join(' + ') })}</span>
        <span className="reward-summary-buttons">
          <button type="button" className="btn btn-icon" onClick={() => showImage(true)} aria-label={text('summary.fullscreen')} title={text('summary.fullscreen')} aria-haspopup="dialog">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M8 3H3v5m13-5h5v5M3 16v5h5m13-5v5h-5" /></svg>
          </button>
        </span>
      </div>
      <div className="reward-summary-table">
        {packed(summary.rows).map((rawRow) => {
          const row = withRewardRowTotal(rawRow);
          return (
            <div key={row.label} className="panel reward-summary-row">
              <span className="reward-summary-row-head">
                <span className="reward-summary-label">{rewardLabel(row.label)}</span>
                {row.total && (
                  <span className="reward-summary-total">
                    {totalLine(row.total, text)}
                  </span>
                )}
              </span>
              <span className="reward-summary-items">{row.items.map((item) => <Tile key={item.name} item={item} />)}</span>
            </div>
          );
        })}
      </div>
      {imageOpen && <RewardImageDialog title={title} summary={summary} artwork={artwork} rewardNote={rewardNote} skins={skins} welfare={welfare} onClose={() => showImage(false)} />}
    </div>
  );
}
