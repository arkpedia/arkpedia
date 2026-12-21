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
import { useDpsWords } from '@/components/dps/words';
import { OPERATOR_TEXT } from '@/components/operators/strings';
import { slot, withSlots } from '@/components/pulls/withSlots';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteLocale, useSiteText, type SiteText } from '@/lib/i18n/useSiteText';
import { DAMAGE_TYPES, operatorDamageTypes, type TrendDamage } from '@/lib/trends/damageTypes';
import type { DefaultSkill } from '@/lib/trends/defaultSkill';
import {
  axisUnit, editTrendBuild, formatAxisNumber, highestSkill, importedTrendModule, moduleStages, trendBuild, trendDefaultSkill, trendPoints,
  trendsRelease, unlockedSkills, usesCommunity, usesSkillStats, usesStats,
  type Axis, type SkillMode, type TrendBuildEdit, type TrendModule, type TrendPoint, type TrendsOperator,
} from '@/lib/trends/metrics';
import type { PlotAxis, PlotPoint } from '@/lib/trends/plot';
import { readChoices, readSkillChoices, writeChoices } from '@/lib/trends/urlState';
import {
  canLog, colorGroups, countBy, inRange, inYears, readKeys, readNumber, readYear, usesLog, writeKeys, yearOf, type ColorGroup,
} from '@/lib/trends/display';
import { keyOrder, operatorKey, OPERATOR_COLORS, OPERATOR_GROUPS, type OperatorColor, type OperatorGroup } from '@/lib/trends/groups';
import { OBTAIN_METHODS, type ObtainMethod } from '@/lib/operators/obtainMethods';
import { useReaderClock } from '@/lib/time/readerClock';
import { useSiteServer } from '@/lib/time/siteServer';
import { DAY_MS, serverCalendarTime } from '@/lib/time/servers.mjs';
import TrendChart, { type TrendLine } from './TrendChart';
import {
  ActiveFilters, ChartFrame, ControlGroup, DisplayControls, ExcludedList, focusChart, Legend, options, Pick, PlotHighlights, PointsTable,
  RangeFields, readExcluded, revealChart, useChartFullscreen, useDismissSelection, useLingering, writeExcluded,
  type ActiveFilter, type PlotKind,
} from './TrendParts';
import { TRENDS_TEXT } from './strings';
import css from './Trends.module.css';

const noun = 'operator';

const rarityValues = ['', ...[6, 5, 4, 3, 2, 1].map(String)];
const moduleValues: TrendModule[] = ['none', ...moduleStages.map(level => `p${level}` as const)];
const defaultQuery = {
  x: 'releaseDate', y: 'hp', class: '', branch: '', rarity: '', damage: '', operator: '',
  pins: '', onlyPinned: '', module: 'none', modules: '', skills: '', os: '', hide: '',
  // Scales (`linear` or `log`; stat axes start on log), filters, value ranges and how the chart draws.
  xs: '', ys: '', faction: '', obtain: '', from: '', to: '', xmin: '', xmax: '', ymin: '', ymax: '',
  plot: '', group: '', color: '', off: '', trend: '', dots: '',
};
/** The filter keys Clear all empties. */
const filterKeys = ['class', 'branch', 'rarity', 'damage', 'faction', 'obtain', 'from', 'to', 'xmin', 'xmax', 'ymin', 'ymax'] as const;
type TrendSkill = NonNullable<TrendPoint['skill']>;
/** What a plotted skill value assumes (lib/trends/skillStats.ts), by the message that words it. */
const assumptions = {
  'max stacks': 'operator.assumes.maxStacks', 'later activation': 'operator.assumes.laterActivation', doubled: 'operator.assumes.doubled',
} as const;

/**
 * The Operators view's words for values the lib hands over as kinds: axis names and values,
 * skills and what they assume, and the Skill bonuses option that maximises a stat.
 */
