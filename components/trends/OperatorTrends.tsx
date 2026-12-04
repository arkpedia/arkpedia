import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ContentImage from '@/components/content/ContentImage';
import BuildSearch, { operatorChoice } from '@/components/dps/BuildSearch';
import { BuildStatFields } from '@/components/dps/BuildEditor';
import { LazyOperatorPreview } from '@/components/operators/LazyOperatorPreview';
import InfoPopover from '@/components/ui/InfoPopover';
import SegmentedControl from '@/components/ui/SegmentedControl';
import XButton from '@/components/ui/XButton';
import { initialTarget, normalize, type Build, type Profile } from '@/lib/dps/calculator';
import { useAccount } from '@/lib/account/accountStore';
import { useCalculatorRoster } from '@/lib/dps/useCalculatorRoster';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import type { CommunityRosterRankings } from '@/lib/community/rankings';
import { operatorHref } from '@/lib/operators/operatorHref';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { ROSTER_SORT_OPTIONS } from '@/lib/operators/rosterSort';
import { operatorSearchMatcher } from '@/lib/operators/operatorSearch';
import { useOperatorSearchCatalogue } from '@/lib/operators/useOperatorSearchCatalogue';
import { rankLabel } from '@/lib/dps/calculator';
import { DAMAGE_TYPES, operatorDamageTypes, type TrendDamage } from '@/lib/trends/damageTypes';
import { defaultSkillReason, type DefaultSkill } from '@/lib/trends/defaultSkill';
import {
  axisLabel, editTrendBuild, formatAxis, importedTrendModule, moduleStages, highestSkillLabel, trendBuild, trendDefaultSkill, trendPoints,
  trendsRelease, unlockedSkills, usesCommunity, usesSkillStats, usesStats,
  type Axis, type SkillMode, type TrendBuildEdit, type TrendModule, type TrendPoint, type TrendsOperator,
} from '@/lib/trends/metrics';
import type { PlotAxis, PlotPoint } from '@/lib/trends/plot';
import { readChoices, readSkillChoices, writeChoices } from '@/lib/trends/urlState';
import { useReaderClock } from '@/lib/time/readerClock';
import { useSiteServer } from '@/lib/time/siteServer';
import { DAY_MS, serverCalendarTime } from '@/lib/time/servers.mjs';
import TrendChart from './TrendChart';
import {
  ChartFrame, ControlGroup, ExcludedList, focusChart, options, Pick, PointsTable, readExcluded, useChartFullscreen, useDismissSelection,
  useLingering, writeExcluded,
} from './TrendParts';
import css from './Trends.module.css';

const noun = { one: 'operator', many: 'operators' };

const rarities = [{ value: '', label: 'All rarities' }, ...[6, 5, 4, 3, 2, 1].map(value => ({ value: String(value), label: `${value}★` }))];
const axes = ROSTER_SORT_OPTIONS.map(option => ({
  ...option,
  group: usesCommunity(option.value) ? 'Community Stats' : 'Base Stats',
}));
const modules: { value: TrendModule; label: string }[] = [
  { value: 'none', label: 'No modules' },
  ...moduleStages.map(level => ({ value: `p${level}` as const, label: `Primary · Lv ${level}` })),
];
const damageTypes = [{ value: '', label: 'All damage types' }, ...DAMAGE_TYPES.map(value => ({ value, label: value }))];
const defaultQuery = {
  x: 'releaseDate', y: 'hp', class: '', branch: '', rarity: '', damage: '', operator: '',
  pins: '', onlyPinned: '', module: 'none', modules: '', skills: '', os: '', hide: '',
};
const skillSources: Record<NonNullable<NonNullable<TrendPoint['skill']>['source']>, string> = {
  chosen: 'your choice', default: 'default skill', highest: 'highest value',
};
const skillLabel = (skill: NonNullable<TrendPoint['skill']>) =>
  `S${skill.slot} ${skill.name}${skill.rank ? ` · ${rankLabel(skill.rank)}` : ''}`;
const assumptions: Record<string, string> = {
  'max stacks': 'at max stacks', 'later activation': 'from its second activation', doubled: 'with its bonus doubled',
};
const skillAssumes = (skill: NonNullable<TrendPoint['skill']>) =>
  (skill.assumes ?? []).map(note => assumptions[note] ?? note).join(', ');

