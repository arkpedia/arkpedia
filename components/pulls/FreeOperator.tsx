import Link from 'next/link';
import Image from '@/components/content/ContentImage';
import type { OperatorPreviewItem } from '@/components/operators/OperatorPreview';
import { freeRewardLabel, welfareCardParts, type FreeReward, type LockedReason } from '@/lib/pulls/freeRewards';
import { regionalDate } from '@/lib/time/regional';
import type { GameServer } from '@/lib/time/servers.mjs';
import s from '@/styles/reward-tracker/RewardTracker.module.css';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useCallback } from 'react';
import { PULLS_TEXT } from './strings';

/* The site's operator quick preview, as recruitment opens it: loaded when first opened. */
export { LazyOperatorPreview as FreeOperatorPreview } from '@/components/operators/LazyOperatorPreview';

const STARS = ['one', 'two', 'three', 'four', 'five', 'six'];
/** What the preview needs of a free operator. Its rarity is the release's, or for one built
 *  before rarity was kept, the folder its icon is in (rewardIcons: `/five-star-icons/`). */
export function freeOperatorPreview(item: FreeReward['rewards'][number], icon: string | undefined): OperatorPreviewItem {
  const folder = icon ? STARS.indexOf(/^\/(\w+)-star-icons\//.exec(icon)?.[1] ?? '') + 1 : 0;
  return { name: item.name, icon: icon ?? '', rarity: item.rarity ?? (folder || 6) };
}

/** A free reward row's name as its tick is labelled (freeRewardLabel): the record's, or the
 *  page's own words for the welcome mail. */
export function useFreeRewardLabel() {
  const text = useSiteText(PULLS_TEXT);
  return useCallback((reward: FreeReward) => {
    const label = freeRewardLabel(reward);
    return label.kind === 'welcomeMail' ? text('free.welcomeMail') : label.name;
  }, [text]);
}

/** A free operator, its icon and name: a button that opens its preview. */
export function FreeOperatorButton({ item, icon, onPreview }: { item: FreeReward['rewards'][number]; icon?: string; onPreview: (item: OperatorPreviewItem) => void }) {
  const text = useSiteText(PULLS_TEXT);
  return <button type="button" className="btn-bare free-operator" aria-haspopup="dialog" aria-label={text('free.preview', { operator: item.name })} onClick={() => onPreview(freeOperatorPreview(item, icon))}>
    {icon && <Image src={icon} width={36} height={36} alt="" />}<span>{item.name}</span>
  </button>;
}

/** A welfare operator as a picture card (the icon edged in its rarity, as the site's operator
 *  tiles are; the name; the task; where it comes from, on a quieter line) that opens the
 *  operator's preview, and its event's page as a small link of its own beside it (a link
 *  inside the button would be invalid). Its text is the row's, by welfareCardFacts, wherever
 *  it is shown: the Reward Tracker's overview, and the Free rewards tab's Welfare operators,
 *  which passes `claim` for the row's tick (a real checkbox in the card's corner, named as
 *  the row; locked rows, the import's, checked and disabled, saying why). */
export function WelfareCard({ reward, operator, icon, server, now, onPreview, claim, priority }: {
  priority?: number;
  reward: FreeReward; operator: FreeReward['rewards'][number]; icon: string | undefined;
  server: GameServer; now: number; onPreview: (item: OperatorPreviewItem) => void;
  claim?: { checked: boolean; lock: LockedReason | undefined; onChange: (claimed: boolean) => void };
}) {
  const officialNames = useOfficialRecordNames();
  const text = useSiteText(PULLS_TEXT);
  const rewardLabel = useFreeRewardLabel();
  const preview = freeOperatorPreview(operator, icon);
  const facts = welfareCardParts(reward, now);
  const { status } = facts;
  const task = facts.task?.kind === 'stars' ? text('welfare.stars', { count: facts.task.stars }) : facts.task?.text;
  const event = officialNames.eventName(facts.source.event);
  const source = facts.source.kind === 'trail' ? text('welfare.sourceTrail', { event }) : facts.source.kind === 'retro' ? text('welfare.sourceRetro', { event }) : event;
  const date = (at: number) => regionalDate(new Date(at).toISOString(), server);
  const lock = claim?.lock;
  return <li className={`free-op-welfare-card lift${claim ? ' has-claim' : ''}${claim?.checked ? ' is-claimed' : ''}`}>
    <button type="button" className="btn-bare free-op-welfare-open" aria-haspopup="dialog" aria-label={text('free.preview', { operator: officialNames.operatorName(operator.name) })} onClick={() => onPreview(preview)}>
      <span className="selector-portrait free-op-welfare-portrait">
        {icon ? <Image src={icon} width={64} height={64} alt="" className="rarity-frame" data-rarity={preview.rarity} /> : <span className="free-op-welfare-blank rarity-frame" data-rarity={preview.rarity} />}
        {priority && <span className={`selector-score ${priority === 1 ? 'selector-score-great' : 'selector-score-middle'}`} aria-label={text('welfare.priority', { score: 4 - priority })}>+{4 - priority}</span>}
      </span>
      <span className={`free-op-welfare-name ${s.welfareName}`}>{officialNames.operatorName(operator.name)}</span>
      {task && <span className={`free-op-welfare-task ${s.welfareTask}`}>{task}</span>}
      <span className={`free-op-welfare-source ${s.welfareSource}`}>{source}
        {status.kind === 'until' && <> · <span className="free-op-welfare-until">{text('welfare.until', { date: date(status.at) })}</span></>}
        {status.kind === 'upcoming' && <> · <span className="free-op-welfare-until">{text('welfare.opens', { date: date(status.at) })}</span></>}
      </span>
      {status.kind === 'closed' && <span className="free-op-welfare-note">{text('welfare.closed')}</span>}
      {lock && <span className="free-op-welfare-note">{text(`locked.${lock}`)}</span>}
    </button>
    {claim && <label className="check free-op-welfare-claim" title={lock ? text('locked.fromImport', { reason: text(`locked.${lock}`) }) : text('free.claimed')}>
      <input type="checkbox" aria-label={rewardLabel(reward)} checked={claim.checked} disabled={!!lock} onChange={event => claim.onChange(event.target.checked)} />
    </label>}
    {reward.href && <Link prefetch={false} href={reward.href} className="selector-howto free-op-welfare-link">{text('welfare.eventPage')} <span aria-hidden="true">▶</span></Link>}
  </li>;
}