function useOperatorWords() {
  const t = useSiteText(TRENDS_TEXT);
  const sorts = useSiteText(OPERATOR_TEXT);
  const { rankLabel } = useDpsWords();
  const locale = useSiteLocale();
  return useMemo(() => {
    const axisLabel = (axis: Axis) => sorts(`sort.${axis}` as Parameters<typeof sorts>[0]);
    const formatAxis = (axis: Axis, value: number, tick = false) => {
      const number = formatAxisNumber(axis, value, locale, tick);
      const unit = axisUnit(axis);
      return unit ? t(`unit.${unit}`, { value: number }) : number;
    };
    const skillLabel = (skill: TrendSkill) => skill.rank
      ? t('operator.slotRanked', { slot: skill.slot, name: skill.name, rank: rankLabel(skill.rank) })
      : t('operator.slotNamed', { slot: skill.slot, name: skill.name });
    const skillAssumes = (skill: TrendSkill) => (skill.assumes ?? [])
      .map(note => note in assumptions ? t(assumptions[note as keyof typeof assumptions]) : note).join(', ');
    /** "Highest Attack skill", and how Auto says it: "Auto uses the highest Attack skill." */
    const highest = (x: Axis, y: Axis) => {
      const { axis, which } = highestSkill(x, y);
      const suffix = !axis ? 'Stat' : which === 'x' ? 'X' : which === 'y' ? 'Y' : '';
      const values = axis ? { axis: axisLabel(axis) } : undefined;
      return { label: t(`operators.skills.highest${suffix}`, values), auto: t(`operator.auto.highest${suffix}`, values) };
    };
    return { t, axisLabel, formatAxis, skillLabel, skillAssumes, highest };
  }, [t, sorts, rankLabel, locale]);
}

/** Why a skill is an operator's default, as the skill picker says it. */
function defaultReason(t: SiteText<typeof TRENDS_TEXT.messages>, choice: DefaultSkill) {
  if (choice.reason === 'community' && choice.share !== undefined) {
    return t('operator.default.communityShare', { share: Math.round(choice.share) });
  }
  return t(`operator.default.${choice.reason}`);
}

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