/** What the card needs to offer a skill for one operator. */
interface SkillPicker {
  /** The slot the reader chose, or 0 to follow the chart's skill setting. */
  choice: number;
  choose: (slot: number) => void;
  fallback: DefaultSkill;
  /** Community counts are still loading, so a community default may not be settled yet. */
  pending: boolean;
  /** What "Auto" does under the chart's current skill setting. */
  auto: string;
}

function PointDetail({ operator, point, build, x, y, skillMode, picker, pinned, pin, excluded, exclude, module, defaultModule, changeModule,
  editBuild, resetBuild, clear, hasEdits, imported, assumed }: {
  operator: TrendsOperator; point?: TrendPoint; build?: Build; x: Axis; y: Axis;
  /** How the chart picks skills on its stat axes, or undefined when no axis is a skill stat. */
  skillMode?: SkillMode;
  picker?: SkillPicker;
  pinned: boolean; pin: () => void;
  /** Whether the reader took this operator off the plot, and the button that toggles it. */
  excluded: boolean; exclude: () => void;
  module?: TrendModule; defaultModule: TrendModule; changeModule: (value: string) => void;
  editBuild: (build: Build) => void; resetBuild: () => void; clear: () => void;
  hasEdits: boolean; imported: boolean; assumed: string[];
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const closePreview = useCallback(() => setPreviewOpen(false), []);
  const icon = getOperatorIconPath(operator);
  const profile = build?.character;
  const canSetModule = !!profile?.module && build?.elite === 2;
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
        <ContentImage src={icon} width={46} height={46} alt="" />
        <div className="hint">
          {operator.rarity ? <button type="button" className={`btn-bare ${css.previewTrigger}`} aria-haspopup="dialog"
            onClick={event => {
              event.currentTarget.focus({ preventScroll: true });
              setPreviewOpen(true);
            }}>{operator.name}</button>
            : <Link href={operatorHref(operator.name, null)}>{operator.name}</Link>}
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
        const plain = point.plain?.[key];
        return <div key={key}><dt>{axisLabel(axis)}</dt><dd>
          {formatAxis(axis, measure.value)}
          {plain !== undefined && plain !== measure.value && <small> from {formatAxis(axis, plain)}</small>}
        </dd></div>;
      })}
    </dl> : <p className="hint">{excluded ? 'Excluded from the plot.' : 'No value for these axes with this build.'}</p>}
    {point && skillMode && (point.skill || skillMode === 'best') && <p className={css.skillNote}>
      {point.skill ? <>With <strong>{skillLabel(point.skill)}</strong> active{skillAssumes(point.skill) && `, ${skillAssumes(point.skill)}`}
        {point.skill.source && <span data-skill-source={point.skill.source}> ({skillSources[point.skill.source]})</span>}</>
        : 'No skill raises this stat. Showing the value without a skill.'}
    </p>}
    {picker && build && <div className={css.skillPicker} data-trends-reveal>
      <SegmentedControl label="Skill" value={picker.choice} onChange={picker.choose} options={[
        { value: 0, label: 'Auto', title: picker.auto },
        ...unlockedSkills(build).map(skill => ({ value: skill.slot, label: `S${skill.slot}`, ariaLabel: `S${skill.slot} ${skill.name}`, title: skill.name })),
      ]} />
      <ul className={css.skillNames}>
        {unlockedSkills(build).map(skill => <li key={skill.slot} data-current={point?.skill?.slot === skill.slot || undefined}>
          <span className={css.skillSlot}>S{skill.slot}</span> {skill.name}
          {skill.slot === picker.fallback.slot && <small data-default-skill> Default · {picker.pending && picker.fallback.reason === 'fallback'
            ? 'Loading community data…' : defaultSkillReason(picker.fallback)}</small>}
        </li>)}
      </ul>
      <p className="hint">{picker.choice ? 'Auto returns this operator to the chart’s setting.' : picker.auto}</p>
    </div>}
    <div className={css.detailControls}>
      {!pinned && profile && <button type="button" className="ghost btn-sm" onClick={pin}>Pin operator</button>}
      <button type="button" className="ghost btn-sm" onClick={exclude}>{excluded ? 'Show again' : 'Exclude'}</button>
      {build && <details className={css.buildEditor}>
        <summary>Edit operator build</summary>
        <div className={css.buildFields}>
          {canSetModule && <Pick label="Operator module" value={module ?? ''} options={moduleOptions} change={changeModule} />}
          <BuildStatFields b={build} set={changes => editBuild(normalize({ ...build, ...changes }))} />
          {hasEdits && <button type="button" className="ghost btn-sm" onClick={resetBuild}>Reset build</button>}
        </div>
      </details>}
    </div>
    {previewOpen && operator.rarity && <LazyOperatorPreview nativeModal
      item={{ name: operator.name, icon, rarity: operator.rarity }} onClose={closePreview} />}
  </>;
}

