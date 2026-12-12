import { useCallback, useMemo, useState } from 'react';
import SegmentedControl from '@/components/ui/SegmentedControl';
import SearchInput from '@/components/ui/SearchInput';
import InfoPopover from '@/components/ui/InfoPopover';
import s from '@/styles/reward-tracker/RewardTracker.module.css';
import { welfarePriority } from '@/lib/pulls/welfarePriority';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import { freeRewardAvailable, isOperatorReward, type FreeReward, type LockedReason } from '@/lib/pulls/freeRewards';
import type { OperatorPreviewItem } from '@/components/operators/OperatorPreview';
import FreeRewardItem from './FreeRewardItem';
import { FreeOperatorButton, FreeOperatorPreview, useFreeRewardLabel, WelfareCard } from './FreeOperator';
import { useHeightFloor } from '@/components/ui/useHeightFloor';
import { regionalDate } from '@/lib/time/regional';
import type { GameServer } from '@/lib/time/servers.mjs';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { PULLS_TEXT } from './strings';

const GROUP_ORDER = ['Welfare operators', 'Beginner rewards', 'Event sign-in and gifts', 'Monthly sign-in', 'Pinboard missions', 'Main and side missions', 'Free level-up packs', 'Sign-in milestones'];
/** Each group's name in the page's words, by the record's group (which stays the key: the order,
 *  the open group). A group the release adds later shows the record's own name. */
const GROUP_NAMES = {
  'Welfare operators': 'group.welfare', 'Beginner rewards': 'group.beginner', 'Event sign-in and gifts': 'group.eventSignIn', 'Monthly sign-in': 'group.monthly',
  'Pinboard missions': 'group.pinboard', 'Main and side missions': 'group.missions', 'Free level-up packs': 'group.levelUp', 'Sign-in milestones': 'group.milestones',
} as const;

/** Free items stay items: a selector or Kernel permit cannot buy an ordinary banner pull.
 *  `locked`: rows the import settles while it lasts, and why (lib/pulls/freeRewards.ts: a
 *  welfare operator already in the roster, rosterClaimedWelfare; a beginner row the save
 *  records as received, importClaimedBeginner), shown claimed and not for unticking. */
