import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import BuildSearch from '@/components/dps/BuildSearch';
import InfoPopover from '@/components/ui/InfoPopover';
import SegmentedControl from '@/components/ui/SegmentedControl';
import XButton from '@/components/ui/XButton';
import { fetchAsset } from '@/lib/assets/assetRetry';
import { useContentUrl } from '@/lib/content/context';
import { listedEnemies } from '@/lib/enemies/enemyListing';
import type { EnemyContent, EnemySummary } from '@/lib/enemies/enemyTypes';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { useSiteLocale, useSiteText, type SiteText } from '@/lib/i18n/useSiteText';
import {
  ENEMY_AXES, ENEMY_MOVEMENTS, ENEMY_POSITIONS, ENEMY_RANKS, NO_TYPE, availableEnemyAxes, enemyAxisInSeconds, enemyPoints, enemyRank,
  filterEnemies, formatEnemyNumber, type EnemyAxis, type EnemyIntroductions,
} from '@/lib/trends/enemies';
import type { PlotAxis, PlotPoint } from '@/lib/trends/plot';
import TrendChart from './TrendChart';
import {
  ChartFrame, ControlGroup, ExcludedList, focusChart, options, Pick, PlotHighlights, PointsTable, readExcluded, useChartFullscreen, useDismissSelection,
  useLingering, writeExcluded,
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
  enemy: '', epins: '', eonly: '', escale: 'log', ehide: '',
};
const scales = ['log', 'linear'] as const;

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
  const log = query.escale !== 'linear';
  const types = useMemo(() => options(enemies.map(enemy => enemy.race ?? NO_TYPE), t('enemies.allTypes')), [enemies, t]);
  const attacks = useMemo(() => options(enemies.flatMap(enemy => enemy.damage_type), t('enemies.allAttacks')), [enemies, t]);
  const valid = (list: readonly { value: string }[], value: string) => list.some(option => option.value === value) ? value : '';
  const rank = valid(ranks, query.rank);
  const movement = valid(movements, query.movement);
  const position = valid(positions, query.position);
  // Until the index arrives its types are unknown, so a shared link keeps its choice.
  const type = all ? valid(types, query.type) : query.type;
  const attack = all ? valid(attacks, query.attack) : query.attack;
  const filtered = useMemo(() => filterEnemies(enemies, { rank, type, movement, position, damage: attack }),
    [enemies, rank, type, movement, position, attack]);
  const pins = useMemo(() => new Set(query.epins.split(',').filter(Boolean)), [query.epins]);
  const onlyPinned = pins.size > 0 && query.eonly === '1';
  const hidden = useMemo(() => readExcluded(query.ehide), [query.ehide]);
  const shown = useMemo(() => (onlyPinned ? filtered.filter(enemy => pins.has(enemy.slug)) : filtered)
    .filter(enemy => !hidden.has(enemy.slug)), [filtered, onlyPinned, pins, hidden]);
  const points = useMemo(() => enemyPoints(shown, introductions, x, y), [shown, introductions, x, y]);
  const locale = useSiteLocale();
  const xAxis = useMemo(() => plotAxis(t, locale, x, log), [t, locale, x, log]);
  const yAxis = useMemo(() => plotAxis(t, locale, y, log), [t, locale, y, log]);
  const plotted = useMemo(() => points.map(({ enemy, x, y }): PlotPoint => ({
    id: enemy.slug, name: enemy.name, icon: enemy.icon, color: rankColor[enemy.rank], x, y,
  })), [points]);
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
      chartFrame.current?.scrollIntoView({ block: 'nearest' });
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

  return <>
    <div className={css.groups} data-view="enemies" data-trends-selection>
      <ControlGroup label={t('group.axes')}>
        <Pick label={t('pick.x')} options={axes} value={x} change={ex => update({ ex })} />
        <Pick label={t('pick.y')} options={axes} value={y} change={ey => update({ ey })} />
      </ControlGroup>
      <div className={css.pinSearch}>
        <BuildSearch label={t('enemies.find')} placeholder={t('enemies.findPlaceholder')} choices={searchChoices} pick={selectFromList} />
      </div>
      <details className={css.filters}>
        <summary>
          {t('group.filters')}
          <span>{[rank, type, movement, position, attack].filter(Boolean).join(' · ')}</span>
        </summary>
        <div className={css.settings}>
          <ControlGroup label={t('group.filters')}>
          <Pick label={t('enemies.rank')} options={ranks} value={rank} change={rank => update({ rank })} />
          <Pick label={t('enemies.type')} options={types} value={valid(types, type)} change={type => update({ type })} />
          <Pick label={t('enemies.movement')} options={movements} value={movement} change={movement => update({ movement })} />
          <Pick label={t('enemies.range')} options={positions} value={position} change={position => update({ position })} />
          <Pick label={t('enemies.attack')} options={attacks} value={valid(attacks, attack)} change={attack => update({ attack })} />
          </ControlGroup>
        </div>
      </details>
    </div>
    <section className={css.pinSection} aria-label={t(`pins.section.${noun}`)} data-trends-selection>
      <div className={css.pinToolbar}>
        <SegmentedControl label={t('enemies.scale')} options={scales.map(value => ({ value, label: t(`enemies.scale.${value}`) }))}
          value={log ? 'log' : 'linear'} onChange={escale => update({ escale })} />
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
          {(['1', '2', '3', '4', '5'] as const).map(part => <p key={part}>{t(`enemies.help.${part}`)}</p>)}
        </InfoPopover>
      </div>
      {failed && <p className="hint" role="status">{t('enemies.failed')} <button type="button" className="ghost btn-sm" onClick={() => {
        setFailed(false); setAttempt(value => value + 1);
      }}>{t('enemies.retry')}</button></p>}
      <ChartFrame state={screen} selected={selected?.slug} label={t('enemies.fullscreen')}>
        {points.length ? <TrendChart resetKey={[x, y, log, rank, type, movement, position, attack, onlyPinned ? query.epins : '', query.ehide].join(':')}
          points={plotted} x={xAxis} y={yAxis} noun={noun} pinned={pins} selected={plottedSelection}
          onSelect={selectEnemy} onClear={clearEnemy} fullscreen={!!fullscreen} fullscreenControl={fullscreenControl} />
          : <div>
            {fullscreen && fullscreenControl}
            <p className={css.empty}>{t(!all && !failed ? 'chart.loading' : 'enemies.empty')}</p>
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
            <div><dt>{xAxis.label}</dt><dd>{xAxis.format(point.x)}</dd></div>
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
