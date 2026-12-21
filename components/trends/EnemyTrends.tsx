import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import BuildSearch from '@/components/dps/BuildSearch';
import InfoPopover from '@/components/ui/InfoPopover';
import XButton from '@/components/ui/XButton';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { useContentUrl } from '@/lib/content/context';
import { listedEnemies } from '@/lib/enemies/enemyListing';
import type { EnemyContent, EnemySummary } from '@/lib/enemies/enemyTypes';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { useSiteLocale, useSiteText, type SiteText } from '@/lib/i18n/useSiteText';
import {
  ENEMY_AXES, ENEMY_MOVEMENTS, ENEMY_POSITIONS, ENEMY_RANKS, NO_TYPE, availableEnemyAxes, enemyAxisInSeconds, enemyPoints, enemyRank,
  filterEnemies, formatEnemyNumber, introductionDay, type EnemyAxis, type EnemyIntroductions,
} from '@/lib/trends/enemies';
import type { PlotAxis, PlotPoint } from '@/lib/trends/plot';
import {
  canLog, colorGroups, countBy, inRange, inYears, readKeys, readNumber, readYear, usesLog, writeKeys, yearOf, type ColorGroup,
} from '@/lib/trends/display';
import { ENEMY_COLORS, ENEMY_GROUPS, enemyKey, keyOrder, type EnemyColor, type EnemyGroup } from '@/lib/trends/groups';
import TrendChart, { type TrendLine } from './TrendChart';
import {
  ActiveFilters, ChartFrame, ControlGroup, DisplayControls, ExcludedList, focusChart, Legend, options, Pick, PlotHighlights, PointsTable,
  RangeFields, readExcluded, revealChart, useChartFullscreen, useDismissSelection, useLingering, writeExcluded,
  type ActiveFilter, type PlotKind,
} from './TrendParts';
import { TRENDS_TEXT } from './strings';
import { useOfficialEnemyStageNames } from '@/lib/i18n/useOfficialRecordNames';
import css from './Trends.module.css';

/* The handbook's own record, loaded the first time a reader opens one from the card. */
const EnemyRecord = dynamic(() => import('@/components/enemies/EnemyRecord'), { ssr: false });

const noun = 'enemy';
// Ranks, movements and attack ranges are the handbook's own values, shown as the handbook shows them.
const pick = (values: readonly string[], any: string) => [{ value: '', label: any }, ...values.map(value => ({ value, label: value }))];
const rankColor: Record<EnemySummary['rank'], string> = { Normal: 'var(--text-dim)', Elite: 'var(--amber)', Boss: 'var(--danger)' };
// Prefixed keys leave the Operators view's settings untouched in a shared address.
const defaultQuery = {
  ex: 'introduced', ey: 'hp', rank: '', type: '', movement: '', position: '', attack: '',
  // `escale=linear` is the single Stat scale of earlier links: both axes, unless one names its own.
  enemy: '', epins: '', eonly: '', escale: 'log', ehide: '', exs: '', eys: '',
  efrom: '', eto: '', exmin: '', exmax: '', eymin: '', eymax: '',
  eplot: '', egroup: '', ecolor: '', eoff: '', etrend: '', edots: '',
};
/** The filter keys Clear all empties. */
const filterKeys = ['rank', 'type', 'movement', 'position', 'attack', 'efrom', 'eto', 'exmin', 'exmax', 'eymin', 'eymax'] as const;

function plotAxis(t: SiteText<typeof TRENDS_TEXT.messages>, locale: string, axis: EnemyAxis, log: boolean): PlotAxis {
  // Dates stay on a timeline. Stats span from 0 to 100 million HP, so they default to a log scale.
  return { label: t(`enemies.axis.${axis}`), kind: axis === 'introduced' ? 'date' : undefined,
    scale: log && axis !== 'introduced' ? 'log' : undefined,
    format: (value, tick) => {
      const number = formatEnemyNumber(axis, value, locale, tick);
      return enemyAxisInSeconds(axis) ? t('unit.seconds', { value: number }) : number;
    } };
}

