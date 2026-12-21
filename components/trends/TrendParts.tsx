import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject, type SyntheticEvent } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import SearchInput from '@/components/ui/SearchInput';
import XButton from '@/components/ui/XButton';
import StyledSelect, { type SelectOption } from '@/components/ui/StyledSelect';
import SegmentedControl from '@/components/ui/SegmentedControl';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { legendGroups, type ColorGroup } from '@/lib/trends/display';
import type { PlotAxis, PlotNoun, PlotPoint } from '@/lib/trends/plot';
import type { TrendLine } from './TrendChart';
import { TRENDS_TEXT } from './strings';
import css from './Trends.module.css';

export function Pick({ label, options, value, change }: { label: string; options: readonly SelectOption[]; value: string; change: (value: string) => void }) {
  return <div className={css.field}><span>{label}</span>
    <StyledSelect label={label} options={options} value={value} onChange={change} />
  </div>;
}

/** An axis picker with its own Log scale checkbox, which a date, step or group axis does not have. */
export function AxisPick({ label, options, value, change, log, setLog, loggable }: {
  label: string; options: readonly SelectOption[]; value: string; change: (value: string) => void;
  log: boolean; setLog: (log: boolean) => void; loggable: boolean;
}) {
  const t = useSiteText(TRENDS_TEXT);
  return <div className={css.field}>
    <div className={css.axisHeader}>
      <span>{label}</span>
      {/* Kept in place when the axis cannot use it, so changing the axis never moves the controls. */}
      <label className={`check ${css.logCheck}`} data-unavailable={!loggable || undefined}>
        <input type="checkbox" checked={log} disabled={!loggable} aria-label={t('scale.logFor', { axis: label })}
          onChange={event => setLog(event.target.checked)} />
        {t('scale.log')}
      </label>
    </div>
    <StyledSelect label={label} options={options} value={value} onChange={change} />
  </div>;
}

/** Minimum and maximum for one axis, kept in the address as typed. An empty field has no bound. */
export function RangeFields({ label, min, max, change }: {
  label: string; min: string; max: string; change: (bound: 'min' | 'max', value: string) => void;
}) {
  const t = useSiteText(TRENDS_TEXT);
  return <div className={css.field} role="group" aria-label={t('range.group', { axis: label })}>
    <span>{label}</span>
    <div className={css.rangeInputs}>
      {(['min', 'max'] as const).map(bound => <input key={bound} className="number-input" type="number" inputMode="decimal"
        aria-label={t(`range.${bound}`, { axis: label })} placeholder={t(`range.${bound}Placeholder`)}
        value={bound === 'min' ? min : max} onChange={event => change(bound, event.target.value)} />)}
    </div>
  </div>;
}

export interface ActiveFilter { key: string; label: string; clear: () => void }

/**
 * The filters in force, each with a way to clear it, and Clear all. The row keeps its height
 * when nothing is filtered, so the chart under it never moves as filters come and go.
 */
export function ActiveFilters({ items, clearAll, noun }: { items: ActiveFilter[]; clearAll: () => void; noun: PlotNoun }) {
  const t = useSiteText(TRENDS_TEXT);
  return <div className={css.activeFilters} role="group" aria-label={t('active.label')} data-trends-selection>
    {items.length ? <>
      <ul className={css.excludedItems}>
        {items.map(item => <li key={item.key}>
          <span>{item.label}</span>
          <XButton label={t('active.clear', { name: item.label })} onClick={item.clear} />
        </li>)}
      </ul>
      {items.length > 1 && <button type="button" className="ghost btn-sm" onClick={clearAll}>{t('active.clearAll')}</button>}
    </> : <span className="hint">{t(`active.none.${noun}`)}</span>}
  </div>;
}

export type PlotKind = 'scatter' | 'groups';

/** How the chart draws its points: scatter or groups, the colour, a trend line and dots only. */
export function DisplayBar({ plot, setPlot, colors, color, setColor, trend, setTrend, dots, setDots }: {
  plot: PlotKind; setPlot: (plot: PlotKind) => void;
  colors: readonly SelectOption[]; color: string; setColor: (color: string) => void;
  trend: TrendLine; setTrend: (trend: TrendLine) => void;
  dots: boolean; setDots: (dots: boolean) => void;
}) {
  const t = useSiteText(TRENDS_TEXT);
  const trends = (['off', 'all', 'group'] as const).map(value => ({ value, label: t(`display.trend.${value}`) }));
  return <div className={css.displayBar} data-trends-selection>
    <SegmentedControl label={t('display.plot')} value={plot} onChange={setPlot}
      options={(['scatter', 'groups'] as const).map(value => ({ value, label: t(`display.plot.${value}`) }))} />
    <div className={css.inlineField}><span>{t('display.color')}</span>
      <StyledSelect label={t('display.color')} options={colors} value={color} onChange={setColor} />
    </div>
    {/* Group boxes take the trend line's place, so the control stays and says why it is off. */}
    <div className={css.inlineField}><span>{t('display.trend')}</span>
      <StyledSelect label={t('display.trend')} options={trends} value={plot === 'groups' ? 'off' : trend}
        disabled={plot === 'groups'} onChange={value => setTrend(value as TrendLine)} />
    </div>
    <label className="check">
      <input type="checkbox" checked={dots} onChange={event => setDots(event.target.checked)} />
      {t('display.dots')}
    </label>
  </div>;
}