// Reveal the editor inside the card without scrolling the plot or moving focus.
function revealEditor({ currentTarget: editor }: { currentTarget: HTMLDetailsElement }) {
  const card = editor.closest<HTMLElement>('[data-trends-card]');
  if (!editor.open || !card || card.scrollHeight <= card.clientHeight) return;
  const header = card.firstElementChild;
  if (header) card.scrollTop += editor.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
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
  const { t, axisLabel, formatAxis, skillLabel, skillAssumes } = useOperatorWords();
  const { branchName } = useOfficialRecordNames();
  const [previewOpen, setPreviewOpen] = useState(false);
  const closePreview = useCallback(() => setPreviewOpen(false), []);
  const icon = getOperatorIconPath(operator);
  const profile = build?.character;
  const canSetModule = !!profile?.module && build?.elite === 2;
  const variants = [profile?.module, profile?.alternateModule, profile?.thirdModule];
  const inherited = variants['pat'.indexOf(defaultModule[0])];
  const moduleOptions = [
    { value: '', label: imported ? (inherited ? t('operator.module.imported', { name: inherited.name, level: defaultModule[1] })
      : t('operator.module.importedNone')) : t('operator.module.useDefault') },
    { value: 'none', label: t('operator.module.none') },
    ...variants.flatMap((model, index) => model ? model.stages.map((_, i) => ({
      value: `${'pat'[index]}${i + 1}`, label: t(model.statsOnly ? 'operator.module.stageStatsOnly' : 'operator.module.stage', { name: model.name, level: i + 1 }),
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
            : <Link prefetch={false} href={operatorHref(operator.name, null)}>{operator.name}</Link>}
          <span>{operator.rarity ? `${operator.rarity}★` : ''} {operator.branch ? branchName(operator.branch) : operator.class}</span>
        </div>
      </div>
      <XButton label={t('card.deselect.operator')} onClick={clear} />
    </div>
    {build && <p className={css.buildLabel}>{t('operator.build', { elite: build.elite, level: build.level, potential: build.potential, trust: build.trust ?? '' })}
      {imported && assumed.length > 0 && <small>{t('operator.assumed', { list: assumed.join(', ') })}</small>}
    </p>}
    {point ? <dl className={css.values}>
      {/* In groups both values are the Y axis's stat: show it once. */}
      {(x === y ? ['y'] as const : ['x', 'y'] as const).map(key => {
        const axis = key === 'x' ? x : y;
        const measure = point[key];
        const plain = point.plain?.[key];
        return <div key={key}><dt>{axisLabel(axis)}</dt><dd>
          {formatAxis(axis, measure.value)}
          {plain !== undefined && plain !== measure.value && <small> {t('operator.from', { value: formatAxis(axis, plain) })}</small>}
        </dd></div>;
      })}
    </dl> : <p className="hint">{t(excluded ? 'card.excluded' : 'operator.noValue')}</p>}
    {point && skillMode && (point.skill || skillMode === 'best') && <p className={css.skillNote}>
      {point.skill ? <>{withSlots(skillAssumes(point.skill)
        ? t('operator.skillActiveAssuming', { skill: slot('skill'), assumes: skillAssumes(point.skill) })
        : t('operator.skillActive', { skill: slot('skill') }), { skill: <strong>{skillLabel(point.skill)}</strong> })}
        {point.skill.source && <span data-skill-source={point.skill.source}> {t(`operator.source.${point.skill.source}`)}</span>}</>
        : t('operator.noSkillRaises')}
    </p>}
    <div className={css.detailControls}>
      {!pinned && profile && <button type="button" className="ghost btn-sm" onClick={pin}>{t('operator.pin')}</button>}
      <button type="button" className="ghost btn-sm" onClick={exclude}>{t(excluded ? 'card.showAgain' : 'card.exclude')}</button>
    </div>
    {build && <div className={css.editors}>
      <details className={css.buildEditor} onToggle={revealEditor}>
        <summary>{t('operator.editBuild')}</summary>
        <div className={css.buildFields}>
          {canSetModule && <Pick label={t('operator.module')} value={module ?? ''} options={moduleOptions} change={changeModule} />}
          <BuildStatFields b={build} set={changes => editBuild(normalize({ ...build, ...changes }))} />
          {hasEdits && <button type="button" className="ghost btn-sm" onClick={resetBuild}>{t('operator.resetBuild')}</button>}
        </div>
      </details>
      {picker && <details className={css.buildEditor} onToggle={revealEditor}>
        <summary>{t('operator.skillDetails')}</summary>
        <div className={css.skillPicker} data-trends-reveal>
          <SegmentedControl label={t('operator.skill')} value={picker.choice} onChange={picker.choose} options={[
            { value: 0, label: t('operator.auto'), title: picker.auto },
            ...unlockedSkills(build).map(skill => ({ value: skill.slot, label: t('operator.slot', { slot: skill.slot }),
              ariaLabel: t('operator.slotNamed', { slot: skill.slot, name: skill.name }), title: skill.name })),
          ]} />
          <ul className={css.skillNames}>
            {unlockedSkills(build).map(skill => <li key={skill.slot} data-current={point?.skill?.slot === skill.slot || undefined}>
              <span className={css.skillSlot}>{t('operator.slot', { slot: skill.slot })}</span> {skill.name}
              {skill.slot === picker.fallback.slot && <small data-default-skill> {t('operator.default', { reason: picker.pending && picker.fallback.reason === 'fallback'
                ? t('operator.default.loading') : defaultReason(t, picker.fallback) })}</small>}
            </li>)}
          </ul>
          <p className="hint">{picker.choice ? t('operator.autoReturns') : picker.auto}</p>
        </div>
      </details>}
    </div>}
    {previewOpen && operator.rarity && <LazyOperatorPreview nativeModal
      item={{ name: operator.name, icon, rarity: operator.rarity }} onClose={closePreview} />}
  </>;
}

export default function OperatorTrends({ operators, reviewed, now }: {
  operators: TrendsOperator[]; reviewed: Profile[]; now: number;
}) {
  const words = useOperatorWords();
  const { t, axisLabel, formatAxis, skillLabel, skillAssumes } = words;
  const { branchName } = useOfficialRecordNames();
  const axes = useMemo(() => ROSTER_SORT_OPTIONS.map(option => ({
    value: option.value, label: axisLabel(option.value),
    group: t(usesCommunity(option.value) ? 'operators.axisGroup.community' : 'operators.axisGroup.base'),
  })), [t, axisLabel]);
  const rarities = useMemo(() => rarityValues.map(value => ({ value, label: value ? `${value}★` : t('operators.allRarities') })), [t]);
  const modules = useMemo(() => moduleValues.map(value => ({ value,
    label: value === 'none' ? t('operators.modules.none') : t('operators.modules.primary', { level: value[1] }) })), [t]);
  const damageTypes = useMemo(() => [{ value: '', label: t('operators.allDamage') },
    ...DAMAGE_TYPES.map(value => ({ value, label: t(`operators.damage.${value}`) }))], [t]);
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

  // In groups the X axis is the group, so both values come from the Y axis's stat, and nothing
  // the hidden X axis would need (modules, skills, community stats) is loaded for it.
  const plot: PlotKind = query.plot === 'groups' ? 'groups' : 'scatter';
  const valueX = plot === 'groups' ? y : x;
  const hasModules = usesStats(valueX) || usesStats(y);
  const hasSkillStats = usesSkillStats(valueX) || usesSkillStats(y);
  // No skill keeps earlier links and the plain roster stats; the other two put a skill on every operator.
  const skillMode: SkillMode = !hasSkillStats ? 'none' : query.skills === 'best' ? 'best' : query.skills === 'default' ? 'default' : 'none';
  const skillStats = skillMode !== 'none';
  const highest = words.highest(valueX, y);
  const skillModes = useMemo(() => [
    { value: '', label: t('operators.skills.none') }, { value: 'default', label: t('operators.skills.default') }, { value: 'best', label: highest.label },
  ], [t, highest.label]);
  const skillChoices = useMemo(() => readSkillChoices(query.os), [query.os]);
  const damage = DAMAGE_TYPES.find(type => type === query.damage) ?? '';
  const community = usesCommunity(valueX) || usesCommunity(y);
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
  const classes = options(released.map(op => op.class), t('operators.allClasses'));
  const className = classes.some(option => option.value === query.class) ? query.class : '';
  const branches = options(released.filter(op => !className || className === op.class).map(op => op.branch), t('operators.allBranches'))
    .map(option => option.value ? { ...option, label: branchName(option.value) } : option);
  const branch = branches.some(option => option.value === query.branch) ? query.branch : '';
  const rarity = rarities.some(option => option.value === query.rarity) ? query.rarity : '';
  const factions = useMemo(() => options(released.flatMap(op => [op.faction ?? null, ...op.umbrellaFactions ?? []]), t('operators.allFactions')), [released, t]);
  const faction = factions.some(option => option.value === query.faction) ? query.faction : '';
  const obtains = useMemo(() => [{ value: '', label: t('operators.anyObtain') }, ...OBTAIN_METHODS
    .filter(method => released.some(op => op.obtain?.methods.includes(method.key)))
    .map(method => ({ value: method.key, label: t(`operators.obtain.${method.key}`) }))], [released, t]);
  const obtain = obtains.some(option => option.value === query.obtain) ? query.obtain as ObtainMethod : '';
  const years = useMemo(() => [...new Set(released.flatMap(op => {
    const release = trendsRelease(op);
    return release ? [yearOf(release.dayStart)] : [];
  }))].sort((a, b) => a - b), [released]);
  const yearOptions = useMemo(() => [{ value: '', label: t('years.any') }, ...years.map(year => ({ value: String(year), label: String(year) }))], [years, t]);
  const from = readYear(query.from), to = readYear(query.to);
  const nameToProfile = useMemo(() => new Map(profiles.map(profile => [profile.name, profile])), [profiles]);
  const filtered = useMemo(() => released.filter(op => (!className || op.class === className) &&
    (!branch || op.branch === branch) && (!rarity || String(op.rarity) === rarity)
    && (!damage || operatorDamageTypes(op, nameToProfile.get(op.name)).has(damage as TrendDamage))
    && (!faction || op.faction === faction || !!op.umbrellaFactions?.includes(faction))
    && (!obtain || !!op.obtain?.methods.includes(obtain))
    && inYears(trendsRelease(op)?.dayStart, from, to)
    && (!accountBuilds || Object.hasOwn(accountBuilds, op.name))),
  [released, className, branch, rarity, damage, faction, obtain, from, to, nameToProfile, accountBuilds]);

  // How the chart draws: what groups and colours the points, a trend line, dots only.
  const groupBy: OperatorGroup = OPERATOR_GROUPS.find(value => value === query.group) ?? 'rarity';
  const colorBy: OperatorColor = OPERATOR_COLORS.find(value => value === query.color) ?? 'rarity';
  const trend: TrendLine = query.trend === 'all' || query.trend === 'group' ? query.trend : 'off';
  const dotsOnly = query.dots === '1';
  const keyOf = useCallback((by: OperatorGroup, op: TrendsOperator) => operatorKey(by, { ...op, release: trendsRelease(op)?.dayStart }), []);
  const keyLabel = useCallback((by: OperatorGroup, key: string) => by === 'rarity' ? `${key}★`
    : by === 'class' || by === 'year' ? key : t(`operators.how.${key as 'other'}`), [t]);
  // Colours follow the whole released roster, so a filter never repaints the operators it leaves.
  const palette = useMemo((): ColorGroup[] => {
    const counts = countBy(filtered, op => keyOf(colorBy, op));
    if (colorBy === 'rarity') return keyOrder('rarity', released.map(op => keyOf('rarity', op))).reverse()
      .map(key => ({ key, label: keyLabel('rarity', key), color: `var(--rarity-${key})`, count: counts.get(key) ?? 0 }));
    return colorGroups(keyOrder(colorBy, released.map(op => keyOf(colorBy, op))), counts, key => keyLabel(colorBy, key));
  }, [released, filtered, colorBy, keyOf, keyLabel]);
  const colorOf = useMemo(() => new Map(palette.map(group => [group.key, group.color])), [palette]);
  const offGroups = useMemo(() => readKeys(query.off), [query.off]);
  const colorOptions = useMemo(() => OPERATOR_COLORS.map(value => ({ value, label: t(`operators.by.${value}`) })), [t]);
  const groupOptions = useMemo(() => OPERATOR_GROUPS.map(value => ({ value, label: t(`operators.by.${value}`) })), [t]);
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
  const shown = useMemo(() => filtered.filter(op => !hidden.has(op.name) && !offGroups.has(keyOf(colorBy, op))),
    [filtered, hidden, offGroups, colorBy, keyOf]);
  const xRange = useMemo(() => ({ min: readNumber(query.xmin), max: readNumber(query.xmax) }), [query.xmin, query.xmax]);
  const yRange = useMemo(() => ({ min: readNumber(query.ymin), max: readNumber(query.ymax) }), [query.ymin, query.ymax]);
  const kindOf = (axis: Axis) => axis === 'releaseDate' || axis === 'birthday' ? 'date' as const : axis === 'rarity' ? 'step' as const : undefined;
  const xRanged = plot === 'scatter' && !kindOf(x), yRanged = !kindOf(y) || kindOf(y) === 'step';
  const points = useMemo(() => trendPoints(shown, profiles, {
    x: valueX, y, skillMode, skillOverrides: skillChoices, pinnedSkills: pins, onlyPinned, module: defaultModule, modules: moduleOverrides,
    accountBuilds, edits, target: initialTarget, allies: 1, enemies: 1, today, rankings: ranking,
  }).filter(point => (!xRanged || inRange(point.x.value, xRange)) && (!yRanged || inRange(point.y.value, yRange))
    // An operator outside every group, such as one without a rarity, has no column.
    && (plot !== 'groups' || keyOf(groupBy, point.operator) !== '')),
  [shown, profiles, valueX, y, skillMode, skillChoices, pins, onlyPinned, defaultModule, moduleOverrides, accountBuilds, edits, today, ranking,
    xRanged, yRanged, xRange, yRange, plot, groupBy, keyOf]);
  const categories = useMemo(() => plot === 'groups' ? keyOrder(groupBy, points.map(point => keyOf(groupBy, point.operator))) : [],
    [plot, groupBy, points, keyOf]);
  const xLoggable = plot === 'scatter' && canLog(kindOf(x), points.map(point => point.x.value));
  const yLoggable = canLog(kindOf(y), points.map(point => point.y.value));
  // Stat axes start on log; others (community shares, height, block count) start linear.
  const startsLog = (axis: Axis) => usesStats(axis) && axis !== 'block';
  const xLog = usesLog(query.xs, xLoggable, startsLog(x)), yLog = usesLog(query.ys, yLoggable, startsLog(y));
  const xAxis = useMemo((): PlotAxis => plot === 'groups' ? {
    label: t(`operators.by.${groupBy}`), kind: 'category', categories: categories.map(key => keyLabel(groupBy, key)),
    format: value => keyLabel(groupBy, categories[Math.round(value)] ?? ''),
  } : {
    label: skillStats && usesSkillStats(x) ? t('operators.withSkills', { axis: axisLabel(x) }) : axisLabel(x),
    kind: kindOf(x), scale: xLog ? 'log' : undefined,
    format: (value, tick) => formatAxis(x, value, tick),
  }, [plot, groupBy, categories, keyLabel, x, xLog, skillStats, t, axisLabel, formatAxis]);
  const yAxis = useMemo((): PlotAxis => ({
    label: skillStats && usesSkillStats(y) ? t('operators.withSkills', { axis: axisLabel(y) }) : axisLabel(y),
    kind: kindOf(y), scale: yLog ? 'log' : undefined,
    format: (value, tick) => formatAxis(y, value, tick),
  }), [y, yLog, skillStats, t, axisLabel, formatAxis]);
  const plotted = useMemo(() => points.map((point): PlotPoint => {
    const group = keyOf(colorBy, point.operator);
    return {
      id: point.operator.name, name: point.operator.name, icon: getOperatorIconPath(point.operator),
      color: colorOf.get(group) ?? 'var(--text-dim)', group,
      x: plot === 'groups' ? categories.indexOf(keyOf(groupBy, point.operator)) : point.x.value, y: point.y.value,
      flag: point.skill?.source === 'chosen',
    };
  }), [points, colorBy, colorOf, keyOf, plot, categories, groupBy]);
  const { aliases } = useOperatorSearchCatalogue(tableOpen && !!tableQuery.trim());
  const tableRank = useMemo(() => {
    const rank = operatorSearchMatcher(tableQuery, aliases);
    return (point: PlotPoint) => rank({ name: point.name });
  }, [tableQuery, aliases]);
  const skillByName = useMemo(() => new Map(points.flatMap(point => point.skill ? [[point.operator.name, skillAssumes(point.skill)
    ? t('operator.skillAssuming', { skill: skillLabel(point.skill), assumes: skillAssumes(point.skill) }) : skillLabel(point.skill)]] : [])),
  [points, t, skillLabel, skillAssumes]);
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
    auto: skillMode === 'default' ? t('operator.auto.default') : skillMode === 'best' ? highest.auto : t('operator.auto.none'),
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
      revealChart(chartFrame.current);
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

  const rangeChip = (axis: PlotAxis, min: string, max: string) => {
    const low = readNumber(min), high = readNumber(max);
    if (low === undefined && high === undefined) return undefined;
    return low !== undefined && high !== undefined ? t('range.chip.between', { axis: axis.label, min: axis.format(low), max: axis.format(high) })
      : low !== undefined ? t('range.chip.min', { axis: axis.label, min: axis.format(low) }) : t('range.chip.max', { axis: axis.label, max: axis.format(high!) });
  };
  const activeFilters: ActiveFilter[] = [
    className && { key: 'class', label: className, clear: () => update({ class: '', branch: '' }) },
    branch && { key: 'branch', label: branchName(branch), clear: () => update({ branch: '' }) },
    rarity && { key: 'rarity', label: `${rarity}★`, clear: () => update({ rarity: '' }) },
    damage && { key: 'damage', label: t(`operators.damage.${damage}`), clear: () => update({ damage: '' }) },
    faction && { key: 'faction', label: faction, clear: () => update({ faction: '' }) },
    obtain && { key: 'obtain', label: t(`operators.obtain.${obtain}`), clear: () => update({ obtain: '' }) },
    (from || to) && { key: 'years', clear: () => update({ from: '', to: '' }),
      label: from && to ? t('years.chip.between', { from, to }) : from ? t('years.chip.from', { from }) : t('years.chip.to', { to: to! }) },
    xRanged && rangeChip(xAxis, query.xmin, query.xmax) && { key: 'x', label: rangeChip(xAxis, query.xmin, query.xmax)!, clear: () => update({ xmin: '', xmax: '' }) },
    yRanged && rangeChip(yAxis, query.ymin, query.ymax) && { key: 'y', label: rangeChip(yAxis, query.ymin, query.ymax)!, clear: () => update({ ymin: '', ymax: '' }) },
  ].filter((item): item is ActiveFilter => !!item);

  const display = <DisplayControls plot={plot} setPlot={plot => update({ plot: plot === 'groups' ? 'groups' : '' })}
    colors={colorOptions} color={colorBy} setColor={color => update({ color: color === 'rarity' ? '' : color, off: '' })}
    trend={trend} setTrend={trend => update({ trend: trend === 'off' ? '' : trend })}
    dots={dotsOnly} setDots={dots => update({ dots: dots ? '1' : '' })} />;
  const legend = <Legend groups={palette} hidden={offGroups} label={t(`operators.by.${colorBy}`)} setHidden={keys => update({ off: writeKeys(keys) })} />;

  return <>
    <div className={css.groups} data-trends-selection>
      <ControlGroup label={t('group.axes')}>
        {plot === 'groups'
          ? <Pick label={t('pick.group')} options={groupOptions} value={groupBy} change={group => update({ group })} />
          : <Pick label={t('pick.x')} options={axes} value={x} change={x => update({ x, xmin: '', xmax: '' })} />}
        <Pick label={t('pick.y')} options={axes} value={y} change={y => update({ y, ymin: '', ymax: '' })} />
      </ControlGroup>
      <div className={css.pinSearch}>
        <BuildSearch operators label={t('operators.find')} placeholder={t('operators.findPlaceholder')} choices={searchChoices} pick={selectFromList} />
      </div>
      <details className={css.filters}>
        <summary>
          {t('group.settings')}
          <span>{[hasModules && !accountBuilds && defaultModule !== 'none' && modules.find(option => option.value === defaultModule)?.label,
            skillStats && skillModes.find(option => option.value === skillMode)?.label].filter(Boolean).join(' · ')}</span>
        </summary>
        <div className={css.settings}>
          <ControlGroup label={t('group.filters')}>
            <Pick label={t('operators.class')} options={classes} value={className} change={value => update({ class: value, branch: '' })} />
            <Pick label={t('operators.branch')} options={branches} value={branch} change={branch => update({ branch })} />
            <Pick label={t('operators.rarity')} options={rarities} value={rarity} change={rarity => update({ rarity })} />
            <Pick label={t('operators.damage')} options={damageTypes} value={damage} change={damage => update({ damage })} />
            <Pick label={t('operators.faction')} options={factions} value={faction} change={faction => update({ faction })} />
            <Pick label={t('operators.obtain')} options={obtains} value={obtain} change={obtain => update({ obtain })} />
            <Pick label={t('years.fromReleased')} options={yearOptions} value={from ? String(from) : ''} change={from => update({ from })} />
            <Pick label={t('years.toReleased')} options={yearOptions} value={to ? String(to) : ''} change={to => update({ to })} />
          </ControlGroup>
          {(xRanged || yRanged) && <ControlGroup label={t('group.ranges')}>
            {xRanged && <RangeFields label={xAxis.label} min={query.xmin} max={query.xmax} change={(bound, value) => update({ [`x${bound}`]: value })} />}
            {yRanged && <RangeFields label={yAxis.label} min={query.ymin} max={query.ymax} change={(bound, value) => update({ [`y${bound}`]: value })} />}
          </ControlGroup>}
          {(hasModules && !accountBuilds || hasSkillStats) && <ControlGroup label={t('group.builds')}>
            {hasModules && !accountBuilds && <Pick label={t('operators.modules')} options={modules} value={defaultModule} change={module => update({ module })} />}
            {hasSkillStats && <Pick label={t('operators.skills')} options={skillModes} value={skillMode === 'none' ? '' : skillMode} change={skills => update({ skills })} />}
          </ControlGroup>}
        </div>
        {(!hasAccountBuilds || hasModules && !accountBuilds) && <div className={css.buildSource}>
          {hasModules && !accountBuilds && <span className="hint">{t('group.max')}</span>}
          {!hasAccountBuilds && <Link prefetch={false} href="/account">{t('operators.importAccount')}</Link>}
        </div>}
      </details>
    </div>
    <section className={css.pinSection} aria-label={t(`pins.section.${noun}`)} data-trends-selection>
      <div className={css.pinToolbar}>
        <button type="button" className="ghost btn-sm" aria-expanded={pinsOpen} aria-controls="trends-pins"
          onClick={() => setPinsOpen(open => !open)}>{pins.size > 0 ? t('operators.pinCount', { count: pins.size }) : t('operators.pin')}</button>
        <ActiveFilters items={activeFilters} clearAll={() => update(Object.fromEntries(filterKeys.map(key => [key, ''])))} />
        {pins.size > 0 && <label className="check">
          <input type="checkbox" checked={onlyPinned} onChange={event => update({ onlyPinned: event.target.checked ? '1' : '' })} />
          {t(`pins.only.${noun}`)}
        </label>}
        {hasAccountBuilds && <SegmentedControl label={t('operators.source')}
          options={[{ value: 'max', label: t('operators.source.max') }, { value: 'account', label: t('operators.source.account') }]}
          value={accountBuilds ? 'account' : 'max'} onChange={value => setAccountMode(value === 'account')} />}
      </div>
      <div id="trends-pins" hidden={!pinsOpen} className={css.pinEditor}>
        {pinsOpen && <div className={css.pinSearch}>
          <BuildSearch operators label={t('operators.pinAdd')} placeholder={t('operators.pinAddPlaceholder')} choices={pinChoices} pick={pinOperator} />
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
                <XButton label={t('pins.unpin', { name })} onClick={() => setPin(id)} />
              </div>
              {!plotted && !calculatorLoading && !communityLoading && <small className="hint">{t(visible ? 'pins.noValue' : `pins.outside.${noun}`)}</small>}
            </li>;
          })}
        </ul>}
      </div>
    </section>
    <section className={`panel ${css.panel}`} aria-label={t('operators.panel')}>
      <div className={css.panelTop}>
        <p role="status" className="hint">{[
          t(onlyPinned ? 'status.plottedPinned.operator' : 'status.plotted.operator', { count: points.length, total: onlyPinned ? pins.size : filtered.length }),
          hidden.size > 0 && t('status.excluded', { count: hidden.size }),
          calculatorLoading && t('operators.status.loadingProfiles'),
          communityLoading && t('operators.status.loadingCommunity'),
          !community && skillMode === 'default' && !ranking && !rankingError && t('operators.status.loadingSkillData'),
          !community && skillMode === 'default' && rankingError && t('operators.status.skillDataUnavailable'),
          community && ranking && !ranking.roster && t('operators.status.waiting'),
          community && ranking?.roster && t('operators.status.contributors', { count: ranking.contributors, shown: ranking.contributors.toLocaleString('en-US') }),
        ].filter(Boolean).join(' · ')}
        </p>
        <InfoPopover label={t('operators.help')}>
          <p>{t('chart.howTo')}</p>
          {(['1', '2', '3', '4', '5', '6'] as const).map(part => <p key={part}>{t(`operators.help.${part}`)}</p>)}
        </InfoPopover>
      </div>
      {(error && loadProfiles || rankingError && community) && <p className="hint" role="status">
        {error && loadProfiles && <>{t('operators.error.profiles')} <button type="button" className="ghost btn-sm" onClick={retry}>{t('operators.error.retryProfiles')}</button>{' '}</>}
        {rankingError && community && <>{t('operators.error.community')} <button type="button" className="ghost btn-sm" onClick={() => {
          setRankingError(false); setRankingAttempt(value => value + 1);
        }}>{t('operators.error.retryCommunity')}</button></>}
      </p>}
      <ChartFrame state={screen} selected={selected?.name} label={t('operators.fullscreen')}>
          {points.length ? <TrendChart resetKey={[x, y, className, branch, rarity, damage, faction, obtain, from, to, skillMode, accountMode,
            onlyPinned ? query.pins : '', query.hide, plot, groupBy, xLog, yLog, query.xmin, query.xmax, query.ymin, query.ymax,
            colorBy, query.off].join(':')}
            points={plotted} x={xAxis} y={yAxis} noun={noun} pinned={pinnedNames} selected={plottedSelection}
            dotsOnly={dotsOnly} trend={trend} display={display} legend={legend}
            logToggles={{ x: xLoggable ? { on: xLog, set: on => update({ xs: on ? 'log' : 'linear' }) } : undefined,
              y: yLoggable ? { on: yLog, set: on => update({ ys: on ? 'log' : 'linear' }) } : undefined }}
            fittingBuilds={hasModules && calculatorLoading}
            onSelect={selectOperator} onClear={clearOperator} fullscreen={!!fullscreen} fullscreenControl={fullscreenControl} />
            : <div>
              {/* The chart's own controls stay, so a reader who hid every colour can show them again. */}
              <div className={css.chartToolbar}><div className={css.chartDisplay}>{display}</div>{fullscreen && fullscreenControl}</div>
              <p className={css.empty}>{t(calculatorLoading || communityLoading ? 'chart.loading' : 'operators.empty')}</p>
              {fullscreen && legend}
            </div>}
          <span className="visually-hidden" role="status">{selected && !card.leaving && t('card.selected.operator', { name: selected.name })}</span>
          {!fullscreen && !selected && plotted.length > 0 && <PlotHighlights points={plotted} pins={pinnedNames} x={xAxis} y={yAxis}
            noun={noun} select={selectFromList} />}
          {selected && <aside ref={detailRef} data-trends-selection data-trends-card data-leaving={card.leaving || undefined}
            className={`panel ${css.detail}`} aria-label={t('card.label.operator')}
            onKeyDown={event => {
              if (event.key === 'Escape' && !event.defaultPrevented &&
                !(event.target instanceof Element && event.target.closest('dialog[open]'))) {
                event.preventDefault();
                dismissDetail();
              }
            }}>
            <PointDetail key={selected.name} operator={selected} point={point} build={selectedBuild} x={valueX} y={y}
              skillMode={hasSkillStats ? skillMode : undefined} picker={picker}
              pinned={selectedPin !== undefined} pin={() => { if (selectedId) setPin(selectedId, selected.name); }}
              excluded={hidden.has(selected.name)} exclude={() => toggleExcluded(selected.name)}
              module={selectedModule} defaultModule={inheritedModule}
              changeModule={choice => { if (selectedId) setModule(selectedId, choice); }}
              imported={!!selectedOwned} assumed={selectedOwned ? [
                ...(selectedOwned.trust === undefined ? [t('operator.assumed.trust')] : []),
                ...(selectedOwned.potential === undefined ? [t('operator.assumed.potential')] : []),
                ...(selectedOwned.equippedModule === undefined ? [t('operator.assumed.noModule')] : []),
                ...(selectedOwned.equippedModule != null && inheritedModule === 'none' ? [t('operator.assumed.moduleUnavailable')] : []),
              ] : []}
              hasEdits={!!selectedEdit || !!selectedModule || !!selectedChoice}
              editBuild={editSelected} resetBuild={() => editSelected()} clear={dismissDetail} />
          </aside>}
      </ChartFrame>
      {!fullscreen && legend}
      <ExcludedList items={excludedItems} noun={noun} restoreAll={() => setHidden([])}
        restore={name => setHidden([...hidden].filter(entry => entry !== name))} />
      <details className={css.tableDisclosure} onToggle={event => setTableOpen(event.currentTarget.open)}>
        <summary>{t(`table.summary.${noun}`)}</summary>
        {tableOpen && <PointsTable points={plotted} x={xAxis} y={yAxis} noun={noun} selected={plottedSelection} onSelect={selectFromList}
          query={tableQuery} setQuery={setTableQuery} rank={tableRank}
          detail={skillStats || skillChoices.size ? row => skillByName.get(row.name) : undefined} />}
      </details>
    </section>
  </>;
}