export default function EnemyTrends({ contents }: { contents: EnemyContent[] }) {
  const t = useSiteText(TRENDS_TEXT);
  /* The game's own names in the reader's language on the chosen enemy's card and the pins. The
     chart, the table and the search keep the English names they order and match by. */
  const enemyNames = useOfficialEnemyStageNames(true);
  const ranks = useMemo(() => pick(ENEMY_RANKS, t('enemies.allRanks')), [t]);
  const movements = useMemo(() => pick(ENEMY_MOVEMENTS, t('enemies.anyMovement')), [t]);
  const positions = useMemo(() => pick(ENEMY_POSITIONS, t('enemies.anyRange')), [t]);
  const contentUrl = useContentUrl();
  const [query, update] = useQueryRecord(defaultQuery);
  const [all, setAll] = useState<EnemySummary[]>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pinsOpen, setPinsOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [tableQuery, setTableQuery] = useState('');
  const [recordOpen, setRecordOpen] = useState(false);
  const detailRef = useRef<HTMLElement>(null);
  const screen = useChartFullscreen();
  const { frame: chartFrame, fullscreen, control: fullscreenControl } = screen;

  // The same index the Enemy handbook lists, so both pages agree on every stat.
  useEffect(() => {
    let live = true;
    fetchAsset(contentUrl('/enemies-index.json'))
      .then(response => response.ok ? response.json() as Promise<EnemySummary[]> : Promise.reject(new Error(String(response.status))))
      .then(rows => { if (live) { setAll(listedEnemies(rows)); setFailed(false); } })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [contentUrl, attempt]);

  const introductions: EnemyIntroductions = useMemo(() => new Map(contents.map(content => [content.id, content])), [contents]);
  const enemies = useMemo(() => all ?? [], [all]);
  // Until the index arrives every axis is possible, so a shared link keeps its choice.
  const axes = useMemo(() => (all ? availableEnemyAxes(all) : ENEMY_AXES).map(axis => ({
    value: axis.value, label: t(`enemies.axis.${axis.value}`), group: t(`enemies.axisGroup.${axis.group}`),
  })), [all, t]);
  const x = axes.find(option => option.value === query.ex)?.value ?? 'introduced';
  const y = axes.find(option => option.value === query.ey)?.value ?? 'hp';
  const legacyScale = query.escale === 'linear' ? 'linear' : '';
  const types = useMemo(() => options(enemies.map(enemy => enemy.race ?? NO_TYPE), t('enemies.allTypes')), [enemies, t]);
  const attacks = useMemo(() => options(enemies.flatMap(enemy => enemy.damage_type), t('enemies.allAttacks')), [enemies, t]);
  const valid = (list: readonly { value: string }[], value: string) => list.some(option => option.value === value) ? value : '';
  const rank = valid(ranks, query.rank);
  const movement = valid(movements, query.movement);
  const position = valid(positions, query.position);
  // Until the index arrives its types are unknown, so a shared link keeps its choice.
  const type = all ? valid(types, query.type) : query.type;
  const attack = all ? valid(attacks, query.attack) : query.attack;
  const years = useMemo(() => [...new Set(enemies.flatMap(enemy => {
    const day = introductionDay(enemy, introductions);
    return day === undefined ? [] : [yearOf(day)];
  }))].sort((a, b) => a - b), [enemies, introductions]);
  const yearOptions = useMemo(() => [{ value: '', label: t('years.any') }, ...years.map(year => ({ value: String(year), label: String(year) }))], [years, t]);
  const from = readYear(query.efrom), to = readYear(query.eto);
  const filtered = useMemo(() => filterEnemies(enemies, { rank, type, movement, position, damage: attack })
    .filter(enemy => inYears(introductionDay(enemy, introductions), from, to)),
  [enemies, rank, type, movement, position, attack, introductions, from, to]);

  // How the chart draws: scatter or groups, what colour shows, a trend line, dots only.
  const plot: PlotKind = query.eplot === 'groups' ? 'groups' : 'scatter';
  const groupBy: EnemyGroup = ENEMY_GROUPS.find(value => value === query.egroup) ?? 'rank';
  const colorBy: EnemyColor = ENEMY_COLORS.find(value => value === query.ecolor) ?? 'rank';
  const trend: TrendLine = query.etrend === 'all' || query.etrend === 'group' ? query.etrend : 'off';
  const dotsOnly = query.edots === '1';
  const keyOf = useCallback((by: EnemyGroup, enemy: EnemySummary) => enemyKey(by, enemy, introductions), [introductions]);
  // Colours follow the whole handbook, so a filter never repaints the enemies it leaves. Types
  // are many: the largest take the colours and the rest share Other.
  const palette = useMemo((): ColorGroup[] => {
    const counts = countBy(filtered, enemy => keyOf(colorBy, enemy));
    if (colorBy === 'rank') return keyOrder('rank', enemies.map(enemy => enemy.rank))
      .map(key => ({ key, label: key, color: rankColor[key as EnemySummary['rank']], count: counts.get(key) ?? 0 }));
    const all = countBy(enemies, enemy => keyOf(colorBy, enemy));
    const order = colorBy === 'type' ? [...all.keys()].filter(Boolean).sort((a, b) => (all.get(b) ?? 0) - (all.get(a) ?? 0) || a.localeCompare(b))
      : keyOrder(colorBy, all.keys());
    return colorGroups(order, counts);
  }, [enemies, filtered, colorBy, keyOf]);
  const colorOf = useMemo(() => new Map(palette.map(group => [group.key, group.color])), [palette]);
  const offGroups = useMemo(() => readKeys(query.eoff), [query.eoff]);
  const colorOptions = useMemo(() => ENEMY_COLORS.map(value => ({ value, label: t(`enemies.by.${value}`) })), [t]);
  const groupOptions = useMemo(() => ENEMY_GROUPS.map(value => ({ value, label: t(`enemies.by.${value}`) })), [t]);
  const pins = useMemo(() => new Set(query.epins.split(',').filter(Boolean)), [query.epins]);
  const onlyPinned = pins.size > 0 && query.eonly === '1';
  const hidden = useMemo(() => readExcluded(query.ehide), [query.ehide]);
  const shown = useMemo(() => (onlyPinned ? filtered.filter(enemy => pins.has(enemy.slug)) : filtered)
    .filter(enemy => !hidden.has(enemy.slug) && !offGroups.has(keyOf(colorBy, enemy))), [filtered, onlyPinned, pins, hidden, offGroups, colorBy, keyOf]);
  // In groups the X axis is the group, so both values come from the Y axis.
  const valueX = plot === 'groups' ? y : x;
  const xRanged = plot === 'scatter' && x !== 'introduced', yRanged = y !== 'introduced';
  const xRange = useMemo(() => ({ min: readNumber(query.exmin), max: readNumber(query.exmax) }), [query.exmin, query.exmax]);
  const yRange = useMemo(() => ({ min: readNumber(query.eymin), max: readNumber(query.eymax) }), [query.eymin, query.eymax]);
  const points = useMemo(() => enemyPoints(shown, introductions, valueX, y)
    .filter(point => (!xRanged || inRange(point.x, xRange)) && (!yRanged || inRange(point.y, yRange))
      && (plot !== 'groups' || keyOf(groupBy, point.enemy) !== '')),
  [shown, introductions, valueX, y, xRanged, yRanged, xRange, yRange, plot, groupBy, keyOf]);
  const categories = useMemo(() => plot === 'groups' ? keyOrder(groupBy, points.map(point => keyOf(groupBy, point.enemy))) : [],
    [plot, groupBy, points, keyOf]);
  const locale = useSiteLocale();
  const xLoggable = plot === 'scatter' && canLog(x === 'introduced' ? 'date' : undefined, points.map(point => point.x));
  const yLoggable = canLog(y === 'introduced' ? 'date' : undefined, points.map(point => point.y));
  // Every enemy stat starts on log: they run from 0 to 100 million.
  const xLog = usesLog(query.exs || legacyScale, xLoggable, true), yLog = usesLog(query.eys || legacyScale, yLoggable, true);
  const xAxis = useMemo((): PlotAxis => plot === 'groups' ? {
    label: t(`enemies.by.${groupBy}`), kind: 'category', categories, format: value => categories[Math.round(value)] ?? '',
  } : plotAxis(t, locale, x, xLog), [plot, groupBy, categories, t, locale, x, xLog]);
  const yAxis = useMemo(() => plotAxis(t, locale, y, yLog), [t, locale, y, yLog]);
  const plotted = useMemo(() => points.map(({ enemy, x, y }): PlotPoint => {
    const group = keyOf(colorBy, enemy);
    return {
      id: enemy.slug, name: enemy.name, icon: enemy.icon, color: colorOf.get(group) ?? 'var(--series-other)', group,
      x: plot === 'groups' ? categories.indexOf(keyOf(groupBy, enemy)) : x, y,
    };
  }), [points, colorBy, colorOf, keyOf, plot, categories, groupBy]);
  const bySlug = useMemo(() => new Map(enemies.map(enemy => [enemy.slug, enemy])), [enemies]);
  // The chart follows the address at once. The card lingers a moment so it can fade out.
  const plottedSelection = query.enemy ? points.find(point => point.enemy.slug === query.enemy)?.enemy.slug : undefined;
  const card = useLingering(query.enemy || undefined);
  const point = points.find(point => point.enemy.slug === card.value);
  const selected = point?.enemy ?? filtered.find(enemy => enemy.slug === card.value);
  const searchChoices = useMemo(() => filtered.map(enemy => ({
    id: enemy.slug, name: enemy.name, code: enemy.index, detail: enemy.rank, icon: enemy.icon,
  })).sort((a, b) => a.name.localeCompare(b.name)), [filtered]);
  const tableRank = useMemo(() => {
    const order = enemyRank(tableQuery);
    return (row: PlotPoint) => { const enemy = bySlug.get(row.id); return enemy ? order(enemy) : Infinity; };
  }, [tableQuery, bySlug]);

  const selectEnemy = useCallback((enemy: string) => update({ enemy }), [update]);
  const clearEnemy = useCallback(() => update({ enemy: '' }), [update]);
  useDismissSelection(!!query.enemy, clearEnemy);
  function selectFromList(enemy: string) {
    selectEnemy(enemy);
    requestAnimationFrame(() => {
      if (document.activeElement instanceof HTMLInputElement && window.matchMedia('(pointer: coarse)').matches) focusChart(chartFrame);
      revealChart(chartFrame.current);
    });
  }
  function dismissDetail() {
    if (detailRef.current?.contains(document.activeElement)) focusChart(chartFrame);
    clearEnemy();
  }
  function setPin(slug: string, pinned: boolean) {
    const next = new Set(pins);
    if (pinned) next.add(slug);
    else next.delete(slug);
    update({ epins: [...next].join(','), ...(next.size === 0 && { eonly: '' }) });
  }
  function setHidden(slugs: Iterable<string>, extra?: Record<string, string>) {
    update({ ehide: writeExcluded(slugs), ...extra });
  }
  /** Takes an enemy off the plot, such as a 100M HP outlier, and closes its card. */
  function exclude(slug: string) {
    setHidden([...hidden, slug], { enemy: '' });
    focusChart(chartFrame);
  }
  const excludedItems = useMemo(() => [...hidden].map(slug => ({ id: slug, name: bySlug.get(slug)?.name ?? slug })), [hidden, bySlug]);
  const introduction = selected ? introductions.get(selected.introduced_by) : undefined;

  const rangeChip = (axis: PlotAxis, min: string, max: string) => {
    const low = readNumber(min), high = readNumber(max);
    if (low === undefined && high === undefined) return undefined;
    return low !== undefined && high !== undefined ? t('range.chip.between', { axis: axis.label, min: axis.format(low), max: axis.format(high) })
      : low !== undefined ? t('range.chip.min', { axis: axis.label, min: axis.format(low) }) : t('range.chip.max', { axis: axis.label, max: axis.format(high!) });
  };
  const activeFilters: ActiveFilter[] = [
    rank && { key: 'rank', label: rank, clear: () => update({ rank: '' }) },
    type && { key: 'type', label: type, clear: () => update({ type: '' }) },
    movement && { key: 'movement', label: movement, clear: () => update({ movement: '' }) },
    position && { key: 'position', label: position, clear: () => update({ position: '' }) },
    attack && { key: 'attack', label: attack, clear: () => update({ attack: '' }) },
    (from || to) && { key: 'years', clear: () => update({ efrom: '', eto: '' }),
      label: from && to ? t('years.chip.between', { from, to }) : from ? t('years.chip.from', { from }) : t('years.chip.to', { to: to! }) },
    xRanged && rangeChip(xAxis, query.exmin, query.exmax) && { key: 'x', label: rangeChip(xAxis, query.exmin, query.exmax)!, clear: () => update({ exmin: '', exmax: '' }) },
    yRanged && rangeChip(yAxis, query.eymin, query.eymax) && { key: 'y', label: rangeChip(yAxis, query.eymin, query.eymax)!, clear: () => update({ eymin: '', eymax: '' }) },
  ].filter((item): item is ActiveFilter => !!item);

  const display = <DisplayControls plot={plot} setPlot={plot => update({ eplot: plot === 'groups' ? 'groups' : '' })}
    colors={colorOptions} color={colorBy} setColor={color => update({ ecolor: color === 'rank' ? '' : color, eoff: '' })}
    trend={trend} setTrend={trend => update({ etrend: trend === 'off' ? '' : trend })}
    dots={dotsOnly} setDots={dots => update({ edots: dots ? '1' : '' })} />;
  const legend = <Legend groups={palette} hidden={offGroups} label={t(`enemies.by.${colorBy}`)} setHidden={keys => update({ eoff: writeKeys(keys) })} />;

  return <>
    <div className={css.groups} data-view="enemies" data-trends-selection>
      <ControlGroup label={t('group.axes')}>
        {plot === 'groups'
          ? <Pick label={t('pick.group')} options={groupOptions} value={groupBy} change={egroup => update({ egroup })} />
          : <Pick label={t('pick.x')} options={axes} value={x} change={ex => update({ ex, exmin: '', exmax: '' })} />}
        <Pick label={t('pick.y')} options={axes} value={y} change={ey => update({ ey, eymin: '', eymax: '' })} />
      </ControlGroup>
      <div className={css.pinSearch}>
        <BuildSearch label={t('enemies.find')} placeholder={t('enemies.findPlaceholder')} choices={searchChoices} pick={selectFromList} />
      </div>
      <details className={css.filters}>
        <summary>
          {t('group.filters')}
          <span />
        </summary>
        <div className={css.settings}>
          <ControlGroup label={t('group.filters')}>
          <Pick label={t('enemies.rank')} options={ranks} value={rank} change={rank => update({ rank })} />
          <Pick label={t('enemies.type')} options={types} value={valid(types, type)} change={type => update({ type })} />
          <Pick label={t('enemies.movement')} options={movements} value={movement} change={movement => update({ movement })} />
          <Pick label={t('enemies.range')} options={positions} value={position} change={position => update({ position })} />
          <Pick label={t('enemies.attack')} options={attacks} value={valid(attacks, attack)} change={attack => update({ attack })} />
          <Pick label={t('years.fromIntroduced')} options={yearOptions} value={from ? String(from) : ''} change={efrom => update({ efrom })} />
          <Pick label={t('years.toIntroduced')} options={yearOptions} value={to ? String(to) : ''} change={eto => update({ eto })} />
          </ControlGroup>
          {(xRanged || yRanged) && <ControlGroup label={t('group.ranges')}>
            {xRanged && <RangeFields label={xAxis.label} min={query.exmin} max={query.exmax} change={(bound, value) => update({ [`ex${bound}`]: value })} />}
            {yRanged && <RangeFields label={yAxis.label} min={query.eymin} max={query.eymax} change={(bound, value) => update({ [`ey${bound}`]: value })} />}
          </ControlGroup>}
        </div>
      </details>
    </div>
    <section className={css.pinSection} aria-label={t(`pins.section.${noun}`)} data-trends-selection>
      <div className={css.pinToolbar}>
        <ActiveFilters items={activeFilters} clearAll={() => update(Object.fromEntries(filterKeys.map(key => [key, ''])))} />
        {pins.size > 0 && <button type="button" className="ghost btn-sm" aria-expanded={pinsOpen} aria-controls="trends-enemy-pins"
          onClick={() => setPinsOpen(open => !open)}>{t('enemies.pinned', { count: pins.size })}</button>}
        {pins.size > 0 && <label className="check">
          <input type="checkbox" checked={onlyPinned} onChange={event => update({ eonly: event.target.checked ? '1' : '' })} />
          {t(`pins.only.${noun}`)}
        </label>}
      </div>
      <div id="trends-enemy-pins" hidden={!pinsOpen || !pins.size} className={css.pinEditor}>
        {pinsOpen && <ul className={css.pins}>
          {[...pins].map(slug => {
            const enemy = bySlug.get(slug);
            const name = enemyNames.enemy(slug) ?? enemy?.name ?? slug;
            const plottedPin = points.some(point => point.enemy.slug === slug);
            return <li key={slug} className={css.pin}>
              <div className={css.pinFields}>
                {enemy ? <button type="button" className="btn-bare" onClick={() => selectFromList(slug)}>{name}</button> : <span>{name}</span>}
                <XButton label={t('pins.unpin', { name })} onClick={() => setPin(slug, false)} />
              </div>
              {all && !plottedPin && <small className="hint">{t(filtered.some(row => row.slug === slug) ? 'pins.noValue' : `pins.outside.${noun}`)}</small>}
            </li>;
          })}
        </ul>}
      </div>
    </section>
    <section className={`panel ${css.panel}`} aria-label={t('enemies.panel')}>
      <div className={css.panelTop}>
        <p role="status" className="hint">{[
          t(onlyPinned ? 'status.plottedPinned.enemy' : 'status.plotted.enemy', { count: points.length, total: onlyPinned ? pins.size : filtered.length }),
          hidden.size > 0 && t('status.excluded', { count: hidden.size }),
          !all && !failed && t('enemies.loading'),
        ].filter(Boolean).join(' · ')}
        </p>
        <InfoPopover label={t('enemies.help')}>
          <p>{t('chart.howTo')}</p>
          {(['1', '2', '3', '4', '5'] as const).map(part => <p key={part}>{t(`enemies.help.${part}`)}</p>)}
        </InfoPopover>
      </div>
      {failed && <p className="hint" role="status">{t('enemies.failed')} <button type="button" className="ghost btn-sm" onClick={() => {
        setFailed(false); setAttempt(value => value + 1);
      }}>{t('enemies.retry')}</button></p>}
      <ChartFrame state={screen} selected={selected?.slug} label={t('enemies.fullscreen')}>
        {points.length ? <TrendChart resetKey={[x, y, xLog, yLog, rank, type, movement, position, attack, from, to, onlyPinned ? query.epins : '',
          query.ehide, plot, groupBy, query.exmin, query.exmax, query.eymin, query.eymax, colorBy, query.eoff].join(':')}
          points={plotted} x={xAxis} y={yAxis} noun={noun} pinned={pins} selected={plottedSelection} dotsOnly={dotsOnly} trend={trend}
          display={display} legend={legend}
          logToggles={{ x: xLoggable ? { on: xLog, set: on => update({ exs: on ? 'log' : 'linear' }) } : undefined,
            y: yLoggable ? { on: yLog, set: on => update({ eys: on ? 'log' : 'linear' }) } : undefined }}
          onSelect={selectEnemy} onClear={clearEnemy} fullscreen={!!fullscreen} fullscreenControl={fullscreenControl} />
          : <div>
            {/* The chart's own controls stay, so a reader who hid every colour can show them again. */}
            <div className={css.chartToolbar}><div className={css.chartDisplay}>{display}</div>{fullscreen && fullscreenControl}</div>
            <p className={css.empty}>{t(!all && !failed ? 'chart.loading' : 'enemies.empty')}</p>
            {fullscreen && legend}
          </div>}
        <span className="visually-hidden" role="status">{selected && !card.leaving && t('card.selected.enemy', { name: enemyNames.enemy(selected.slug) ?? selected.name })}</span>
        {!fullscreen && !selected && plotted.length > 0 && <PlotHighlights points={plotted} pins={pins} x={xAxis} y={yAxis}
            noun={noun} select={selectFromList} />}
        {selected && <aside ref={detailRef} data-trends-selection data-trends-card data-leaving={card.leaving || undefined} className={`panel ${css.detail}`} aria-label={t('card.label.enemy')}
          onKeyDown={event => {
            if (event.key === 'Escape' && !event.defaultPrevented &&
              !(event.target instanceof Element && event.target.closest('dialog[open], .record-dialog'))) {
              event.preventDefault();
              dismissDetail();
            }
          }}>
          <div className={css.detailHeader}>
            <div className={css.operator}>
              {selected.icon && <ContentImg src={selected.icon} width={46} height={46} alt="" />}
              <div className="hint">
                <button type="button" className={`btn-bare ${css.previewTrigger}`} aria-haspopup="dialog"
                  onClick={event => {
                    event.currentTarget.focus({ preventScroll: true });
                    setRecordOpen(true);
                  }} lang={enemyNames.enemy(selected.slug) ? enemyNames.lang : undefined}>{enemyNames.enemy(selected.slug) ?? selected.name}</button>
                <span>{[selected.index, selected.rank, selected.race].filter(Boolean).join(' · ')}</span>
              </div>
            </div>
            <XButton label={t('card.deselect.enemy')} onClick={dismissDetail} />
          </div>
          {introduction && <p className={css.skillNote}>{t('enemies.introduced', { content: introduction.label ? `${introduction.label} · ${introduction.name}` : introduction.name })}</p>}
          {point ? <dl className={css.values}>
            {plot === 'scatter' && <div><dt>{xAxis.label}</dt><dd>{xAxis.format(point.x)}</dd></div>}
            <div><dt>{yAxis.label}</dt><dd>{yAxis.format(point.y)}</dd></div>
          </dl> : <p className="hint">{t(hidden.has(selected.slug) ? 'card.excluded' : 'enemies.noValue')}</p>}
          <div className={css.detailLinks}>
            {!pins.has(selected.slug) && <button type="button" className="ghost btn-sm" onClick={() => setPin(selected.slug, true)}>{t('enemies.pin')}</button>}
            {hidden.has(selected.slug)
              ? <button type="button" className="ghost btn-sm" onClick={() => setHidden([...hidden].filter(id => id !== selected.slug))}>{t('card.showAgain')}</button>
              : <button type="button" className="ghost btn-sm" onClick={() => exclude(selected.slug)}>{t('card.exclude')}</button>}
            <Link className="ghost btn-sm" href={`/enemies?e=${encodeURIComponent(selected.slug)}`} prefetch={false}>{t('enemies.open')}</Link>
          </div>
          {recordOpen && <EnemyRecord slug={selected.slug} name={selected.name} onClose={() => setRecordOpen(false)} />}
        </aside>}
      </ChartFrame>
      {!fullscreen && legend}
      <ExcludedList items={excludedItems} noun={noun} restoreAll={() => setHidden([])}
        restore={slug => setHidden([...hidden].filter(id => id !== slug))} />
      <details className={css.tableDisclosure} onToggle={event => setTableOpen(event.currentTarget.open)}>
        <summary>{t(`table.summary.${noun}`)}</summary>
        {tableOpen && <PointsTable points={plotted} x={xAxis} y={yAxis} noun={noun} selected={plottedSelection} onSelect={selectFromList}
          query={tableQuery} setQuery={setTableQuery} rank={tableRank} />}
      </details>
    </section>
  </>;
}