/**
 * What each colour means, one checkbox per group. Clearing one takes its group off the plot and
 * ticking it puts it back; the colours of the others stay as they are.
 */
export function Legend({ groups, hidden, setHidden, label }: {
  groups: readonly ColorGroup[]; hidden: ReadonlySet<string>; setHidden: (keys: string[]) => void; label: string;
}) {
  const t = useSiteText(TRENDS_TEXT);
  if (!groups.length) return null;
  const toggle = (members: string[]) => setHidden(members.every(key => hidden.has(key))
    ? [...hidden].filter(key => !members.includes(key)) : [...new Set([...hidden, ...members])]);
  return <div className={css.legend} role="group" aria-label={t('legend.label', { color: label })} data-trends-selection>
    {legendGroups(groups, t('group.other')).map(group => <label key={group.key || 'other'} className={`check ${css.legendItem}`}
      data-trends-legend={group.key || 'other'}>
      <input type="checkbox" checked={!group.members.every(key => hidden.has(key))} onChange={() => toggle(group.members)} />
      <span className={css.dot} style={{ '--point-color': group.color } as CSSProperties} aria-hidden="true" />
      {group.label}<small>{group.count}</small>
    </label>)}
    {hidden.size > 0 && <button type="button" className="ghost btn-sm" onClick={() => setHidden([])}>{t('legend.showAll')}</button>}
  </div>;
}

export function options(values: Iterable<string | null>, any: string): SelectOption[] {
  return [{ value: '', label: any }, ...[...new Set(values)].filter((value): value is string => !!value)
    .sort((a, b) => a.localeCompare(b)).map(value => ({ value, label: value }))];
}

const useIsomorphicLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * The filters start open, so a reader sees them without looking for them. On a phone they
 * start closed, where open they would push the chart below the screen.
 */
export function useFiltersOpen() {
  const [open, setOpen] = useState(true);
  useIsomorphicLayoutEffect(() => {
    if (window.matchMedia('(max-width: 820px)').matches) setOpen(false);
  }, []);
  return { open, sync: (event: SyntheticEvent<HTMLDetailsElement>) => setOpen(event.currentTarget.open) };
}

/** Clear the selection when the reader presses outside the chart, its card and its controls. */
export function useDismissSelection(active: boolean, clear: () => void) {
  useEffect(() => {
    if (!active) return;
    const dismiss = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest('[data-trends-selection]') || target.closest('dialog[open]')) return;
      const openControls = document.querySelectorAll('[data-trends-selection] [aria-expanded="true"][aria-controls]');
      // StyledSelect renders the menu elsewhere in the document.
      const insideMenu = Array.from(openControls).some(control =>
        document.getElementById(control.getAttribute('aria-controls') ?? '')?.contains(target));
      if (!insideMenu) clear();
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [active, clear]);
}

/**
 * Keeps the last value for a moment after it clears, so the card it fills can fade out
 * (styles/core/motion.css). With reduced motion it clears at once.
 */
