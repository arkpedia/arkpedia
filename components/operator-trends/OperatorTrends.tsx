import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ContentImage, { ContentImg } from '@/components/content/ContentImage';
import BuildSearch, { operatorChoice } from '@/components/dps/BuildSearch';
import { BuildStatFields } from '@/components/dps/BuildEditor';
import { LazyOperatorPreview } from '@/components/operators/LazyOperatorPreview';
import InfoPopover from '@/components/ui/InfoPopover';
import StyledSelect, { type SelectOption } from '@/components/ui/StyledSelect';
import SearchInput from '@/components/ui/SearchInput';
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
import {
  axisLabel, editTrendBuild, formatAxis, importedTrendModule, moduleStages, trendBuild, trendPoints,
  trendsRelease, usesCommunity, usesStats,
  type Axis, type TrendBuildEdit, type TrendModule, type TrendPoint, type TrendsOperator,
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

function options(values: Iterable<string | null>, any: string): SelectOption[] {
  return [{ value: '', label: any }, ...[...new Set(values)].filter((value): value is string => !!value)
    .sort((a, b) => a.localeCompare(b)).map(value => ({ value, label: value }))];
}

const rarities = [{ value: '', label: 'All rarities' }, ...[6, 5, 4, 3, 2, 1].map(value => ({ value: String(value), label: `${value}★` }))];
const axes = ROSTER_SORT_OPTIONS.map(option => ({
  ...option,
  group: usesCommunity(option.value) ? 'Community Stats' : 'Base Stats',
}));
const modules: { value: TrendModule; label: string }[] = [
  { value: 'none', label: 'No modules' },
  ...moduleStages.map(level => ({ value: `p${level}` as const, label: `Primary · Lv ${level}` })),
];
const defaultQuery = {
  x: 'releaseDate', y: 'hp', class: '', branch: '', rarity: '', operator: '',
  pins: '', onlyPinned: '', module: 'none', modules: '',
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

function PointDetail({ operator, point, build, x, y, pinned, pin, module, defaultModule, changeModule,
  editBuild, resetBuild, clear, hasEdits, imported, assumed }: {
  operator: TrendsOperator; point?: TrendPoint; build?: Build; x: Axis; y: Axis;
  pinned: boolean; pin: () => void;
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
        return <div key={key}><dt>{axisLabel(axis)}</dt><dd>
          {formatAxis(axis, measure.value)}
        </dd></div>;
      })}
    </dl> : <p className="hint">No value for these axes with this build.</p>}
    <div className={css.detailControls}>
      {!pinned && profile && <button type="button" className="ghost btn-sm" onClick={pin}>Pin operator</button>}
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
        </tr></thead>
        <tbody>{rows.map(point => <tr key={point.operator.name}>
          <th scope="row"><button data-trends-selection className={`ghost btn-sm ${css.tableOperator}`} type="button"
            aria-pressed={point.operator.name === selected} onClick={() => onSelect(point.operator.name)}>
            <ContentImg src={getOperatorIconPath(point.operator)} width={22} height={22} alt="" />{point.operator.name}
          </button></th>
          <td>{formatAxis(x, point.x.value)}</td><td>{formatAxis(y, point.y.value)}</td>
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
  const x = axes.find(option => option.value === query.x)?.value ?? 'releaseDate';
  const y = axes.find(option => option.value === query.y)?.value ?? 'hp';
  const [pinsOpen, setPinsOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [accountMode, setAccountMode] = useState(false);
  const [buildEdits, setBuildEdits] = useState<Record<string, ReadonlyMap<string, TrendBuildEdit>>>({});
  const [accountModules, setAccountModules] = useState<Record<string, ReadonlyMap<string, TrendModule>>>({});
  const detailRef = useRef<HTMLElement>(null);
  const chartFrame = useRef<HTMLDivElement>(null);
  const fullscreenButton = useRef<HTMLButtonElement>(null);
  const [fullscreen, setFullscreen] = useState<'native' | 'window' | null>(null);
  const [heldHeight, setHeldHeight] = useState<number>();
  const restoreFullscreenFocus = useRef(false);

  useEffect(() => {
    const sync = () => setFullscreen(mode => document.fullscreenElement === chartFrame.current
      ? 'native' : mode === 'native' ? null : mode);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  useEffect(() => {
    if (fullscreen !== 'window' || !chartFrame.current) return;
    const inertSiblings: HTMLElement[] = [];
    for (let element: HTMLElement | null = chartFrame.current; element?.parentElement && element !== document.body; element = element.parentElement) {
      for (const sibling of element.parentElement.children) {
        if (sibling instanceof HTMLElement && sibling !== element && !sibling.inert) {
          sibling.inert = true;
          inertSiblings.push(sibling);
        }
      }
    }
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = overflow;
      for (const sibling of inertSiblings) sibling.inert = false;
    };
  }, [fullscreen]);

  useEffect(() => {
    if (!fullscreen && !restoreFullscreenFocus.current) return;
    fullscreenButton.current?.focus({ preventScroll: true });
    restoreFullscreenFocus.current = !!fullscreen;
    if (!fullscreen) setHeldHeight(undefined);
  }, [fullscreen]);

  function toggleFullscreen() {
    if (fullscreen === 'native') {
      void document.exitFullscreen().catch(() => {});
      return;
    }
    if (fullscreen === 'window') {
      setFullscreen(null);
      return;
    }
    const frame = chartFrame.current;
    if (!frame) return;
    setHeldHeight(frame.offsetHeight);
    if (document.fullscreenEnabled && frame.requestFullscreen) {
      void frame.requestFullscreen().catch(() => { if (frame.isConnected) setFullscreen('window'); });
    } else setFullscreen('window');
  }

  const account = useAccount();
  const hasAccountBuilds = !!account?.operatorBuilds && Object.keys(account.operatorBuilds).length > 0;
  const accountBuilds = accountMode && hasAccountBuilds ? account?.operatorBuilds : undefined;
  const editScope = accountBuilds ? `${account?.server}:${account?.importedAt}` : 'max';
  const edits = buildEdits[editScope];
  const [ranking, setRanking] = useState<CommunityRosterRankings>();
  const [rankingError, setRankingError] = useState(false);
  const [rankingAttempt, setRankingAttempt] = useState(0);

  const hasModules = usesStats(x) || usesStats(y);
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
  const idToProfile = useMemo(() => new Map(profiles.map(profile => [profile.id, profile])), [profiles]);
  const pinnedNames = useMemo(() => new Set([...pins.keys()].flatMap(id => {
    const profile = idToProfile.get(id);
    return profile ? [profile.name] : [];
  })), [pins, idToProfile]);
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
    x, y, skill: 'best', pinnedSkills: pins, onlyPinned, module: defaultModule, modules: moduleOverrides,
    accountBuilds, edits, target: initialTarget, allies: 1, enemies: 1, today, rankings: ranking,
  }), [filtered, profiles, x, y, pins, onlyPinned, defaultModule, moduleOverrides, accountBuilds, edits, today, ranking]);
  const point = points.find(point => point.operator.name === query.operator);
  const selected = point?.operator ?? filtered.find(op => op.name === query.operator);
  const selectedProfile = selected ? nameToProfile.get(selected.name) : undefined;
  const selectedId = selectedProfile?.id;
  const selectedOwned = selected ? accountBuilds?.[selected.name] : undefined;
  const selectedEdit = selectedId ? edits?.get(selectedId) : undefined;
  const selectedModule = selectedId ? moduleOverrides?.get(selectedId) : undefined;
  const inheritedModule = selectedOwned && selectedProfile ? importedTrendModule(selectedProfile, selectedOwned) : defaultModule;
  const selectedPin = selectedId ? pins.get(selectedId) : undefined;
  const selectedBuild = selectedProfile && trendBuild(selectedProfile, selectedModule ?? inheritedModule, false, selectedOwned, selectedEdit);
  const selectOperator = (operator: string) => update({ operator });
  function focusChart() {
    const chart = chartFrame.current?.querySelector<HTMLElement>('[data-trends-chart]');
    (chart ?? chartFrame.current)?.focus({ preventScroll: true });
  }
  function selectFromList(operator: string) {
    selectOperator(operator);
    // Let the suggestion's touch activation finish before scrolling the chart under it.
    requestAnimationFrame(() => {
      if (document.activeElement instanceof HTMLInputElement && window.matchMedia('(pointer: coarse)').matches) {
        focusChart();
      }
      chartFrame.current?.scrollIntoView({ block: 'nearest' });
    });
  }
  function dismissDetail() {
    if (detailRef.current?.contains(document.activeElement)) focusChart();
    selectOperator('');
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
    if (!build) setModule(selectedId, '');
  }
  function pinOperator(id: string) {
    const profile = idToProfile.get(id);
    if (!profile) return;
    setPin(id, profile.name);
  }

  const fullscreenControl = <button ref={fullscreenButton} type="button" className="ghost btn-sm" onClick={toggleFullscreen}>
    {fullscreen ? 'Exit full screen' : 'Full screen'}
  </button>;

  return <main>
    <div className={css.controls} data-trends-selection>
      <Pick label="X axis" options={axes} value={x} change={x => update({ x })} />
      <Pick label="Y axis" options={axes} value={y} change={y => update({ y })} />
      <Pick label="Class" options={classes} value={className} change={value => update({ class: value, branch: '' })} />
      <Pick label="Branch" options={branches} value={branch} change={branch => update({ branch })} />
      <Pick label="Rarity" options={rarities} value={rarity} change={rarity => update({ rarity })} />
    </div>
    {hasModules && !accountBuilds && <div className={css.moduleDefaults} data-trends-selection>
      <Pick label="Default modules" options={modules} value={defaultModule} change={module => update({ module })} />
    </div>}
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
          {calculatorLoading && ' · Loading build profiles…'}
          {communityLoading && ' · Loading community stats…'}
          {community && ranking && !ranking.roster && ' · Waiting for enough community contributors'}
          {community && ranking?.roster && ` · ${ranking.contributors.toLocaleString('en-US')} opted-in accounts`}
        </p>
        <InfoPopover label="How Operator Trends works">
          <p>Portrait underlines and dots show rarity. Pinned operators keep a teal outline. Use the table or arrow keys to reach overlapping points. Release dates use the Global calendar. Stat axes include the build’s level, trust, potential and module.</p>
          <p>Max-level builds start at the highest promotion and level, full trust, potential 1 and no module. Imported builds use the saved account. Select an operator to edit its build.</p>
          <p>Community stats come from opted-in accounts. Use class, branch and rarity to compare similar operators.</p>
        </InfoPopover>
      </div>
      {(error && loadProfiles || rankingError && community) && <p className="hint" role="status">
        {error && loadProfiles && <>Only reviewed build profiles loaded. <button type="button" className="ghost btn-sm" onClick={retry}>Retry build profiles</button>{' '}</>}
        {rankingError && community && <>Community stats unavailable. <button type="button" className="ghost btn-sm" onClick={() => {
          setRankingError(false); setRankingAttempt(value => value + 1);
        }}>Retry community stats</button></>}
      </p>}
      <div style={{ minHeight: heldHeight }}>
        <div ref={chartFrame} className={css.comparison} data-fullscreen-mode={fullscreen ?? undefined} tabIndex={-1}
          role={fullscreen === 'window' ? 'dialog' : undefined} aria-modal={fullscreen === 'window' || undefined}
          aria-label={fullscreen === 'window' ? 'Operator trends full screen' : undefined}
          data-trends-selection={fullscreen ? '' : undefined}
          onKeyDown={event => {
            if (fullscreen && event.key === 'Escape' && !event.defaultPrevented &&
              !(event.target instanceof Element && event.target.closest('dialog[open]'))) {
              event.preventDefault();
              toggleFullscreen();
            }
          }}>
          {points.length ? <TrendChart key={[x, y, className, branch, rarity, accountMode, onlyPinned ? query.pins : ''].join(':')}
            points={points} x={x} y={y} pinnedNames={pinnedNames} selected={point?.operator.name}
            onSelect={selectOperator} onClear={() => selectOperator('')} fullscreen={!!fullscreen} fullscreenControl={fullscreenControl} />
            : <div>
              {fullscreen && fullscreenControl}
              <p className={css.empty}>{calculatorLoading || communityLoading ? 'Loading chart…' : 'No operators have values for both axes with these settings.'}</p>
            </div>}
          <span className="visually-hidden" role="status">{selected && `Selected operator: ${selected.name}`}</span>
          {selected && <aside ref={detailRef} data-trends-selection className={`panel ${css.detail}`} aria-label="Selected operator"
            onKeyDown={event => {
              if (event.key === 'Escape' && !event.defaultPrevented &&
                !(event.target instanceof Element && event.target.closest('dialog[open]'))) {
                event.preventDefault();
                dismissDetail();
              }
            }}>
            <PointDetail key={selected.name} operator={selected} point={point} build={selectedBuild} x={x} y={y}
              pinned={selectedPin !== undefined} pin={() => { if (selectedId) setPin(selectedId, selected.name); }}
              module={selectedModule} defaultModule={inheritedModule}
              changeModule={choice => { if (selectedId) setModule(selectedId, choice); }}
              imported={!!selectedOwned} assumed={selectedOwned ? [
                ...(selectedOwned.trust === undefined ? ['100% trust'] : []),
                ...(selectedOwned.potential === undefined ? ['P1'] : []),
                ...(selectedOwned.equippedModule === undefined ? ['no module'] : []),
                ...(selectedOwned.equippedModule != null && inheritedModule === 'none' ? ['no module (equipped module unavailable)'] : []),
              ] : []}
              hasEdits={!!selectedEdit || !!selectedModule}
              editBuild={editSelected} resetBuild={() => editSelected()} clear={dismissDetail} />
          </aside>}
        </div>
      </div>
      <details className={css.tableDisclosure} onToggle={event => setTableOpen(event.currentTarget.open)}>
        <summary>Plotted operators</summary>
        {tableOpen && <PointsTable points={points} x={x} y={y} selected={point?.operator.name} onSelect={selectFromList} />}
      </details>
    </section>
  </main>;
}
