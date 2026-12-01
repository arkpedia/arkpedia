import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import ContentImage, { ContentImg } from '@/components/content/ContentImage';
import BuildSearch, { operatorChoice } from '@/components/dps/BuildSearch';
import BuildEditor, { SkillButtons } from '@/components/dps/BuildEditor';
import InfoPopover from '@/components/ui/InfoPopover';
import StyledSelect, { type SelectOption } from '@/components/ui/StyledSelect';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import XButton from '@/components/ui/XButton';
import { initialTarget, rankLabel, type Build, type Profile } from '@/lib/dps/calculator';
import { useAccount } from '@/lib/account/accountStore';
import { maxHealingAllies } from '@/lib/dps/healing';
import { useCalculatorRoster } from '@/lib/dps/useCalculatorRoster';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import type { CommunityRosterRankings } from '@/lib/community/rankings';
import { operatorHref } from '@/lib/operators/operatorHref';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { getSkillIconPath } from '@/lib/operators/operatorIconPaths';
import { operatorSearchMatcher } from '@/lib/operators/operatorSearch';
import { useOperatorSearchCatalogue } from '@/lib/operators/useOperatorSearchCatalogue';
import {
  AXES, axisLabel, editTrendBuild, formatAxis, importedTrendModule, moduleStages, trendBuild, trendPoints, trendSkill,
  trendsRelease, usesCommunity, usesDamage, usesHealing, usesSkill, usesStats,
  type Axis, type SkillChoice, type TrendBuildEdit, type TrendModule, type TrendPoint, type TrendsOperator,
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
const modules: { value: TrendModule; label: string }[] = [
  { value: 'none', label: 'No modules' },
  ...moduleStages.map(level => ({ value: `p${level}` as const, label: `Primary · Lv ${level}` })),
];
const defaultQuery = {
  x: 'releaseDate', y: 'hp', class: '', branch: '', rarity: '', skill: 'best',
  enemies: '1', allies: '1', def: String(initialTarget.def), res: String(initialTarget.res), operator: '',
  pins: '', onlyPinned: '', module: 'none', modules: '', injuredAlly: '',
};

function readChoices(value: string, valid: RegExp) {
  const choices = new Map<string, string>();
  for (const token of value.split(',')) {
    const match = /^([a-z0-9_]+):([^:]+)$/.exec(token);
    if (match && valid.test(match[2])) choices.set(match[1], match[2]);
  }
  return choices;
}

function writeChoices(choices: ReadonlyMap<string, string | number>) {
  return [...choices].map(([id, value]) => `${id}:${value}`).join(',');
}

function scenarioNumber(raw: string, min: number, max: number, fallback: number) {
  const value = Number(raw);
  return Number.isFinite(value) ? Math.min(max, Math.max(min, Math.round(value))) : fallback;
}

function SkillIcon({ src }: { src?: string | null }) {
  return src ? <ContentImg key={src} src={src} width={22} height={22} alt="" onError={event => { event.currentTarget.hidden = true; }} /> : null;
}

function skillChoices(profile: Profile, elite = profile.phases.length - 1) {
  return profile.skills.filter(skill => skill.elite <= elite).map(skill => ({
    slot: skill.slot, name: skill.name, icon: skill.icon ?? getSkillIconPath(profile.name, skill.name),
  }));
}

function PointDetail({ operator, point, build, x, y, pin, changeSkill, module, defaultModule, changeModule, changeInjury,
  editBuild, resetBuild, clear, hasEdits, imported, assumed }: {
  operator: TrendsOperator; point?: TrendPoint; build?: Build; x: Axis; y: Axis;
  pin?: number; changeSkill: (slot: number) => void;
  module?: TrendModule; defaultModule: TrendModule; changeModule: (value: string) => void;
  changeInjury: (value: boolean) => void;
  editBuild: (build: Build) => void; resetBuild: () => void; clear: () => void;
  hasEdits: boolean; imported: boolean; assumed: string[];
}) {
  const profile = build?.character;
  const canSetModule = !!profile?.module && build?.elite === 2;
  const skillOptions = profile ? skillChoices(profile, build?.elite) : [];
  const activeSlot = build?.skill ?? 0;
  const activeSkill = skillOptions.find(skill => skill.slot === activeSlot);
  const equipped = module ?? defaultModule;
  const variants = [profile?.module, profile?.alternateModule, profile?.thirdModule];
  const inherited = variants['pat'.indexOf(defaultModule[0])];
  const moduleOptions = [
    { value: '', label: imported ? (inherited ? `Imported · ${inherited.name} Lv ${defaultModule[1]}` : 'Imported · No module') : 'Use default' },
    { value: 'none', label: 'No module' },
    ...variants.flatMap((model, index) => model ? model.stages.map((_, i) => ({
      value: `${'pat'[index]}${i + 1}`, label: `${model.name} · Lv ${i + 1}${model.statsOnly ? ' · Stats only' : ''}`,
      disabled: (build?.level ?? 0) < model.level,
    })) : []),
  ];
  return <>
    <div className={css.detailHeader}>
      <div className={css.operator}>
        <ContentImage src={getOperatorIconPath(operator)} width={46} height={46} alt="" />
        <div className="hint"><Link href={operatorHref(operator.name, null)}>{operator.name}</Link>
          <span>{operator.rarity ? `${operator.rarity}★` : ''} {operator.branch ?? operator.class}</span>
        </div>
      </div>
      <XButton label="Deselect operator" onClick={clear} />
    </div>
    {build && <p className={css.buildLabel}>E{build.elite} Lv {build.level} · P{build.potential} · {build.trust}% trust
      {imported && assumed.length > 0 && <small>Assumed {assumed.join(', ')}</small>}
    </p>}
    {point ? <dl className={css.values}>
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
      {point.healing && <>
        {point.healing.directHps > 0 && <div><dt>Direct HPS</dt><dd>{formatAxis('skill-hps', point.healing.directHps)}</dd></div>}
        <div><dt>Regeneration HPS</dt><dd>{formatAxis('skill-hps', point.healing.regenerationHps)}</dd></div>
      </>}
    </dl> : <p className="hint">No value for these axes with this build.</p>}
    <div className={css.detailControls}>
      {!!skillOptions.length && <>
        <SkillButtons label={`Skills for ${operator.name}`} choices={skillOptions} selected={activeSlot} onSelect={changeSkill} />
        {activeSkill && build && <p className={css.skill}>{activeSkill.name} · {rankLabel(build.rank)}{point?.skill?.archive && <small>Archived skill model</small>}</p>}
      </>}
      {pin === undefined && profile && <button type="button" className="ghost btn-sm" onClick={() => changeSkill(0)}>Add to comparison</button>}
      {!!pin && <button type="button" className="ghost btn-sm" onClick={() => changeSkill(0)}>Use chart skill</button>}
      {canSetModule && <Pick label="Operator module" value={module ?? ''} options={moduleOptions} change={changeModule} />}
      {profile?.id === 'agoat2' && canSetModule && equipped.startsWith('a') && (usesHealing(x) || usesHealing(y)) && <label className="check">
        <input type="checkbox" checked={build?.traitActive ?? false} onChange={event => changeInjury(event.target.checked)} />
        Ally with Elemental Injury in range
      </label>}
      {build && <details className={css.buildEditor}>
        <summary>Edit operator build</summary>
        <BuildEditor b={build} update={editBuild} hideSource hideModule />
      </details>}
      {hasEdits && <button type="button" className="ghost btn-sm" onClick={resetBuild}>Reset build</button>}
    </div>
    {(point?.skill?.note || point?.healing?.note) && <p className="hint">{point.skill?.note || point.healing?.note}</p>}
  </>;
}

function PointsTable({ points, x, y, selected, onSelect }: {
  points: TrendPoint[]; x: Axis; y: Axis; selected?: string; onSelect: (name: string) => void;
}) {
  const [order, setOrder] = useState<{ key: 'x' | 'y'; descending: boolean }>({ key: 'y', descending: true });
  const [query, setQuery] = useState('');
  const { aliases } = useOperatorSearchCatalogue(!!query.trim());
  const rows = useMemo(() => {
    const rank = operatorSearchMatcher(query, aliases);
    return points.filter(point => Number.isFinite(rank(point.operator)))
      .sort((a, b) => rank(a.operator) - rank(b.operator) || (a[order.key].value - b[order.key].value) *
        (order.descending ? -1 : 1) || a.operator.name.localeCompare(b.operator.name));
  }, [points, order, query, aliases]);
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
          <th scope="row"><button data-trends-selection className={`ghost btn-sm ${css.tableOperator}`} type="button"
            aria-pressed={point.operator.name === selected} onClick={() => onSelect(point.operator.name)}>
            <ContentImg src={getOperatorIconPath(point.operator)} width={22} height={22} alt="" />{point.operator.name}
          </button></th>
          <td>{formatAxis(x, point.x.value)}</td><td>{formatAxis(y, point.y.value)}</td>
          <td>{point.skill ? <span className={css.skillIcon}><SkillIcon src={point.skill.icon ?? getSkillIconPath(point.operator.name, point.skill.name)} />
            <span>{`S${point.skill.slot} · ${point.skill.name}`}</span></span> : '—'}</td>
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
  const [accountMode, setAccountMode] = useState(false);
  const [buildEdits, setBuildEdits] = useState<Record<string, ReadonlyMap<string, TrendBuildEdit>>>({});
  const [accountModules, setAccountModules] = useState<Record<string, ReadonlyMap<string, TrendModule>>>({});
  const detailRef = useRef<HTMLElement>(null);
  const account = useAccount();
  const hasAccountBuilds = !!account?.operatorBuilds && Object.keys(account.operatorBuilds).length > 0;
  const accountBuilds = accountMode && hasAccountBuilds ? account?.operatorBuilds : undefined;
  const editScope = accountBuilds ? `${account?.server}:${account?.importedAt}` : 'max';
  const edits = buildEdits[editScope];
  const [ranking, setRanking] = useState<CommunityRosterRankings>();
  const [rankingError, setRankingError] = useState(false);
  const [rankingAttempt, setRankingAttempt] = useState(0);

  const damage = usesDamage(x) || usesDamage(y);
  const healing = usesHealing(x) || usesHealing(y);
  const hasSkill = usesSkill(x) || usesSkill(y);
  const hasModules = damage || healing || usesStats(x) || usesStats(y);
  const community = usesCommunity(x) || usesCommunity(y);
  const loadProfiles = hasModules || pinsOpen || !!query.pins || !!query.operator;
  const { roster, profiles, error, retry } = useCalculatorRoster(reviewed, loadProfiles);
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
    (!branch || op.branch === branch) && (!rarity || String(op.rarity) === rarity)
    && (!accountBuilds || Object.hasOwn(accountBuilds, op.name))), [released, className, branch, rarity, accountBuilds]);
  const pins = useMemo(() => new Map([...readChoices(query.pins, /^[0-3]$/)].map(([id, slot]) => [id, Number(slot)])), [query.pins]);
  const sharedModules = useMemo(() => readChoices(query.modules, /^(?:none|[pat][1-3])$/) as Map<string, TrendModule>, [query.modules]);
  const moduleOverrides = accountBuilds ? accountModules[editScope] : sharedModules;
  const defaultModule = modules.find(option => option.value === query.module)?.value ?? 'none';
  const injuredAlly = query.injuredAlly === '1';
  const idToProfile = useMemo(() => new Map(profiles.map(profile => [profile.id, profile])), [profiles]);
  const nameToProfile = useMemo(() => new Map(profiles.map(profile => [profile.name, profile])), [profiles]);
  const searchChoices = useMemo(() => filtered.map(op => ({
    id: op.name, name: op.name, rarity: op.rarity ?? undefined, subclass: op.branch ?? undefined,
    icon: getOperatorIconPath(op), aliases: nameToProfile.get(op.name)?.aliases,
  })).sort((a, b) => a.name.localeCompare(b.name)), [filtered, nameToProfile]);
  const pinChoices = useMemo(() => {
    if (!pinsOpen) return [];
    const names = new Set(filtered.map(op => op.name));
    return profiles.filter(profile => names.has(profile.name) && !pins.has(profile.id))
      .map(operatorChoice).sort((a, b) => a.name.localeCompare(b.name));
  }, [pinsOpen, filtered, pins, profiles]);
  const onlyPinned = pins.size > 0 && query.onlyPinned === '1';
  const points = useMemo(() => trendPoints(filtered, profiles, {
    x, y, skill, pinnedSkills: pins, onlyPinned, module: defaultModule, modules: moduleOverrides,
    injuredAlly: !accountBuilds && injuredAlly, accountBuilds, edits,
    target: { ...initialTarget, def, res }, allies, enemies, today, rankings: ranking,
  }), [filtered, profiles, x, y, skill, pins, onlyPinned, defaultModule, moduleOverrides, injuredAlly, accountBuilds, edits,
    def, res, allies, enemies, today, ranking]);
  const point = points.find(point => point.operator.name === query.operator);
  const selected = point?.operator ?? filtered.find(op => op.name === query.operator);
  const selectedProfile = selected ? nameToProfile.get(selected.name) : undefined;
  const selectedId = selectedProfile?.id;
  const selectedOwned = selected ? accountBuilds?.[selected.name] : undefined;
  const selectedEdit = selectedId ? edits?.get(selectedId) : undefined;
  const selectedModule = selectedId ? moduleOverrides?.get(selectedId) : undefined;
  const inheritedModule = selectedOwned && selectedProfile ? importedTrendModule(selectedProfile, selectedOwned) : defaultModule;
  const selectedPin = selectedId ? pins.get(selectedId) : undefined;
  const baseBuild = selectedProfile && trendBuild(selectedProfile, selectedModule ?? inheritedModule, !accountBuilds && injuredAlly, selectedOwned, selectedEdit);
  const activeSlot = selectedPin || point?.skill?.slot || (hasSkill && skill !== 'best' ? Number(skill) : baseBuild?.skill ?? 0);
  const selectedBuild = baseBuild && trendSkill(baseBuild, activeSlot, selectedOwned, selectedEdit);
  const selectOperator = (operator: string) => update({ operator });
  function selectFromList(operator: string) {
    selectOperator(operator);
    if (window.matchMedia('(max-width: 720px)').matches) detailRef.current?.scrollIntoView({ block: 'nearest' });
  }
  useEffect(() => {
    if (!query.operator) return;
    const dismiss = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest('[data-trends-selection]')) return;
      const openControls = document.querySelectorAll('[data-trends-selection] [aria-expanded="true"][aria-controls]');
      // StyledSelect renders the menu elsewhere in the document.
      const insideMenu = Array.from(openControls).some(control =>
        document.getElementById(control.getAttribute('aria-controls') ?? '')?.contains(target));
      if (!insideMenu) update({ operator: '' });
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [query.operator, update]);
  const calculatorLoading = loadProfiles && !roster && !error;
  const communityLoading = community && !ranking && !rankingError;
  function setPin(id: string, slot?: number, operator?: string) {
    const next = new Map(pins);
    if (slot !== undefined) next.set(id, slot);
    else next.delete(id);
    update({ pins: writeChoices(next), ...(next.size === 0 && { onlyPinned: '' }), ...(operator && { operator }) });
  }
  function setModule(id: string, choice: string) {
    function changes(previous?: ReadonlyMap<string, TrendModule>) {
      const next = new Map(previous);
      if (choice) next.set(id, choice as TrendModule);
      else next.delete(id);
      return next;
    }
    if (accountBuilds) setAccountModules(previous => ({ ...previous, [editScope]: changes(previous[editScope]) }));
    else update({ modules: writeChoices(changes(sharedModules)) });
  }
  function editSelected(build?: Build) {
    if (!selectedId || !selectedBuild) return;
    setBuildEdits(previous => {
      const next = new Map(previous[editScope]);
      if (build) next.set(selectedId, editTrendBuild(selectedBuild, build, next.get(selectedId)));
      else next.delete(selectedId);
      return { ...previous, [editScope]: next };
    });
    if (!build) {
      setModule(selectedId, '');
      if (!accountBuilds && selectedId === 'agoat2') update({ injuredAlly: '' });
    }
  }
  function pinOperator(id: string) {
    const profile = idToProfile.get(id);
    if (!profile) return;
    const plotted = points.find(point => point.operator.name === profile.name)?.skill?.slot;
    setPin(id, plotted ?? 0, profile.name);
  }

  return <main>
    <div className={css.controls} data-trends-selection>
      <Pick label="X axis" options={AXES} value={x} change={x => update({ x })} />
      <Pick label="Y axis" options={AXES} value={y} change={y => update({ y })} />
      <Pick label="Class" options={classes} value={className} change={value => update({ class: value, branch: '' })} />
      <Pick label="Branch" options={branches} value={branch} change={branch => update({ branch })} />
      <Pick label="Rarity" options={rarities} value={rarity} change={rarity => update({ rarity })} />
    </div>
    {hasModules && <div className={css.scenario} data-trends-selection>
      {hasSkill && <Pick label="Skill" options={skills} value={skill} change={skill => update({ skill })} />}
      {!accountBuilds && <Pick label="Default modules" options={modules} value={defaultModule} change={module => update({ module })} />}
      {damage && <>
        <NumberField label="Enemies" value={enemies} change={value => update({ enemies: String(value) })} min={1} max={100} />
        <NumberField label="Enemy DEF" value={def} change={value => update({ def: String(value) })} min={0} max={10000} />
        <NumberField label="Enemy RES" value={res} change={value => update({ res: String(value) })} min={0} max={100} />
      </>}
      {healing && <NumberField label="Allies" value={allies} change={value => update({ allies: String(value) })} min={1} max={maxHealingAllies} />}
    </div>}
    <section className={css.pinSection} aria-label="Find and compare operators" data-trends-selection>
      <div className={css.pinToolbar}>
        <div className={css.pinSearch}>
          <BuildSearch operators label="Find operator" placeholder="Search operators…" choices={searchChoices} pick={selectFromList} />
        </div>
        <button type="button" className="ghost btn-sm" aria-expanded={pinsOpen} aria-controls="trends-skill-pins"
          onClick={() => setPinsOpen(open => !open)}>Compare operators{pins.size > 0 && ` (${pins.size})`}</button>
        {pins.size > 0 && <label className="check">
          <input type="checkbox" checked={onlyPinned} onChange={event => update({ onlyPinned: event.target.checked ? '1' : '' })} />
          Only pinned operators
        </label>}
        {hasAccountBuilds ? <SegmentedControl label="Build source"
          options={[{ value: 'max', label: 'Max level · M3' }, { value: 'account', label: 'Imported account' }]}
          value={accountBuilds ? 'account' : 'max'} onChange={value => setAccountMode(value === 'account')} /> : <>
          <span className="hint">Max level · M3</span>
          <Link className="ghost btn-sm" href="/account">Import account</Link>
        </>}
      </div>
      <div id="trends-skill-pins" hidden={!pinsOpen} className={css.pinEditor}>
        {pinsOpen && <div className={css.pinSearch}>
          <BuildSearch operators label="Pin an operator" placeholder="Add an operator…" choices={pinChoices} pick={pinOperator} />
        </div>}
        {pinsOpen && pins.size > 0 && <ul className={css.pins}>
          {[...pins].map(([id, slot]) => {
            const profile = idToProfile.get(id);
            const name = profile?.name ?? id;
            const plotted = points.some(point => point.operator.name === name);
            const visible = filtered.some(operator => operator.name === name);
            const pinBuild = profile && trendBuild(profile, 'none', false, accountBuilds?.[name], edits?.get(id));
            const choices = profile ? skillChoices(profile, pinBuild?.elite) : [];
            return <li key={id} className={css.pin}>
              <div className={css.pinFields}>
                {profile ? <div className={css.field}>
                  <button type="button" className="btn-bare" onClick={() => selectFromList(name)}>{name}</button>
                  <StyledSelect label={`Pinned skill for ${name}`} value={String(slot)} onChange={value => setPin(id, Number(value), name)}
                    options={[{ value: '0', label: 'Use chart skill', icon: null },
                      ...choices.map(skill => ({ ...skill, value: String(skill.slot), label: `S${skill.slot} · ${skill.name}` })),
                      ...(slot && !choices.some(choice => choice.slot === slot) ? [{ value: String(slot), label: `S${slot} · Locked`, icon: null }] : [])]}
                    renderOption={skill => <span className={css.skillIcon}><SkillIcon src={skill.icon} /><span>{skill.label}</span></span>}
                    renderValue={skill => <span className={css.skillIcon}><SkillIcon src={skill.icon} /><span>{skill.label}</span></span>} />
                </div> : <span>{name}{slot ? ` · S${slot}` : ''}</span>}
                <XButton label={`Unpin ${name}`} onClick={() => setPin(id)} />
              </div>
              {!plotted && !calculatorLoading && !communityLoading && <small className="hint">{visible ? 'No value for these axes' : 'Outside the current roster filters'}</small>}
            </li>;
          })}
        </ul>}
      </div>
    </section>
    <section className={`panel ${css.panel}`} aria-label="Operator comparison">
      <div className={css.panelTop}>
        <p role="status" className="hint">{points.length} of {onlyPinned ? pins.size : filtered.length} {onlyPinned ? 'pinned ' : ''}operators plotted
          {calculatorLoading && ' · Loading full calculator roster…'}
          {communityLoading && ' · Loading community stats…'}
          {community && ranking && !ranking.roster && ' · Waiting for enough community contributors'}
          {community && ranking?.roster && ` · ${ranking.contributors.toLocaleString('en-US')} opted-in accounts`}
        </p>
        <InfoPopover label="How Operator Trends works">
          <p>Portrait borders show rarity. Use the table or arrow keys to reach overlapping points. Release dates use the Global calendar. Stat axes include the build’s level, trust, potential and module.</p>
          <p>Combat uses the <Link href="/dps-calculator">DPS Calculator</Link>. Max-level builds use the highest available promotion and skill rank, full trust, potential 1 and no module by default. Imported builds use the saved account. Select an operator to edit its build.</p>
          <p>Standard module stages include their flat stat bonuses. Modules marked Stats only have no modeled trait or talent upgrade.</p>
          <p>Best modeled picks the highest value on the skill axis, preferring Y when both axes use skills. A pin overrides the shared skill selection for that operator. Both values come from the same skill.</p>
          <p>Per-hit damage averages the modeled strikes and sums damage across affected enemies. Healing assumes allies in range have enough missing HP. Totals estimate one finite activation, including modeled opening damage.</p>
          <p>Unmodeled output, conditional heals and elemental fallout are excluded. Use class, branch and rarity to compare similar operators.</p>
        </InfoPopover>
      </div>
      {(error && loadProfiles || rankingError && community) && <p className="hint" role="status">
        {error && loadProfiles && <>Only reviewed calculator profiles loaded. <button type="button" className="ghost btn-sm" onClick={retry}>Retry calculator roster</button>{' '}</>}
        {rankingError && community && <>Community stats unavailable. <button type="button" className="ghost btn-sm" onClick={() => {
          setRankingError(false); setRankingAttempt(value => value + 1);
        }}>Retry community stats</button></>}
      </p>}
      <div className={css.comparison}>
        {points.length ? <TrendChart points={points} x={x} y={y} selected={point?.operator.name} onSelect={selectOperator} onClear={() => selectOperator('')} />
          : <p className={css.empty}>{calculatorLoading || communityLoading ? 'Loading chart…' : 'No operators have values for both axes with these settings.'}</p>}
        <aside ref={detailRef} data-trends-selection className={css.detail} aria-label="Selected operator">
          {selected ? <PointDetail key={selected.name} operator={selected} point={point} build={selectedBuild} x={x} y={y}
            pin={selectedPin} changeSkill={slot => { if (selectedId) setPin(selectedId, slot); }}
            module={selectedModule} defaultModule={inheritedModule}
            changeModule={choice => { if (selectedId) setModule(selectedId, choice); }}
            changeInjury={value => {
              if ((accountBuilds || selectedEdit?.traitActive !== undefined) && selectedBuild) editSelected({ ...selectedBuild, traitActive: value });
              else update({ injuredAlly: value ? '1' : '' });
            }}
            imported={!!selectedOwned} assumed={selectedOwned ? [
              ...(selectedOwned.trust === undefined ? ['100% trust'] : []),
              ...(selectedOwned.potential === undefined ? ['P1'] : []),
              ...(selectedOwned.equippedModule === undefined ? ['no module'] : []),
              ...(selectedOwned.equippedModule != null && inheritedModule === 'none' ? ['no module (equipped module unavailable)'] : []),
            ] : []}
            hasEdits={!!selectedEdit || !!selectedModule || !!(!accountBuilds && selectedId === 'agoat2' && injuredAlly)}
            editBuild={editSelected} resetBuild={() => editSelected()} clear={() => selectOperator('')} />
            : <p className="hint">Select a point for its values and build.</p>}
        </aside>
      </div>
      <details className={css.tableDisclosure} onToggle={event => setTableOpen(event.currentTarget.open)}>
        <summary>Plotted operators</summary>
        {tableOpen && <PointsTable points={points} x={x} y={y} selected={point?.operator.name} onSelect={selectFromList} />}
      </details>
    </section>
  </main>;
}
