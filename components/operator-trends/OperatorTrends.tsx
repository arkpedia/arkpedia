import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import ContentImage from '@/components/content/ContentImage';
import BuildSearch, { operatorChoice } from '@/components/dps/BuildSearch';
import InfoPopover from '@/components/ui/InfoPopover';
import StyledSelect, { type SelectOption } from '@/components/ui/StyledSelect';
import SearchInput from '@/components/ui/SearchInput';
import XButton from '@/components/ui/XButton';
import { createBuild, initialTarget, type Profile } from '@/lib/dps/calculator';
import { maxHealingAllies } from '@/lib/dps/healing';
import { useCalculatorRoster } from '@/lib/dps/useCalculatorRoster';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import type { CommunityRosterRankings } from '@/lib/community/rankings';
import { operatorHref } from '@/lib/operators/operatorHref';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import {
  AXES, axisLabel, formatAxis, trendPoints, trendsRelease, usesCommunity, usesDamage, usesHealing, usesSkill,
  type Axis, type SkillChoice, type TrendPoint, type TrendsOperator,
} from '@/lib/operator-trends/metrics';
import { useReaderClock } from '@/lib/time/readerClock';
import { useSiteServer } from '@/lib/time/siteServer';
import { DAY_MS, serverCalendarTime } from '@/lib/time/servers.mjs';
import TrendChart from './TrendChart';
import css from './OperatorTrends.module.css';

function Pick({ label, options, value, change }: { label: string; options: readonly SelectOption[]; value: string; change: (value: string) => void }) {
  return <div className={css.field}><span>{label}</span>
    <StyledSelect label={label} options={options} value={value} onChange={change} />
  </div>;
}

