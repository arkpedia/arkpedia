import { useMemo, useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import SearchInput from '@/components/ui/SearchInput';
import type { LiveOffers } from '@/lib/is-planner/liveOffers';
import { community, rankedFit } from '@/lib/is-planner/guideNotes';
import { EvidenceLine, guideContext } from './CommunityAdvice';
import { beneficiaries, combinations, teamPlan } from '@/lib/is-planner/teamPlan';
import { budget, recruitFit, rewardCatalogue, rewardFit, sales, voucherFit, vouchers, type Offer } from '@/lib/is-planner/advice';
import type { FloorDraft } from '@/lib/is-planner/floorDraft';
import type { FieldGuide, RouteStatus } from '@/lib/is-planner/guide';
import type { Inventory } from './FloorInventory';
import css from './FloorMap.module.css';

export interface AdviceProps {
  inventory: Inventory;
  route?: RouteStatus;
  draft?: FloorDraft;
  guide: FieldGuide;
  floor: number;
  offers?: LiveOffers;
  scan?: (recruit: boolean) => string[];
}

function Amount({ label, value, change }: { label: string; value: string; change: (value: string) => void }) {
  return <label className={css.amount}>{label}
    <input inputMode="numeric" placeholder="–" value={value} onChange={event => {
      if (/^\d{0,3}$/.test(event.target.value)) change(event.target.value);
    }} />
  </label>;
}

function rankOffers(pool: Offer[], ids: string[], inventory: Inventory, recruit: boolean, floor: number, route?: RouteStatus, shop = false) {
  const context = guideContext(inventory, floor, route?.ending.id, shop);
  const { operators = [], recruited = [], owned, artifacts } = inventory;
  const team = operators.filter(op => recruited.includes(op.id));
  const relics = artifacts.filter(item => owned.includes(item.id));
  const held = [...relics, ...inventory.parts?.filter(item => inventory.materials?.[item.id]) ?? []];
  const wanted = new Set(route && recruit ? teamPlan(operators, recruited, route.ending.id, context).slots
    .filter(slot => !slot.member).flatMap(slot => slot.options.map(op => op.id)) : []);
  return pool.filter(item => ids.includes(item.id)).map(item => {
    const op = recruit && operators.find(candidate => candidate.id === item.id);
    const ticket = !recruit && vouchers.find(row => row.id === item.id);
    if (ticket) return { item, ...voucherFit(ticket.profession, operators, recruited) };
    if (!op) return { item, ...rewardFit(item, team, owned, route) };
    const { needs, buffs, owned: hired } = recruitFit(op, operators, recruited, relics);
    const role = needs.length ? 'Fills ' + needs.join(', ') : 'Backup · ' + (op.branch ?? op.profession);
    return { item, rank: hired ? 0 : 1 + needs.length * 2 + buffs.length + (wanted.has(op.id) ? .5 : 0),
      label: [op.rarity + '★ ' + op.profession, hired ? 'Already recruited · check promotion' : role,
        ...(wanted.has(op.id) ? [route!.ending.name + ' shortlist'] : []), ...buffs.map(buff => buff.name)].join(' · ') };
  }).map(row => {
    const evidence = community(row.item.id, row.item.name, recruit, context);
    // Already gained Mossballs cannot grow a newly offered Wood.
    const pairs = recruit ? [] : combinations(row.item, held).filter(({ other }) =>
      row.item.id !== 'rogue_6_scrap_G_09' || other.id !== 'rogue_6_scrap_G_07');
    const allies = recruit ? [] : beneficiaries(row.item, team);
    const synergy = pairs.length && row.rank > 0 && row.rank <= 4 ? .5 : 0;
    const protectedItem = !recruit && row.rank >= 4 && !!route?.steps.some(step => step.items.some(link => link.id === row.item.id));
    const difficulty = context.difficulty ?? 0;
    const modifier = !recruit && row.rank > 0 && !protectedItem && difficulty >= 7 && row.item.id === 'rogue_6_relic_cargo_1'
      ? 'D7+ reduces Receptacle capacity' :
      !recruit && row.rank > 0 && !protectedItem && difficulty >= 10 && /Deployment Limit \+/.test(row.item.description ?? '')
        ? 'D10+ reduces deployment limit' : '';
    const fit = row.rank + synergy + (modifier ? 1 : 0);
    const rank = rankedFit(fit, evidence, protectedItem);
    const basis = protectedItem ? 'Ending pick' : evidence.tier === 'Effect match' ? 'Effect match' :
      evidence.active.length && evidence.tier !== 'Mixed' ? 'Community pick' : 'Arkpedia pick';
    return { ...row, pairs, allies, rank, basis, evidence, label: modifier ? row.label + ' · ' + modifier : row.label };
  }).sort((a, b) => b.rank - a.rank);
}

export function LiveAdvice({ offers, guide, inventory, route, floor }: AdviceProps) {
  if (!offers) return null;
  const recruit = offers.mode === 'Recruit';
  const pool = recruit ? inventory.operators ?? [] : [...rewardCatalogue(inventory.artifacts, guide.floor2?.artifacts, inventory.parts), ...vouchers];
  const rows = rankOffers(pool, offers.ids, inventory, recruit, floor, route, offers.mode === 'Shop');
  const shop = offers.mode === 'Shop';
  const best = rows[0];
  const difficulty = inventory.advice?.difficulty ?? 0;
  const order = offers.slots ?? offers.ids;
  const unique = !offers.separate && !offers.ambiguous && best?.rank > 0 && rows.length > 1 && best.rank > rows[1].rank &&
    order.every(id => id && rows.some(row => row.item.id === id));
  const sale = shop && sales(inventory.parts ?? [], inventory.materials ?? {}).find(row => row.candidate);
  return <aside className={css.liveChoices} aria-label="Live advice">
    <h3 aria-live="polite">{recruit ? 'Recruitment' : offers.mode} · {offers.separate ? 'Take separately' : unique ? best.basis : 'Compare'}</h3>
    {unique && order.length > 3 && <p className={css.relevant}>Choice {order.indexOf(best.item.id) + 1} · {best.item.name}</p>}
    {order.map((id, i) => {
      const row = rows.find(candidate => candidate.item.id === id);
      if (!row) return <div key={i} className={css.unread}>Choice {i + 1} · Unclear</div>;
      const { item, label, rank, evidence, allies, pairs } = row;
      const pick = unique && best === row;
      return <article key={i + item.id} data-pick={pick || undefined}>
        <div className={css.offerName}>
          {item.icon && <ContentImg src={item.icon} width={40} height={40} alt="" />}
          <div>{pick && <small>Recommended</small>}<b className={rank < 0 ? css.warning : ''}>{item.name}</b></div>
        </div>
        <p>{label}</p>
        {allies.length > 0 && rank > 0 && <div className={css.faces} aria-label="Likely beneficiaries">
          {allies.slice(0, 6).map(op => op.icon && <span key={op.id} title={op.name}><ContentImg src={op.icon} width={30} height={30} alt={op.name} /></span>)}
          {allies.length > 6 && <small>+{allies.length - 6}</small>}
        </div>}
        {rank > 0 && pairs.map(({ other, reason }) => <p className={css.relevant} key={other.id}>{other.name} · {reason}</p>)}
        <EvidenceLine evidence={evidence} expanded={!!pick} />
        {item.description && label !== item.description && <details><summary>Item effect</summary><p>{item.description}</p></details>}
      </article>;
    })}
    {shop && <p>{sale ? 'Sell first · ' + sale.item.name + ' ×' + sale.count : 'Check prices and Ingot balance before buying.'}</p>}
    {recruit && <p className="hint">Check Hope costs. Only visible offers are compared. {difficulty >= 13 &&
      'Non-starting ' + (difficulty >= 15 ? '5★ and 6★' : '5★') + ' recruits cost 1 extra Hope before discounts.'}</p>}
    {!!offers.ambiguous && <p>{offers.separate ? 'Check unclear rewards in game.' : 'Unclear choices prevent a first pick. Check the comparison manually.'}</p>}
    {rows.some(row => /^rogue_6_relic_fight_[12]$/.test(row.item.id)) &&
      <p className="hint">Favor the side that hits enemies first. Estimated from your tracked roster.</p>}
  </aside>;
}

export function OfferComparison({ inventory, guide, draft, route, floor, scan, offers, mode, voucher }: AdviceProps & {
  mode: 'Recruit' | 'Rewards' | 'Shop'; voucher?: string;
}) {
  // Manual comparisons never write to the tracked inventory.
  const [query, search] = useState('');
  const [manual, select] = useState<string[]>();
  const live = offers && (offers.mode === 'Recruit') === (mode === 'Recruit') ? offers : undefined;
  const ids = manual ?? live?.ids ?? [];
  const [balance, setBalance] = useState('');
  const [prices, price] = useState<Record<string, string>>({});
  const [notice, message] = useState('');
  const { operators = [], artifacts, parts = [], materials = {} } = inventory;
  const recruit = mode === 'Recruit', shop = mode === 'Shop';
  const currency = recruit ? 'Hope' : 'Ingots';
  const movement = useMemo(() => guide.floor2?.artifacts ?? [], [guide.floor2]);
  const pool: Offer[] = recruit ? operators.filter(op => !voucher || op.profession === voucher) : [...rewardCatalogue(artifacts, movement, inventory.parts), ...vouchers];
  const matches = query.trim() ? pool.filter(item => item.name.toLowerCase().includes(query.trim().toLowerCase())) : [];
  const offered = rankOffers(pool, ids, inventory, recruit, floor, route, shop).map(row => {
    const cost = prices[row.item.id] ?? '';
    const remaining = mode === 'Rewards' ? '' : budget(balance, cost, currency);
    return { ...row, cost, remaining, short: remaining.startsWith('Short') };
  }).sort((a, b) => Number(a.short) - Number(b.short) || b.rank - a.rank);
  const sale = sales(parts, materials);
  const toggle = (id: string) => select(ids.includes(id) ? ids.filter(key => key !== id) : [...ids, id]);
  const prompt = recruit ? 'Compare an operator' : 'Find a collectible, voucher or movement item';
  return <div className={css.stack}>
    <p className="hint">Compare visible offers without changing inventory. {recruit ?
      'Enter the displayed Hope cost after discounts. Temporary recruits cost 0.' :
      'Ending goals and eligibility come first. Guide tiers set priorities, then team fit and combinations break ties.'}</p>
    {shop && route?.ending.id === 'ro6_ending_2' && [2, 3].includes(draft?.floor ?? 0) &&
      <p className={css.relevant}>{guide.nodes.find(node => node.id === 'BATTLE_SHOP')?.tip}</p>}
    <div className={css.row}>
      {mode !== 'Rewards' && <Amount label={currency + ' available'} value={balance} change={setBalance} />}
      {scan && <button className="btn ghost btn-sm" onClick={() => {
        const detected = scan(recruit).filter(id => pool.some(item => item.id === id));
        if (detected.length) select([...new Set(detected)]);
        message(detected.length ? 'Check the suggested names and shared-icon variants.' : 'No clear offers. Search by name below.');
      }}>Scan offers</button>}
      {!!ids.length && <button className="btn ghost btn-sm" onClick={() => {
        select([]); price({}); search(''); message('Offers cleared. Scan again or search by name.');
      }}>Clear offers</button>}
    </div>
    {manual && scan && <button className="btn ghost btn-sm" onClick={() => {
      select(undefined); price({}); message(''); search('');
    }}>Follow live offers</button>}
    {!manual && live && <p role="status">{live.separate ? 'Take rewards separately' : 'Following visible offers'}</p>}
    {scan && !notice && !ids.length && !query && <p className="hint">Looking for offers in the shared window. Add missing choices by name.</p>}
    {notice && <p role="status">{notice}</p>}
    <SearchInput label={prompt} placeholder={prompt} value={query} onChange={search} />
    {query.trim() && !matches.length && <p>No matches. Check the name{recruit && voucher ? ' or voucher' : ''}.</p>}
    {matches.slice(0, 10).map(item => <button key={item.id} className={`btn-bare ${css.pick} ${css.collectible}`}
      aria-pressed={ids.includes(item.id)} onClick={() => { toggle(item.id); search(''); }}>
      {item.icon && <ContentImg src={item.icon} width={32} height={32} alt="" />}
      <span>{item.name}</span><b>{ids.includes(item.id) ? '✓' : '+'}</b>
    </button>)}
    {offered.map(({ item, label, rank, short, remaining, cost, evidence, pairs }, i) => <div className={css.offer} key={item.id}>
      <div className={css.item}>
        {item.icon && <ContentImg src={item.icon} width={44} height={44} alt="" />}
        <div><strong>{item.name}</strong>
          <p className={short || rank < 0 ? css.warning : css.relevant}>
            {!i && (manual || (!live?.ambiguous && !live?.separate)) && !short && rank > 0 && offered.length > 1 && (offered[1].short || rank > offered[1].rank) && 'First pick · '}{label}
          </p>
        </div>
        <button className="btn ghost btn-sm" aria-label={'Remove offer ' + item.name} onClick={() => toggle(item.id)}>Remove</button>
      </div>
      {pairs.map(({ other, reason }) => <p key={other.id}>Pairs with {other.name} · {reason}</p>)}
      <EvidenceLine evidence={evidence} expanded={!i} />
      {item.description && label !== item.description && <p>{item.description}</p>}
      {mode !== 'Rewards' && <div className={css.row}>
        <Amount label={item.name + ' · ' + currency} value={cost} change={n => price({ ...prices, [item.id]: n })} />
        <span className={short ? css.warning : css.relevant}>{remaining}</span>
      </div>}
    </div>)}
    {shop && <>
      <strong>What to sell</strong>
      {inventory.advice?.squads.find(s => s.id === inventory.advice?.squad && s.name.startsWith('Supertrader')) &&
        <p>Check your three-Part sale bonus before leaving the trader.</p>}
      {!sale.length && <p>Open the Receptacle in Arknights to read your Parts. Keep a slot open for new rewards.</p>}
      {sale.map(({ item, count, candidate, reason }) => <div className={css.item} key={item.id}>
        {item.icon && <ContentImg src={item.icon} width={38} height={38} alt="" />}
        <div><strong>{item.name} ×{count}</strong><p className={candidate ? css.relevant : ''}>{reason}</p></div>
      </div>)}
      {movement.filter(item => draft?.uses[item.id] || draft?.unknownUses?.includes(item.id)).map(item =>
        <p key={item.id}>{item.name} · {draft?.uses[item.id] ?? '?'} uses. {item.expires ?
          'Use or trade before leaving this floor.' : 'Check the walking route before selling.'}</p>)}
    </>}
  </div>;
}
