import { useMemo } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { community, guides, openingTeams, rankedFit, scopeNames, type Evidence, type GuideContext, type GuideNote } from '@/lib/is-planner/guideNotes';
import { rewardCatalogue } from '@/lib/is-planner/advice';
import type { AdviceProps } from './OfferComparison';
import type { Inventory } from './FloorInventory';
import css from './FloorMap.module.css';

export function guideContext(inventory: Inventory, floor: number, ending?: string, shopping = false): GuideContext {
  const { advice, recruited = [], operators = [] } = inventory;
  const roster = operators.filter(op => recruited.includes(op.id));
  return { floor, ending, shopping, materials: inventory.materials, difficulty: advice?.difficulty,
    squad: advice?.squads.find(s => s.id === advice.squad)?.name,
    team: roster.map(op => op.name), professions: roster.map(op => op.profession),
    branches: roster.flatMap(op => op.branch ? [op.branch] : []), owned: inventory.owned };
}

function Source({ name }: { name: keyof typeof guides }) {
  const source = guides[name];
  return <a href={source.url} target="_blank" rel="noopener noreferrer" title={source.title}
    aria-label={source.region + ' · ' + source.title}>{source.region} ↗</a>;
}

function Note({ note }: { note: GuideNote }) {
  return <p><Source name={note.source} /> <small>{note.effectMatch ? 'EN effect matched to guide advice · ' : note.when === 'general' ? '' : (note.tier ?? 'Consider') + ' · '}{note.when && scopeNames[note.when] + ' · '}</small>{note.text}</p>;
}

export function EvidenceLine({ evidence, expanded = false }: { evidence: Evidence; expanded?: boolean }) {
  const { active, tier, regions, confidence, notes } = evidence;
  const extra = notes.filter(n => !active.includes(n));
  return <div className={css.evidence}>
    {active.length ? <details open={expanded || tier === 'Mixed'}>
      <summary><strong>{tier}</strong>{regions.length > 0 && ' · ' + regions.join(' + ')} · {confidence}</summary>
      {active.map((note, i) => <Note key={i} note={note} />)}
    </details> : <small>Arkpedia estimate · {confidence}</small>}
    {!!extra.length && <details><summary>Other contexts · excluded from ranking</summary>
      {extra.map((note, i) => <Note key={i} note={note} />)}
    </details>}
  </div>;
}

export function GuideTiers({ props, mode, voucher }: { props: AdviceProps; mode: string; voucher?: string }) {
  const { inventory, guide, floor, route } = props;
  const { operators = [], artifacts, parts } = inventory;
  const recruit = mode === 'Recruit';
  const rows = useMemo(() => {
    const context = guideContext(inventory, floor, route?.ending.id, mode === 'Shop');
    const pool = recruit ? operators.filter(op => !voucher || op.profession === voucher) :
      rewardCatalogue(artifacts, guide.floor2?.artifacts, parts);
    return pool.map(item => ({ item, evidence: community(item.id, item.name, recruit, context) }))
      .filter(row => row.evidence.notes.length)
      .sort((a, b) => rankedFit(1, b.evidence) - rankedFit(1, a.evidence) || a.item.name.localeCompare(b.item.name));
  }, [inventory, floor, route, mode, recruit, operators, voucher, artifacts, guide, parts]);
  const direct = rows.filter(row => row.evidence.active.some(note => !note.effectMatch));
  const matched = rows.filter(row => row.evidence.tier === 'Effect match');
  const other = rows.filter(row => !row.evidence.active.length && row.evidence.notes.some(note => note.when !== 'general'));
  const background = rows.filter(row => row.evidence.notes.every(note => note.when === 'general'));
  const render = ({ item, evidence }: typeof rows[number]) => <div key={item.id} className={css.guideRow}>
    {item.icon && <ContentImg src={item.icon} width={36} height={36} alt="" />}
    <div><strong>{item.name}</strong><EvidenceLine evidence={evidence} /></div>
  </div>;
  return <details className={css.offer}>
    <summary>Community tiers · {recruit ? voucher || 'All classes' : mode} · {direct.length} active</summary>
    <p>Named picks for this setup. Expand a row for sources. Live comparisons also check your run.</p>
    {!direct.length && <p>No direct recommendation for this setup.</p>}
    {direct.map(render)}
    {!!matched.length && <details><summary>Effect matches · {matched.length}</summary>
      <p>Arkpedia matched EN effects to broader advice. These give a small bonus to squad fit.</p>
      {matched.map(render)}
    </details>}
    {!!other.length && <details><summary>Other setups · {other.length}</summary>
      <p>These notes have no effect on the current ranking.</p>
      {other.map(render)}
    </details>}
    {!!background.length && <details><summary>Multi-season notes · {background.length}</summary>
      <p>General advice only. Excluded from IS7 rankings.</p>
      {background.map(render)}
    </details>}
  </details>;
}

export function Starters({ inventory }: { inventory: Inventory }) {
  return <details className={css.offer}>
    <summary>Community openers · {openingTeams.length} teams</summary>
    <p>Names follow voucher order. Check Hope, unlocks and support availability in game.</p>
    {openingTeams.map(row => <div key={row.names.join()} className={css.opening}>
      <strong>{row.set}</strong>
      <div className={css.row}>{row.names.map(name => {
        const op = inventory.operators?.find(item => item.name === name);
        return <span key={name} className={css.item}>
          {op?.icon && <ContentImg src={op.icon} width={32} height={32} alt="" />}{name}
        </span>;
      })}</div>
      <p>{row.tip} {row.sources.map(source => <Source name={source} key={source} />)}</p>
    </div>)}
    <p><Source name="central" /> Start with Support Squad for extra Hope. <Source name="en" /> Supertrader rewards frequent Part sales.</p>
  </details>;
}