export default function FreeRewards({ rewards, icons, done, locked, onKeys, now, server }: { rewards: FreeReward[]; icons: Record<string, string>; done: ReadonlySet<string>; locked: ReadonlyMap<string, LockedReason>; onKeys: (keys: Set<string>) => void; now: number; server: GameServer }) {
  const text = useSiteText(PULLS_TEXT);
  const rewardLabel = useFreeRewardLabel();
  const groupName = (group: string) => (group in GROUP_NAMES ? text(GROUP_NAMES[group as keyof typeof GROUP_NAMES]) : group);
  const [query, setQuery] = useState('');
  const [show, setShow] = useState<'all' | 'unclaimed' | 'claimed' | 'unknown'>('unclaimed');
  const [upcoming, setUpcoming] = useState(false);
  const [open, setOpen] = useState('Beginner rewards');
  const [limits, setLimits] = useState<Record<string, number>>({});
  const [preview, setPreview] = useState<OperatorPreviewItem | null>(null);
  const closePreview = useCallback(() => setPreview(null), []);
  /* "All claimed", or a tick, under the Unclaimed filter takes rows out of the open group: the
     groups hold the reader's place (the Anti-Page Jump rule). A new search or filter is a new
     list and lets the space go. */
  const floor = useHeightFloor(`${query}|${show}|${upcoming}|${open}`);
  const groups = useMemo(() => {
    const groups = new Map<string, FreeReward[]>();
    for (const reward of rewards) {
      if (reward.endAt && now >= reward.endAt) continue;
      if (!upcoming && !freeRewardAvailable(reward, now)) continue;
      const unknown = reward.claimUnknown && !done.has(reward.id);
      if (show === 'unknown' ? !unknown : show !== 'all' && (unknown || (show === 'claimed') !== done.has(reward.id))) continue;
      if (query && !`${rewardLabel(reward)} ${reward.name} ${reward.event ?? ''} ${reward.rewards.map(item => item.name).join(' ')}`.toLowerCase().includes(query.toLowerCase())) continue;
      const list = groups.get(reward.group) ?? []; list.push(reward); groups.set(reward.group, list);
    }
    return groups;
  }, [rewards, done, upcoming, now, show, query, rewardLabel]);
  function claim(ids: string[], claimed: boolean) {
    const next = new Set(done);
    ids.forEach(id => claimed ? next.add(id) : next.delete(id)); onKeys(next);
  }
  return <section className="op-section free-rewards" aria-labelledby="free-rewards-title">
    <h2 id="free-rewards-title">{text('free.title')}</h2>
    <p className="hint">{text('free.intro')}</p>
    <div className={`free-rewards-filters ${s.freeToolbar}`}>
      <SearchInput className={s.freeSearch} label={text('free.search')} placeholder={text('free.searchPlaceholder')} value={query} onChange={value => { setQuery(value); setLimits({}); }} />
      <SegmentedControl label={text('free.status')} value={show} onChange={value => { setShow(value); setLimits({}); }} options={[{ value: 'all', label: text('show.all') }, { value: 'unclaimed', label: text('show.unclaimed') }, { value: 'claimed', label: text('show.claimed') }, { value: 'unknown', label: text('show.unknown') }]} />
      <label className="check"><input type="checkbox" checked={upcoming} onChange={event => { setUpcoming(event.target.checked); setLimits({}); }} />{text('free.includeUpcoming')}</label>
    </div>
    {rewards.some(reward => reward.claimUnknown && !done.has(reward.id)) && <p className="hint">{text('free.mailUnknown')} <InfoPopover label={text('free.mailAbout')}><p>{text('free.mailExplained')}</p></InfoPopover> <button type="button" className="btn-bare" onClick={() => setShow('unknown')}>{text('free.reviewUnknown')}</button></p>}
    {!groups.size && <p className="hint">{text('free.none')}</p>}
    <div ref={floor.ref}>{[...groups].sort(([a], [b]) => (GROUP_ORDER.indexOf(a) < 0 ? 99 : GROUP_ORDER.indexOf(a)) - (GROUP_ORDER.indexOf(b) < 0 ? 99 : GROUP_ORDER.indexOf(b))).map(([group, list]) => {
      const limit = limits[group] ?? 30;
      const rows = list.slice(0, limit);
      /* Welfare operators as the overview shows them: one card per row, its tick in the corner. */
      const cards = group === 'Welfare operators' ? rows.flatMap(reward => { const operator = reward.rewards.find(isOperatorReward); return operator ? [{ reward, operator }] : []; }) : [];
      const plain = cards.length ? rows.filter(reward => !reward.rewards.some(isOperatorReward)) : rows;
      return <details className="pulls-disclosure" key={group} open={open === group}>
        <summary onClick={event => { event.preventDefault(); setOpen(open === group ? '' : group); }}>{groupName(group)}</summary>
        {open === group && <>
          <div className="pulls-eventlist-acts"><button type="button" className="ghost btn-sm" onClick={() => claim(list.map(item => item.id), true)}>{text('claims.all')}</button><button type="button" className="ghost btn-sm" onClick={() => claim(list.map(item => item.id).filter(id => !locked.has(id)), false)}>{text('claims.none')}</button></div>
          {cards.length > 0 && <ul className="free-op-welfare-list" aria-label={text('claims.listLabel', { group: groupName(group) })}>{cards.map(({ reward, operator }) =>
            <WelfareCard key={reward.id} reward={reward} operator={operator} icon={icons[operator.id]} priority={welfarePriority(operator.name)} server={server} now={now} onPreview={setPreview}
              claim={{ checked: done.has(reward.id), lock: locked.get(reward.id), onChange: claimed => claim([reward.id], claimed) }} />)}</ul>}
          {plain.length > 0 && <ul className="pulls-past-list free-reward-list" aria-label={text('claims.listLabel', { group: groupName(group) })}>{plain.map(reward => { const lock = locked.get(reward.id); return <li className={`free-reward-row${done.has(reward.id) ? ' is-claimed' : ''}`} key={reward.id}>
            <label className="check" title={lock ? text('locked.fromImport', { reason: text(`locked.${lock}`) }) : undefined}><input type="checkbox" checked={done.has(reward.id)} disabled={!!lock} onChange={event => claim([reward.id], event.target.checked)} /><span>{rewardLabel(reward)}{reward.claimUnknown && !done.has(reward.id) && <small> · {text('free.claimUnknown')}</small>}</span></label>
            <div className="free-reward-content"><div className="free-reward-items">{reward.rewards.map(item => isOperatorReward(item) ? <FreeOperatorButton key={item.id} item={item} icon={icons[item.id]} onPreview={setPreview} /> : <FreeRewardItem key={item.id} item={item} icon={icons[item.id]} />)}{!reward.rewards.length && <small>{text('free.pack')}</small>}</div>{(reward.startAt || reward.href || lock) && <div className="free-reward-meta">{reward.event && <small>{text('free.from', { event: reward.event })}</small>}{reward.startAt && <small>{now < reward.startAt ? text('free.upcoming') : reward.endAt ? text('free.until', { date: regionalDate(new Date(reward.endAt).toISOString(), server) }) : text('free.available')}</small>}{lock && <small>{text(`locked.${lock}`)}</small>}{reward.href && <a href={reward.href}>{text('free.details')}</a>}</div>}</div>
          </li>; })}</ul>}
          <LoadOnScroll shown={Math.min(limit, list.length)} total={list.length} onMore={() => setLimits(value => ({ ...value, [group]: limit + 30 }))} />
        </>}
      </details>;
    })}{floor.spacer}</div>
    {preview && <FreeOperatorPreview key={preview.name} item={preview} onClose={closePreview} nativeModal />}
  </section>;
}