export default function OperatorTrends({ operators, reviewed, now }: {
  operators: TrendsOperator[]; reviewed: Profile[]; now: number;
}) {
  const [query, update] = useQueryRecord(defaultQuery);
  const x = axes.find(option => option.value === query.x)?.value ?? 'releaseDate';
  const y = axes.find(option => option.value === query.y)?.value ?? 'hp';
  const [pinsOpen, setPinsOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [accountMode, setAccountMode] = useState(false);
  const [buildEdits, setBuildEdits] = useState<Record<string, ReadonlyMap<string, TrendBuildEdit>>>({});
  const [accountModules, setAccountModules] = useState<Record<string, ReadonlyMap<string, TrendModule>>>({});
  const detailRef = useRef<HTMLElement>(null);
  const screen = useChartFullscreen();
  const { frame: chartFrame, fullscreen, control: fullscreenControl } = screen;
  const [tableQuery, setTableQuery] = useState('');

  const account = useAccount();
  const hasAccountBuilds = !!account?.operatorBuilds && Object.keys(account.operatorBuilds).length > 0;
  const accountBuilds = accountMode && hasAccountBuilds ? account?.operatorBuilds : undefined;
  const editScope = accountBuilds ? `${account?.server}:${account?.importedAt}` : 'max';
  const edits = buildEdits[editScope];
  const [ranking, setRanking] = useState<CommunityRosterRankings>();
  const [rankingError, setRankingError] = useState(false);
  const [rankingAttempt, setRankingAttempt] = useState(0);

  const hasModules = usesStats(x) || usesStats(y);
  const hasSkillStats = usesSkillStats(x) || usesSkillStats(y);
  // No skill keeps earlier links and the plain roster stats; the other two put a skill on every operator.
  const skillMode: SkillMode = !hasSkillStats ? 'none' : query.skills === 'best' ? 'best' : query.skills === 'default' ? 'default' : 'none';
  const skillStats = skillMode !== 'none';
  const highestLabel = highestSkillLabel(x, y);
  const skillModes = useMemo(() => [
    { value: '', label: 'No skill' }, { value: 'default', label: 'Default skills' }, { value: 'best', label: highestLabel },
  ], [highestLabel]);
  const skillChoices = useMemo(() => readSkillChoices(query.os), [query.os]);
  const damage = DAMAGE_TYPES.find(type => type === query.damage) ?? '';
  const community = usesCommunity(x) || usesCommunity(y);
  // Default skills rank each operator's skills by community M3 counts, and the card explains its default.
  const needsRanking = community || hasSkillStats && (skillMode === 'default' || !!query.operator);
  // Skill bonuses and skill damage types come from the calculator's skill descriptions.
  const loadProfiles = hasModules || pinsOpen || !!query.pins || !!query.operator || !!damage;
  const { roster, profiles, error, retry } = useCalculatorRoster(reviewed, loadProfiles);
  const clock = useReaderClock(now, { onFocus: true, tickMs: 60_000 });
  const siteServer = useSiteServer();
  const today = Math.floor(+serverCalendarTime(new Date(clock), siteServer) / DAY_MS) * DAY_MS;

  useEffect(() => {
    if (!needsRanking || ranking) return;
    const controller = new AbortController();
    void fetch('/api/community/rankings?server=all&view=roster', { cache: 'no-store', signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Community rankings unavailable');
        return response.json() as Promise<CommunityRosterRankings>;
      }).then(value => {
        if (!controller.signal.aborted) { setRanking(value); setRankingError(false); }
      }).catch(() => { if (!controller.signal.aborted) setRankingError(true); });
    return () => controller.abort();
  }, [needsRanking, ranking, rankingAttempt]);

  const released = useMemo(() => operators.filter(op => {
    const release = trendsRelease(op);
    return release ? release.at <= clock : !op.isFuture;
  }), [operators, clock]);
  const classes = options(released.map(op => op.class), 'All classes');
  const className = classes.some(option => option.value === query.class) ? query.class : '';
  const branches = options(released.filter(op => !className || className === op.class).map(op => op.branch), 'All branches');
  const branch = branches.some(option => option.value === query.branch) ? query.branch : '';
  const rarity = rarities.some(option => option.value === query.rarity) ? query.rarity : '';
  const nameToProfile = useMemo(() => new Map(profiles.map(profile => [profile.name, profile])), [profiles]);
  const filtered = useMemo(() => released.filter(op => (!className || op.class === className) &&
    (!branch || op.branch === branch) && (!rarity || String(op.rarity) === rarity)
    && (!damage || operatorDamageTypes(op, nameToProfile.get(op.name)).has(damage as TrendDamage))
    && (!accountBuilds || Object.hasOwn(accountBuilds, op.name))), [released, className, branch, rarity, damage, nameToProfile, accountBuilds]);
  const pins = useMemo(() => new Map([...readChoices(query.pins, /^[0-3]$/)].map(([id, slot]) => [id, Number(slot)])), [query.pins]);
  const sharedModules = useMemo(() => readChoices(query.modules, /^(?:none|[pat][1-3])$/) as Map<string, TrendModule>, [query.modules]);
  const moduleOverrides = accountBuilds ? accountModules[editScope] : sharedModules;
  const defaultModule = modules.find(option => option.value === query.module)?.value ?? 'none';
  const idToProfile = useMemo(() => new Map(profiles.map(profile => [profile.id, profile])), [profiles]);
  const pinnedNames = useMemo(() => new Set([...pins.keys()].flatMap(id => {
    const profile = idToProfile.get(id);
    return profile ? [profile.name] : [];
  })), [pins, idToProfile]);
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
  const hidden = useMemo(() => readExcluded(query.hide), [query.hide]);
  const shown = useMemo(() => hidden.size ? filtered.filter(op => !hidden.has(op.name)) : filtered, [filtered, hidden]);
  const points = useMemo(() => trendPoints(shown, profiles, {
    x, y, skillMode, skillOverrides: skillChoices, pinnedSkills: pins, onlyPinned, module: defaultModule, modules: moduleOverrides,
    accountBuilds, edits, target: initialTarget, allies: 1, enemies: 1, today, rankings: ranking,
  }), [shown, profiles, x, y, skillMode, skillChoices, pins, onlyPinned, defaultModule, moduleOverrides, accountBuilds, edits, today, ranking]);
  const xAxis = useMemo((): PlotAxis => ({
    label: axisLabel(x) + (skillStats && usesSkillStats(x) ? ' with skills' : ''),
    kind: x === 'releaseDate' || x === 'birthday' ? 'date' : x === 'rarity' ? 'step' : undefined,
    format: (value, tick) => formatAxis(x, value, tick),
  }), [x, skillStats]);
  const yAxis = useMemo((): PlotAxis => ({
    label: axisLabel(y) + (skillStats && usesSkillStats(y) ? ' with skills' : ''),
    kind: y === 'releaseDate' || y === 'birthday' ? 'date' : y === 'rarity' ? 'step' : undefined,
    format: (value, tick) => formatAxis(y, value, tick),
  }), [y, skillStats]);
  const plotted = useMemo(() => points.map((point): PlotPoint => ({
    id: point.operator.name, name: point.operator.name, icon: getOperatorIconPath(point.operator),
    color: point.operator.rarity ? `var(--rarity-${point.operator.rarity})` : 'var(--text-dim)',
    x: point.x.value, y: point.y.value, flag: point.skill?.source === 'chosen',
  })), [points]);
  const { aliases } = useOperatorSearchCatalogue(tableOpen && !!tableQuery.trim());
  const tableRank = useMemo(() => {
    const rank = operatorSearchMatcher(tableQuery, aliases);
    return (point: PlotPoint) => rank({ name: point.name });
  }, [tableQuery, aliases]);
  const skillByName = useMemo(() => new Map(points.flatMap(point => point.skill ? [[point.operator.name, skillLabel(point.skill) + (skillAssumes(point.skill) && ` (${skillAssumes(point.skill)})`)]] : [])), [points]);
  // The chart follows the address at once. The card lingers a moment so it can fade out.
  const plottedSelection = query.operator ? points.find(point => point.operator.name === query.operator)?.operator.name : undefined;
  const card = useLingering(query.operator || undefined);
  const point = points.find(point => point.operator.name === card.value);
  const selected = point?.operator ?? filtered.find(op => op.name === card.value);
  const selectedProfile = selected ? nameToProfile.get(selected.name) : undefined;
  const selectedId = selectedProfile?.id;
  const selectedOwned = selected ? accountBuilds?.[selected.name] : undefined;
  const selectedEdit = selectedId ? edits?.get(selectedId) : undefined;
  const selectedModule = selectedId ? moduleOverrides?.get(selectedId) : undefined;
  const inheritedModule = selectedOwned && selectedProfile ? importedTrendModule(selectedProfile, selectedOwned) : defaultModule;
  const selectedPin = selectedId ? pins.get(selectedId) : undefined;
  const selectedBuild = selectedProfile && trendBuild(selectedProfile, selectedModule ?? inheritedModule, false, selectedOwned, selectedEdit);
  const rankingRow = useMemo(() => selected ? ranking?.roster?.find(row => row.operator === selected.name) : undefined, [ranking, selected]);
  const selectedChoice = selectedId ? skillChoices.get(selectedId) ?? 0 : 0;
  function chooseSkill(slot: number) {
    if (!selectedId) return;
    const next = new Map(skillChoices);
    if (slot) next.set(selectedId, slot);
    else next.delete(selectedId);
    update({ os: writeChoices(next) });
  }
  const picker: SkillPicker | undefined = hasSkillStats && selectedBuild && unlockedSkills(selectedBuild).length ? {
    choice: unlockedSkills(selectedBuild).some(skill => skill.slot === selectedChoice) ? selectedChoice : 0,
    choose: chooseSkill,
    fallback: trendDefaultSkill(selectedBuild, selected?.rarity, rankingRow, selectedOwned),
    pending: !ranking && !rankingError,
    auto: skillMode === 'default' ? 'Auto uses the default skill.' : skillMode === 'best' ? `Auto uses the ${highestLabel.replace(/^Highest/, 'highest')}.`
      : 'Auto shows the stat without a skill.',
  } : undefined;
  const selectOperator = useCallback((operator: string) => update({ operator }), [update]);
  const clearOperator = useCallback(() => update({ operator: '' }), [update]);
  function setHidden(names: Iterable<string>, extra?: Partial<typeof defaultQuery>) {
    update({ hide: writeExcluded(names), ...extra });
  }
  /** Takes an operator off the plot, or puts it back, from its card. */
  function toggleExcluded(name: string) {
    if (hidden.has(name)) setHidden([...hidden].filter(entry => entry !== name));
    else {
      setHidden([...hidden, name], { operator: '' });
      focusChart(chartFrame);
    }
  }
  const excludedItems = useMemo(() => [...hidden].map(name => ({ id: name, name })), [hidden]);
  function selectFromList(operator: string) {
    selectOperator(operator);
    // Let the suggestion's touch activation finish before scrolling the chart under it.
    requestAnimationFrame(() => {
      if (document.activeElement instanceof HTMLInputElement && window.matchMedia('(pointer: coarse)').matches) {
        focusChart(chartFrame);
      }
      chartFrame.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  function dismissDetail() {
    if (detailRef.current?.contains(document.activeElement)) focusChart(chartFrame);
    selectOperator('');
  }
  useDismissSelection(!!query.operator, clearOperator);
  const calculatorLoading = loadProfiles && !roster && !error;
  const communityLoading = community && !ranking && !rankingError;
  function setPin(id: string, operator?: string) {
    const next = new Map(pins);
    if (operator) next.set(id, 0);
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
      if (skillChoices.has(selectedId)) chooseSkill(0);
    }
  }
  function pinOperator(id: string) {
    const profile = idToProfile.get(id);
    if (!profile) return;
    setPin(id, profile.name);
  }

  return <>
    <div className={css.groups} data-trends-selection>
      <ControlGroup label="Axes">
        <Pick label="X axis" options={axes} value={x} change={x => update({ x })} />
        <Pick label="Y axis" options={axes} value={y} change={y => update({ y })} />
      </ControlGroup>
      <ControlGroup label="Filters">
        <Pick label="Class" options={classes} value={className} change={value => update({ class: value, branch: '' })} />
        <Pick label="Branch" options={branches} value={branch} change={branch => update({ branch })} />
        <Pick label="Rarity" options={rarities} value={rarity} change={rarity => update({ rarity })} />
        <Pick label="Damage type" options={damageTypes} value={damage} change={damage => update({ damage })} />
      </ControlGroup>
      {(hasModules && !accountBuilds || hasSkillStats) && <ControlGroup label="Builds and skills" wide>
        {hasModules && !accountBuilds && <Pick label="Default modules" options={modules} value={defaultModule} change={module => update({ module })} />}
        {hasSkillStats && <Pick label="Skill bonuses" options={skillModes} value={skillMode === 'none' ? '' : skillMode} change={skills => update({ skills })} />}
      </ControlGroup>}
    </div>
    <section className={css.pinSection} aria-label="Find and pin operators" data-trends-selection>
      <div className={css.pinToolbar}>
        <div className={css.pinSearch}>
          <BuildSearch operators label="Find operator" placeholder="Search operators…" choices={searchChoices} pick={selectFromList} />
        </div>
        <button type="button" className="ghost btn-sm" aria-expanded={pinsOpen} aria-controls="trends-pins"
          onClick={() => setPinsOpen(open => !open)}>Pin operators{pins.size > 0 && ` (${pins.size})`}</button>
        {pins.size > 0 && <label className="check">
          <input type="checkbox" checked={onlyPinned} onChange={event => update({ onlyPinned: event.target.checked ? '1' : '' })} />
          Only pinned operators
        </label>}
        {hasAccountBuilds ? <SegmentedControl label="Build source"
          options={[{ value: 'max', label: 'Max level' }, { value: 'account', label: 'Imported account' }]}
          value={accountBuilds ? 'account' : 'max'} onChange={value => setAccountMode(value === 'account')} /> : <>
          <span className="hint">Max level</span>
          <Link className="ghost btn-sm" href="/account">Import account</Link>
        </>}
      </div>
      <div id="trends-pins" hidden={!pinsOpen} className={css.pinEditor}>
        {pinsOpen && <div className={css.pinSearch}>
          <BuildSearch operators label="Pin an operator" placeholder="Add an operator…" choices={pinChoices} pick={pinOperator} />
        </div>}
        {pinsOpen && pins.size > 0 && <ul className={css.pins}>
          {[...pins.keys()].map(id => {
            const profile = idToProfile.get(id);
            const name = profile?.name ?? id;
            const plotted = points.some(point => point.operator.name === name);
            const visible = filtered.some(operator => operator.name === name);
            return <li key={id} className={css.pin}>
              <div className={css.pinFields}>
                {profile ? <button type="button" className="btn-bare" onClick={() => selectFromList(name)}>{name}</button> : <span>{name}</span>}
                <XButton label={`Unpin ${name}`} onClick={() => setPin(id)} />
              </div>
              {!plotted && !calculatorLoading && !communityLoading && <small className="hint">{visible ? 'No value for these axes' : 'Outside the current roster filters'}</small>}
            </li>;
          })}
        </ul>}
      </div>
    </section>
    <section className={`panel ${css.panel}`} aria-label="Operator trends chart">
      <div className={css.panelTop}>
        <p role="status" className="hint">{points.length} of {onlyPinned ? pins.size : filtered.length} {onlyPinned ? 'pinned ' : ''}operators plotted
          {hidden.size > 0 && ` · ${hidden.size} excluded`}
          {calculatorLoading && ' · Loading build profiles…'}
          {communityLoading && ' · Loading community stats…'}
          {!community && skillMode === 'default' && !ranking && !rankingError && ' · Loading community skill data…'}
          {!community && skillMode === 'default' && rankingError && ' · Community skill data unavailable: using each operator’s last skill'}
          {community && ranking && !ranking.roster && ' · Waiting for enough community contributors'}
          {community && ranking?.roster && ` · ${ranking.contributors.toLocaleString('en-US')} opted-in accounts`}
        </p>
        <InfoPopover label="How Operator Trends works">
          <p>Portrait underlines and dots show rarity. Pinned operators keep a teal outline. Use the table or arrow keys to reach overlapping points. Release dates use the Global calendar. Stat axes include the build’s level, trust, potential and module.</p>
          <p>Max-level builds start at the highest promotion and level, full trust, potential 1 and no module. Imported builds use the saved account. Select an operator to edit its build.</p>
          <p>Skill bonuses read HP, Attack, Defense, Resistance and Block count with a skill active, at the build’s skill rank. Default skills uses the skill most accounts raise to Mastery 3, or your in-game default for an imported account. Highest picks the skill with the highest value on the named axis. Select an operator to choose its skill yourself; a teal corner marks those operators. The operator’s own stated bonuses count, including a bonus for a whole group it belongs to. Stacks count at their stated maximum and later-activation bonuses at their strongest; the selected card says so. Chance effects, uncapped stacks, bonuses given to nearby allies or summons, and talents are left out.</p>
          <p>Damage type keeps operators whose normal attack or any skill deals that type.</p>
          <p>Select an operator and choose Exclude to take it off the plot. Excluded operators are listed under the chart, where you can put them back.</p>
          <p>Community stats come from opted-in accounts. Use class, branch and rarity to compare similar operators.</p>
        </InfoPopover>
      </div>
      {(error && loadProfiles || rankingError && community) && <p className="hint" role="status">
        {error && loadProfiles && <>Only reviewed build profiles loaded. <button type="button" className="ghost btn-sm" onClick={retry}>Retry build profiles</button>{' '}</>}
        {rankingError && community && <>Community stats unavailable. <button type="button" className="ghost btn-sm" onClick={() => {
          setRankingError(false); setRankingAttempt(value => value + 1);
        }}>Retry community stats</button></>}
      </p>}
      <ChartFrame state={screen} label="Operator trends full screen">
          {points.length ? <TrendChart resetKey={[x, y, className, branch, rarity, damage, skillMode, accountMode, onlyPinned ? query.pins : '', query.hide].join(':')}
            points={plotted} x={xAxis} y={yAxis} noun={noun} pinned={pinnedNames} selected={plottedSelection}
            onSelect={selectOperator} onClear={clearOperator} fullscreen={!!fullscreen} fullscreenControl={fullscreenControl} />
            : <div>
              {fullscreen && fullscreenControl}
              <p className={css.empty}>{calculatorLoading || communityLoading ? 'Loading chart…' : 'No operators have values for both axes with these settings.'}</p>
            </div>}
          <span className="visually-hidden" role="status">{selected && !card.leaving && `Selected operator: ${selected.name}`}</span>
          {selected && <aside ref={detailRef} data-trends-selection data-trends-card data-leaving={card.leaving || undefined}
            className={`panel ${css.detail}`} aria-label="Selected operator"
            onKeyDown={event => {
              if (event.key === 'Escape' && !event.defaultPrevented &&
                !(event.target instanceof Element && event.target.closest('dialog[open]'))) {
                event.preventDefault();
                dismissDetail();
              }
            }}>
            <PointDetail key={selected.name} operator={selected} point={point} build={selectedBuild} x={x} y={y}
              skillMode={hasSkillStats ? skillMode : undefined} picker={picker}
              pinned={selectedPin !== undefined} pin={() => { if (selectedId) setPin(selectedId, selected.name); }}
              excluded={hidden.has(selected.name)} exclude={() => toggleExcluded(selected.name)}
              module={selectedModule} defaultModule={inheritedModule}
              changeModule={choice => { if (selectedId) setModule(selectedId, choice); }}
              imported={!!selectedOwned} assumed={selectedOwned ? [
                ...(selectedOwned.trust === undefined ? ['100% trust'] : []),
                ...(selectedOwned.potential === undefined ? ['P1'] : []),
                ...(selectedOwned.equippedModule === undefined ? ['no module'] : []),
                ...(selectedOwned.equippedModule != null && inheritedModule === 'none' ? ['no module (equipped module unavailable)'] : []),
              ] : []}
              hasEdits={!!selectedEdit || !!selectedModule || !!selectedChoice}
              editBuild={editSelected} resetBuild={() => editSelected()} clear={dismissDetail} />
          </aside>}
      </ChartFrame>
      <ExcludedList items={excludedItems} noun={noun} restoreAll={() => setHidden([])}
        restore={name => setHidden([...hidden].filter(entry => entry !== name))} />
      <details className={css.tableDisclosure} onToggle={event => setTableOpen(event.currentTarget.open)}>
        <summary>Plotted operators</summary>
        {tableOpen && <PointsTable points={plotted} x={xAxis} y={yAxis} noun={noun} selected={plottedSelection} onSelect={selectFromList}
          query={tableQuery} setQuery={setTableQuery} rank={tableRank}
          detail={skillStats || skillChoices.size ? row => skillByName.get(row.name) : undefined} />}
      </details>
    </section>
  </>;
}