function NumberField({ label, value, min, max, change }: {
  label: string; value: number; min: number; max: number; change: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return <label className={css.field}>{label}
    <input className="number-input" type="number" min={min} max={max} step={1} value={draft ?? value}
      onChange={event => {
        const number = event.currentTarget.valueAsNumber;
        setDraft(event.currentTarget.value);
        if (Number.isFinite(number)) change(Math.min(max, Math.max(min, Math.round(number))));
      }} onBlur={() => setDraft(null)} />
  </label>;
}

function options(values: Iterable<string | null>, any: string): SelectOption[] {
  return [{ value: '', label: any }, ...[...new Set(values)].filter((value): value is string => !!value)
    .sort((a, b) => a.localeCompare(b)).map(value => ({ value, label: value }))];
}

const rarities = [{ value: '', label: 'All rarities' }, ...[6, 5, 4, 3, 2, 1].map(value => ({ value: String(value), label: `${value}★` }))];
const skills: { value: SkillChoice; label: string }[] = [
  { value: 'best', label: 'Best modeled' },
  ...(['1', '2', '3'] as const).map(slot => ({ value: slot, label: `Skill ${slot}` })),
];
const defaultQuery = {
  x: 'releaseDate', y: 'hp', class: '', branch: '', rarity: '', skill: 'best',
  enemies: '1', allies: '1', def: String(initialTarget.def), res: String(initialTarget.res), operator: '',
  pins: '', onlyPinned: '',
};

function readPins(value: string) {
  const pins = new Map<string, number>();
  for (const token of value.split(',')) {
    const match = /^([a-z0-9_]+):([1-3])$/.exec(token);
    if (match) pins.set(match[1], Number(match[2]));
  }
  return pins;
}

function scenarioNumber(raw: string, min: number, max: number, fallback: number) {
  const value = Number(raw);
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
}

function PointDetail({ point, x, y }: { point: TrendPoint; x: Axis; y: Axis }) {
  return <>
    <div className={css.operator}>
      <ContentImage src={getOperatorIconPath(point.operator)} width={46} height={46} alt="" />
      <div className="hint"><Link href={operatorHref(point.operator.name, null)}>{point.operator.name}</Link>
        <span>{point.operator.rarity ? `${point.operator.rarity}★` : ''} {point.operator.branch ?? point.operator.class}</span>
      </div>
    </div>
    <dl className={css.values}>
      {(['x', 'y'] as const).map(key => {
        const axis = key === 'x' ? x : y;
        const measure = point[key];
        return <div key={key}><dt>{axisLabel(axis)}</dt><dd>
          {formatAxis(axis, measure.value)}
          {measure.targets !== undefined && <small>{measure.targets} {usesHealing(axis)
            ? measure.targets === 1 ? 'ally' : 'allies'
            : measure.targets === 1 ? 'enemy' : 'enemies'}</small>}
        </dd></div>;
      })}
    </dl>
    {point.skill && <p className={css.skill}>S{point.skill.slot} · {point.skill.name}{point.skill.archive && <small>Archived skill model</small>}</p>}
    {point.skill?.note && <p className="hint">{point.skill.note}</p>}
  </>;
}

function PointsTable({ points, x, y, selected, onSelect }: {
  points: TrendPoint[]; x: Axis; y: Axis; selected?: string; onSelect: (name: string) => void;
}) {
  const [order, setOrder] = useState<{ key: 'x' | 'y'; descending: boolean }>({ key: 'y', descending: true });
  const [query, setQuery] = useState('');
  const rows = useMemo(() => points.filter(point => point.operator.name.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => (a[order.key].value - b[order.key].value) * (order.descending ? -1 : 1) ||
      a.operator.name.localeCompare(b.operator.name)), [points, order, query]);
  return <div className={css.tableContent}>
    <SearchInput label="Find plotted operator" value={query} onChange={setQuery} placeholder="Find plotted operator" />
    <div className={css.tableScroll}>
      <table className={css.table}>
        <thead><tr><th scope="col">Operator</th>
          {(['x', 'y'] as const).map(key => <th key={key} scope="col" aria-sort={order.key === key ? order.descending ? 'descending' : 'ascending' : 'none'}>
            <button className="ghost btn-sm" type="button"
              onClick={() => setOrder({ key, descending: order.key === key ? !order.descending : true })}>
              {key.toUpperCase()} · {axisLabel(key === 'x' ? x : y)}
            </button>
          </th>)}
          <th scope="col">Skill</th>
        </tr></thead>
        <tbody>{rows.map(point => <tr key={point.operator.name}>
          <th scope="row"><button className="ghost btn-sm" type="button" aria-pressed={point.operator.name === selected} onClick={() => onSelect(point.operator.name)}>{point.operator.name}</button></th>
          <td>{formatAxis(x, point.x.value)}</td><td>{formatAxis(y, point.y.value)}</td>
          <td>{point.skill ? `S${point.skill.slot} · ${point.skill.name}` : '—'}</td>
        </tr>)}</tbody>
      </table>
      {!rows.length && <p className="hint">No plotted operators match this search.</p>}
    </div>
  </div>;
}

export default function OperatorTrends({ operators, reviewed, now }: {
  operators: TrendsOperator[]; reviewed: Profile[]; now: number;
}) {
  const [query, update] = useQueryRecord(defaultQuery);
  const x = AXES.find(option => option.value === query.x)?.value ?? 'releaseDate';
  const y = AXES.find(option => option.value === query.y)?.value ?? 'hp';
  const skill = skills.find(option => option.value === query.skill)?.value ?? 'best';
  const enemies = scenarioNumber(query.enemies, 1, 100, 1);
  const allies = scenarioNumber(query.allies, 1, maxHealingAllies, 1);
  const def = scenarioNumber(query.def, 0, 10000, initialTarget.def);
  const res = scenarioNumber(query.res, 0, 100, initialTarget.res);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [ranking, setRanking] = useState<CommunityRosterRankings>();
  const [rankingError, setRankingError] = useState(false);
  const [rankingAttempt, setRankingAttempt] = useState(0);

  const damage = usesDamage(x) || usesDamage(y);
  const healing = usesHealing(x) || usesHealing(y);
  const hasSkill = usesSkill(x) || usesSkill(y);
  const community = usesCommunity(x) || usesCommunity(y);
  const { roster, profiles, error, retry } = useCalculatorRoster(reviewed, damage || healing);
  const clock = useReaderClock(now, { onFocus: true, tickMs: 60_000 });
  const siteServer = useSiteServer();
  const today = Math.floor(+serverCalendarTime(new Date(clock), siteServer) / DAY_MS) * DAY_MS;

  useEffect(() => {
    if (!community || ranking) return;
    const controller = new AbortController();
    void fetch('/api/community/rankings?server=all&view=roster', { cache: 'no-store', signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Community rankings unavailable');
        return response.json() as Promise<CommunityRosterRankings>;
      }).then(value => {
        if (!controller.signal.aborted) { setRanking(value); setRankingError(false); }
      }).catch(() => { if (!controller.signal.aborted) setRankingError(true); });
    return () => controller.abort();
  }, [community, ranking, rankingAttempt]);

  const released = useMemo(() => operators.filter(op => {
    const release = trendsRelease(op);
    return release ? release.at <= clock : !op.isFuture;
  }), [operators, clock]);
  const classes = options(released.map(op => op.class), 'All classes');
  const className = classes.some(option => option.value === query.class) ? query.class : '';
  const branches = options(released.filter(op => !className || className === op.class).map(op => op.branch), 'All branches');
  const branch = branches.some(option => option.value === query.branch) ? query.branch : '';
  const rarity = rarities.some(option => option.value === query.rarity) ? query.rarity : '';
  const filtered = useMemo(() => released.filter(op => (!className || op.class === className) &&
    (!branch || op.branch === branch) && (!rarity || String(op.rarity) === rarity)), [released, className, branch, rarity]);
  const pins = useMemo(() => readPins(query.pins), [query.pins]);
  const idToProfile = useMemo(() => new Map(profiles.map(profile => [profile.id, profile])), [profiles]);
  const pinChoices = useMemo(() => {
    if (!hasSkill) return [];
    const releasedNames = new Set(released.map(op => op.name));
    return profiles.filter(profile => profile.skills.length > 0 && releasedNames.has(profile.name) && !pins.has(profile.id))
      .map(operatorChoice).sort((a, b) => a.name.localeCompare(b.name));
  }, [hasSkill, released, pins, profiles]);
  const onlyPinned = hasSkill && pins.size > 0 && query.onlyPinned === '1';
  const points = useMemo(() => trendPoints(filtered, profiles, {
    x, y, skill, pinnedSkills: pins, onlyPinned, target: { ...initialTarget, def, res }, allies, enemies, today, rankings: ranking,
  }), [filtered, profiles, x, y, skill, pins, onlyPinned, def, res, allies, enemies, today, ranking]);
  const point = points.find(point => point.operator.name === query.operator);
  const selectOperator = (operator: string) => update({ operator });
  const combatLoading = (damage || healing) && !roster && !error;
  const communityLoading = community && !ranking && !rankingError;
  function setPin(id: string, slot?: number) {
    const next = new Map(pins);
    if (slot) next.set(id, slot);
    else next.delete(id);
    update({ pins: [...next].map(([id, slot]) => `${id}:${slot}`).join(','), ...(next.size === 0 && { onlyPinned: '' }) });
  }
  function pinOperator(id: string) {
    const profile = idToProfile.get(id);
    if (!profile) return;
    const plotted = points.find(point => point.operator.name === profile.name)?.skill?.slot;
    setPin(id, plotted || createBuild(profile, 0).skill || profile.skills[0]?.slot);
  }

  return <main>
    <div className={css.controls}>
      <Pick label="X axis" options={AXES} value={x} change={x => update({ x })} />
      <Pick label="Y axis" options={AXES} value={y} change={y => update({ y })} />
      <Pick label="Class" options={classes} value={className} change={value => update({ class: value, branch: '' })} />
      <Pick label="Branch" options={branches} value={branch} change={branch => update({ branch })} />
      <Pick label="Rarity" options={rarities} value={rarity} change={rarity => update({ rarity })} />
    </div>
    {(damage || healing) && <div className={css.scenario}>
      {hasSkill && <Pick label="Skill" options={skills} value={skill} change={skill => update({ skill })} />}
      {damage && <>
        <NumberField label="Enemies" value={enemies} change={value => update({ enemies: String(value) })} min={1} max={100} />
        <NumberField label="Enemy DEF" value={def} change={value => update({ def: String(value) })} min={0} max={10000} />
        <NumberField label="Enemy RES" value={res} change={value => update({ res: String(value) })} min={0} max={100} />
      </>}
      {healing && <NumberField label="Allies" value={allies} change={value => update({ allies: String(value) })} min={1} max={maxHealingAllies} />}
    </div>}
    {hasSkill && <section className={css.pinSection} aria-label="Skill pins">
      <div className={css.pinToolbar}>
        <button type="button" className="ghost btn-sm" aria-expanded={pinsOpen} aria-controls="trends-skill-pins"
          onClick={() => setPinsOpen(open => !open)}>Skill pins{pins.size > 0 && ` (${pins.size})`}</button>
        {pins.size > 0 && <label className="check">
          <input type="checkbox" checked={onlyPinned} onChange={event => update({ onlyPinned: event.target.checked ? '1' : '' })} />
          Only pinned operators
        </label>}
      </div>
      <div id="trends-skill-pins" hidden={!pinsOpen} className={css.pinEditor}>
        {pinsOpen && <div className={css.pinSearch}>
          <BuildSearch label="Pin an operator" placeholder="Search for an operator…" choices={pinChoices} pick={pinOperator} />
        </div>}
        {pinsOpen && pins.size > 0 && <ul className={css.pins}>
          {[...pins].map(([id, slot]) => {
            const profile = idToProfile.get(id);
            const name = profile?.name ?? id;
            const plotted = points.some(point => point.operator.name === name);
            const visible = filtered.some(operator => operator.name === name);
            return <li key={id} className={css.pin}>
              <div className={css.pinFields}>
                {profile?.skills.length ? <div className={css.field}>
                  <span>{name}</span>
                  <StyledSelect label={`Pinned skill for ${name}`} value={String(slot)} onChange={value => setPin(id, Number(value))}
                    options={profile.skills.map(skill => ({ value: String(skill.slot), label: `S${skill.slot} · ${skill.name}` }))} />
                </div> : <span>{name} · S{slot}</span>}
                <XButton label={`Unpin ${name}`} onClick={() => setPin(id)} />
              </div>
              {!plotted && !combatLoading && !communityLoading && <small className="hint">{visible ? 'No value for these axes' : 'Outside the current roster filters'}</small>}
            </li>;
          })}
        </ul>}
      </div>
    </section>}
    <section className={`panel ${css.panel}`} aria-label="Operator comparison">
      <div className={css.panelTop}>
        <p role="status" className="hint">{points.length} of {onlyPinned ? pins.size : filtered.length} {onlyPinned ? 'pinned ' : ''}operators plotted
          {combatLoading && ' · Loading full calculator roster…'}
          {communityLoading && ' · Loading community stats…'}
          {community && ranking && !ranking.roster && ' · Waiting for enough community contributors'}
          {community && ranking?.roster && ` · ${ranking.contributors.toLocaleString('en-US')} opted-in accounts`}
        </p>
        <InfoPopover label="How Operator Trends works">
          <p>Portrait borders show rarity. Use the table or arrow keys to reach overlapping points. Release dates use the Global calendar, and stats match Operators.</p>
          <p>Combat uses the <Link href="/dps-calculator">DPS Calculator</Link> at max promotion, level and available skill rank, with full trust, potential 1 and no module.</p>
          <p>Best modeled picks the highest value on the skill axis, preferring Y when both axes use skills. A pin overrides the shared skill selection for that operator. Both values come from the same skill.</p>
          <p>Per-hit damage averages the modeled strikes and sums damage across affected enemies. Healing assumes allies in range have enough missing HP. Totals estimate one finite activation, including modeled opening damage.</p>
          <p>Unmodeled output, conditional heals and elemental fallout are excluded. Use class, branch and rarity to compare similar operators.</p>
        </InfoPopover>
      </div>
      {(error && (damage || healing) || rankingError && community) && <p className="hint" role="status">
        {error && (damage || healing) && <>Only reviewed calculator profiles loaded. <button type="button" className="ghost btn-sm" onClick={retry}>Retry calculator roster</button>{' '}</>}
        {rankingError && community && <>Community stats unavailable. <button type="button" className="ghost btn-sm" onClick={() => {
          setRankingError(false); setRankingAttempt(value => value + 1);
        }}>Retry community stats</button></>}
      </p>}
      <div className={css.comparison}>
        {points.length ? <TrendChart points={points} x={x} y={y} selected={point?.operator.name} onSelect={selectOperator} />
          : <p className={css.empty}>{combatLoading || communityLoading ? 'Loading chart…' : 'No operators have values for both axes with these settings.'}</p>}
        <aside className={css.detail} aria-label="Selected operator" aria-live="polite">
          {point ? <PointDetail point={point} x={x} y={y} /> : <p className="hint">Select a point for its values and skill.</p>}
        </aside>
      </div>
      <details className={css.tableDisclosure} onToggle={event => setTableOpen(event.currentTarget.open)}>
        <summary>Plotted operators</summary>
        {tableOpen && <PointsTable points={points} x={x} y={y} selected={point?.operator.name} onSelect={selectOperator} />}
      </details>
    </section>
  </main>;
}