export function useLingering<T>(value: T | undefined, ms = 160): { value: T | undefined; leaving: boolean } {
  const [held, setHeld] = useState(value);
  useEffect(() => {
    if (value !== undefined) { setHeld(value); return; }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { setHeld(undefined); return; }
    const timer = setTimeout(() => setHeld(undefined), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  // Under reduced motion the card goes with the value, without a render in its leaving state.
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return { value, leaving: false };
  return { value: value ?? held, leaving: value === undefined && held !== undefined };
}

/** The points a reader took off the plot, from the address: ids joined by commas, each encoded. */
export function readExcluded(value: string): ReadonlySet<string> {
  return new Set(value.split(',').filter(Boolean).flatMap(id => {
    try { return [decodeURIComponent(id)]; } catch { return []; }
  }));
}

export function writeExcluded(ids: Iterable<string>) {
  return [...ids].map(encodeURIComponent).join(',');
}

/**
 * The points taken off the plot, such as a 100M HP outlier that flattens everything else, each
 * with a way back. It sits under the chart, so putting points back never moves the chart.
 */
export function ExcludedList({ items, restore, restoreAll, noun }: {
  items: { id: string; name: string }[];
  restore: (id: string) => void;
  restoreAll: () => void;
  noun: PlotNoun;
}) {
  const t = useSiteText(TRENDS_TEXT);
  if (!items.length) return null;
  return <div className={css.excluded} role="group" aria-label={t(`excluded.group.${noun}`)}>
    <span className={css.excludedLabel}>{t('excluded.label')}</span>
    <ul className={css.excludedItems}>
      {items.map(item => <li key={item.id}>
        <span>{item.name}</span>
        <XButton label={t('excluded.show', { name: item.name })} onClick={() => restore(item.id)} />
      </li>)}
    </ul>
    {items.length > 1 && <button type="button" className="ghost btn-sm" onClick={restoreAll}>{t('excluded.showAll')}</button>}
  </div>;
}

/** On wide screens the selection replaces this list without covering any points. */
export function PlotHighlights({ points, pins, x, y, noun, select }: {
  points: PlotPoint[]; pins: ReadonlySet<string>; x: PlotAxis; y: PlotAxis; noun: PlotNoun; select: (id: string) => void;
}) {
  const t = useSiteText(TRENDS_TEXT);
  const pinned = points.filter(point => pins.has(point.id));
  const shown = pinned.length ? pinned : [...points].sort((a, b) => b.y - a.y).slice(0, 6);
  return <div className={css.highlights} data-trends-selection>
    <h2 className="section-title">{pinned.length ? t(`rail.pins.${noun}`) :
      t(y.kind === 'date' ? 'rail.latest' : 'rail.highest', { axis: y.label })}</h2>
    {shown.map(point => <button key={point.id} type="button" className="btn-bare" onClick={() => select(point.id)}>
      {point.icon && <ContentImg src={point.icon} alt="" width={40} height={40} onError={e => { e.currentTarget.hidden = true; }} />}
      <span>{point.name}<small>{x.format(point.x)}</small></span>
      <strong>{y.format(point.y)}</strong>
    </button>)}
  </div>;
}

export function ControlGroup({ label, children }: { label: string; children: ReactNode }) {
  return <fieldset className={css.group}>
    <legend>{label}</legend>
    <div className={css.groupFields}>{children}</div>
  </fieldset>;
}

/** How long a full screen request may go unanswered before the chart fills the window instead. */
const FULLSCREEN_WAIT_MS = 600;

/** Native fullscreen for the chart, or the browser window when the browser refuses it. */
export function useChartFullscreen() {
  const t = useSiteText(TRENDS_TEXT);
  const frame = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const [fullscreen, setFullscreen] = useState<'native' | 'window' | null>(null);
  const [heldHeight, setHeldHeight] = useState<number>();
  const restoreFocus = useRef(false);

  useEffect(() => {
    const sync = () => setFullscreen(mode => document.fullscreenElement === frame.current
      ? 'native' : mode === 'native' ? null : mode);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);

  useEffect(() => {
    if (fullscreen !== 'window' || !frame.current) return;
    const inertSiblings: HTMLElement[] = [];
    for (let element: HTMLElement | null = frame.current; element?.parentElement && element !== document.body; element = element.parentElement) {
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
    if (!fullscreen && !restoreFocus.current) return;
    button.current?.focus({ preventScroll: true });
    restoreFocus.current = !!fullscreen;
    if (!fullscreen) setHeldHeight(undefined);
  }, [fullscreen]);

  function toggle() {
    if (fullscreen === 'native') {
      void document.exitFullscreen().catch(() => {});
      return;
    }
    if (fullscreen === 'window') {
      setFullscreen(null);
      return;
    }
    const element = frame.current;
    if (!element) return;
    setHeldHeight(element.offsetHeight);
    if (document.fullscreenEnabled && element.requestFullscreen) {
      // Some browsers refuse; some embedded ones (the Claude app's browser pane among them) take
      // the request and never answer it. Either way the chart fills the window instead.
      let answered = false;
      const fallBack = () => {
        if (answered || document.fullscreenElement === element || !element.isConnected) return;
        answered = true;
        setFullscreen('window');
      };
      const timer = setTimeout(fallBack, FULLSCREEN_WAIT_MS);
      void element.requestFullscreen().then(
        () => { clearTimeout(timer); fallBack(); },
        () => { clearTimeout(timer); fallBack(); },
      );
    } else setFullscreen('window');
  }

  const control = <button ref={button} type="button" className="ghost btn-sm" onClick={toggle}>
    {t(fullscreen ? 'chart.exitFullscreen' : 'chart.fullscreen')}
  </button>;
  return { frame, fullscreen, heldHeight, toggle, control };
}

/** The chart, its selected card and the fullscreen surface they share. */
export function ChartFrame({ state, label, selected, children }: {
  state: { frame: RefObject<HTMLDivElement | null>; fullscreen: 'native' | 'window' | null; heldHeight?: number; toggle: () => void };
  selected?: string;
  /** The dialog's name while the chart fills the browser window. */
  label: string;
  children: ReactNode;
}) {
  const { frame, fullscreen, heldHeight, toggle } = state;
  // On phones the detail follows the chart in document flow. Bring both into view
  // on selection, including when a reader opens a shared plot with a point selected.
  useEffect(() => {
    const element = frame.current;
    if (!element || !selected || fullscreen || !matchMedia('(max-width: 820px)').matches) return;
    const id = requestAnimationFrame(() => element.scrollIntoView({ block: 'nearest' }));
    return () => cancelAnimationFrame(id);
  }, [selected, frame, fullscreen]);
  return <div style={{ minHeight: heldHeight }}>
    <div ref={frame} className={css.comparison} data-fullscreen-mode={fullscreen ?? undefined} tabIndex={-1}
      role={fullscreen === 'window' ? 'dialog' : undefined} aria-modal={fullscreen === 'window' || undefined}
      aria-label={fullscreen === 'window' ? label : undefined}
      data-trends-selection={fullscreen ? '' : undefined}
      onKeyDown={event => {
        if (fullscreen && event.key === 'Escape' && !event.defaultPrevented &&
          // An open preview or handbook record answers Escape first.
          !(event.target instanceof Element && event.target.closest('dialog[open], .record-dialog'))) {
          event.preventDefault();
          toggle();
        }
      }}>
      {children}
    </div>
  </div>;
}

export function focusChart(frame: RefObject<HTMLDivElement | null>) {
  const chart = frame.current?.querySelector<HTMLElement>('[data-trends-chart]');
  (chart ?? frame.current)?.focus({ preventScroll: true });
}

/** Every plotted point as a sortable, searchable table: the reachable form of a crowded plot. */
export function PointsTable({ points, x, y, noun, selected, onSelect, query, setQuery, rank, detail }: {
  points: PlotPoint[]; x: PlotAxis; y: PlotAxis; noun: PlotNoun; selected?: string; onSelect: (id: string) => void;
  query: string; setQuery: (query: string) => void;
  /** Search order for a point: lower is a closer match, Infinity is no match. */
  rank: (point: PlotPoint) => number;
  /** Extra text beside a name, such as the skill behind an operator's value. */
  detail?: (point: PlotPoint) => string | undefined;
}) {
  const [order, setOrder] = useState<{ key: 'x' | 'y'; descending: boolean }>({ key: 'y', descending: true });
  const rows = useMemo(() => points.filter(point => Number.isFinite(rank(point)))
    .sort((a, b) => rank(a) - rank(b) || (a[order.key] - b[order.key]) * (order.descending ? -1 : 1)
      || a.name.localeCompare(b.name)), [points, order, rank]);
  const t = useSiteText(TRENDS_TEXT);
  return <div className={css.tableContent}>
    <SearchInput label={t(`table.find.${noun}`)} value={query} onChange={setQuery} placeholder={t(`table.find.${noun}`)} />
    <div className={css.tableScroll}>
      <table className={css.table}>
        <thead><tr><th scope="col">{t(`table.name.${noun}`)}</th>
          {(['x', 'y'] as const).map(key => <th key={key} scope="col" aria-sort={order.key === key ? order.descending ? 'descending' : 'ascending' : 'none'}>
            <button className="ghost btn-sm" type="button"
              onClick={() => setOrder({ key, descending: order.key === key ? !order.descending : true })}>
              {t(key === 'x' ? 'table.x' : 'table.y', { axis: (key === 'x' ? x : y).label })}
            </button>
          </th>)}
          {detail && <th scope="col">{t('table.skill')}</th>}
        </tr></thead>
        <tbody>{rows.map(point => <tr key={point.id}>
          <th scope="row"><button data-trends-selection className={`ghost btn-sm ${css.tableOperator}`} type="button"
            aria-pressed={point.id === selected} onClick={() => onSelect(point.id)}>
            {point.icon && <ContentImg src={point.icon} width={22} height={22} alt="" />}{point.name}
          </button></th>
          <td>{x.format(point.x)}</td><td>{y.format(point.y)}</td>
          {detail && <td>{detail(point) ?? '—'}</td>}
        </tr>)}</tbody>
      </table>
      {!rows.length && <p className="hint">{t(`table.empty.${noun}`)}</p>}
    </div>
  </div>;
}
