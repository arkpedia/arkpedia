import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react';
import XButton from '@/components/ui/XButton';
import { ContentImg } from '@/components/content/ContentImage';
import { placePortraits } from '@/lib/trends/chartLayout';
import { logScale, logTicks, type PlotAxis, type PlotNoun, type PlotPoint } from '@/lib/trends/plot';
import { boxStats, rollingMedian, spread } from '@/lib/trends/display';
import css from './Trends.module.css';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { TRENDS_TEXT } from './strings';

const position = (value: number, min: number, max: number) => (value - min) / (max - min);
const percent = (fraction: number) => `${fraction * 100}%`;
/** A marker's place to a millionth of the plot: a log scale's last digit differs between the
 *  server and the browser, and the server-rendered loading chart must hydrate unchanged. */
const place = (fraction: number) => Math.round(fraction * 1e6) / 1e6;
const plotLeft = (fraction: number) =>
  `calc(var(--axis-gutter) + (100% - var(--axis-gutter)) * ${fraction})`;
const isDate = (axis: PlotAxis) => axis.kind === 'date';
const isCategory = (axis: PlotAxis) => axis.kind === 'category';
const DAY = 86_400_000;
/** How far a group's points spread across its column, in columns either side of its centre. */
const SPREAD = 0.28;
/** Half a group box's width, in columns. */
const BOX = 0.36;

function tickStep(span: number, axis: PlotAxis, count: number) {
  const raw = span / (count - 1);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find(factor => factor * magnitude >= raw) ?? 10) * magnitude;
  if (axis.kind === 'step') return Math.max(1, Math.ceil(step));
  return Math.max(step, isDate(axis) ? DAY : 0.01);
}

function scale(values: number[], axis: PlotAxis, count: number) {
  if (isCategory(axis)) return { min: -0.5, max: Math.max(1, axis.categories?.length ?? 1) - 0.5 };
  const low = Math.min(...values);
  const high = Math.max(...values);
  if (isDate(axis)) {
    const margin = Math.max(DAY * 4, (high - low) * 0.025);
    return { min: low - margin, max: high + margin };
  }
  const step = tickStep(high - low || Math.max(Math.abs(high) * 0.15, 1), axis, count);
  const first = Math.floor(low / step) * step;
  const last = Math.ceil(high / step) * step;
  const pad = Math.max(step * 0.25, (last - first) * 0.025);
  return { min: first - pad, max: last + pad };
}

type Scale = { forward: (value: number) => number; inverse: (position: number) => number; unit?: number };
const linear: Scale = { forward: value => value, inverse: position => position };

/** min and max are positions on the axis's scale; a tick's value is what the reader sees. */
function ticks(min: number, max: number, axis: PlotAxis, count: number, { forward, inverse, unit = 1 }: Scale = linear) {
  if (axis.scale === 'log') {
    const low = inverse(min), high = inverse(max);
    const marks = logTicks(low, high, unit, count);
    // Zoomed inside one step of the series, fall back to evenly spaced values.
    const values = marks.length >= 2 ? marks : [low + (high - low) * 0.25, low + (high - low) * 0.75];
    return values.map(value => ({ value, position: forward(value), label: axis.format(value, value >= 1000) }));
  }
  const span = max - min;
  if (isCategory(axis)) {
    // One label per group, thinned evenly when the plot is too narrow for all of them.
    const first = Math.max(0, Math.ceil(min)), last = Math.min((axis.categories?.length ?? 0) - 1, Math.floor(max));
    const every = Math.max(1, Math.ceil((last - first + 1) / (count * 2)));
    const values = [];
    for (let index = first; index <= last; index += every) values.push(index);
    return values.map(value => ({ value, position: value, label: axis.format(value, true) }));
  }
  const values = [];
  if (isDate(axis) && span >= DAY * 30) {
    // Evenly space labels along long timelines and show actual dates near the zoomed-in range.
    for (let index = 0; index < count; index++) {
      values.push(min + span * (index + 0.2) / (count - 0.6));
    }
  } else {
    const step = tickStep(span, axis, count);
    const first = Math.ceil(min / step) || 0;
    for (let tick = first; tick <= Math.floor(max / step); tick++) {
      values.push(tick * step);
    }
    if (!values.length && axis.kind !== 'step') values.push((min + max) / 2);
  }
  return values.map(value => ({
    value,
    position: value,
    label: axis.format(value, isDate(axis) ? span > 210 * DAY : span >= 500),
  }));
}

function byColorGroup(points: readonly PlotPoint[]) {
  const groups = new Map<string, PlotPoint[]>();
  for (const point of points) {
    const members = groups.get(point.group ?? '');
    if (members) members.push(point);
    else groups.set(point.group ?? '', [point]);
  }
  return groups;
}

type Coordinates = { x: number; y: number };
type View = Coordinates & { span: number };
// View coordinates are fractions of the unzoomed domains, with y increasing upward.
const homeView: View = { x: 0, y: 0, span: 1 };

function moveView(view: View, before: Coordinates, after: Coordinates, factor = 1): View {
  const span = Math.max(1 / 32, Math.min(1, view.span * factor));
  // Leave part of each visible axis inside its data domain when panning.
  const limit = (start: number) => Math.min(1 - span * 0.25, Math.max(-span * 0.75, start));
  return {
    x: limit(view.x + before.x * view.span - after.x * span),
    y: limit(view.y + before.y * view.span - after.y * span),
    span,
  };
}

function relativePoint(element: HTMLElement, point: Coordinates): Coordinates {
  const { left, bottom, width, height } = element.getBoundingClientRect();
  return { x: (point.x - left) / width, y: (bottom - point.y) / height };
}

const pointerPosition = (event: { clientX: number; clientY: number }) => ({ x: event.clientX, y: event.clientY });
const distance = (a: Coordinates, b: Coordinates) => Math.hypot(a.x - b.x, a.y - b.y);
const midpoint = (a: Coordinates, b: Coordinates) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** A line through the plot: off, one rolling median of every point, or one per colour group. */
export type TrendLine = 'off' | 'all' | 'group';

/** An axis's Log toggle, beside the axis's title. Absent where the axis has no log scale. */
export interface LogToggle { on: boolean; set: (on: boolean) => void }

interface Props {
  points: PlotPoint[];
  /** Dots without portraits or names, except the selected and pinned points. */
  dotsOnly: boolean;
  trend: TrendLine;
  x: PlotAxis;
  y: PlotAxis;
  /** What the points are: operators or enemies. */
  noun: PlotNoun;
  /** The selected point's id. */
  selected?: string;
  /** Stat axes move their points when the operator builds arrive. */
  fittingBuilds?: boolean;
  pinned: ReadonlySet<string>;
  onSelect: (id: string) => void;
  onClear: () => void;
  fullscreen: boolean;
  fullscreenControl: ReactNode;
  /** The view fits the results again whenever this changes: new axes or filters. */
  resetKey: string;
  /** How the chart draws (plot, colour, trend line, dots), at the start of its toolbar, so it
   *  sits with the chart it changes and stays there in full screen. */
  display?: ReactNode;
  /** What each colour means: under the plot in full screen (the page puts it under the chart's frame). */
  legend?: ReactNode;
  logToggles?: { x?: LogToggle; y?: LogToggle };
}

function LogCheck({ axis, toggle }: { axis: PlotAxis; toggle?: LogToggle }) {
  const t = useSiteText(TRENDS_TEXT);
  if (!toggle) return null;
  return <label className={`check ${css.logCheck}`}>
    <input type="checkbox" checked={toggle.on} aria-label={t('scale.logFor', { axis: axis.label })}
      onChange={event => toggle.set(event.target.checked)} />
    {t('scale.log')}
  </label>;
}

/** A point's place as fractions of the plot, from its start and bottom edges. */
type Mark = { key: string; x: number; y: number; color: string; icon?: string | null; size: number; portrait: boolean };
/** How long a point that left the plot stays to fade out (styles/core/motion.css). */
const LEAVE_MS = 200;
/** Above this many departures at once, a fade is noise: they simply go. */
const LEAVE_LIMIT = 500;
const allowsMotion = () => typeof window !== 'undefined' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const initialPlot = { width: 606, height: 310 };

function PointPortrait({ icon, size }: { icon: string; size: number }) {
  return <ContentImg src={icon} alt="" width={size} height={size} draggable={false}
    onLoad={event => { event.currentTarget.dataset.loaded = ''; event.currentTarget.hidden = false; }}
    onError={event => { event.currentTarget.hidden = true; }} />;
}

export default function TrendChart({ points, x, y, noun, selected, fittingBuilds, pinned: pinnedIds, onSelect, onClear, fullscreen, fullscreenControl, resetKey,
  dotsOnly, trend, display, legend, logToggles }: Props) {
  const officialNames = useOfficialRecordNames();
  const t = useSiteText(TRENDS_TEXT);
  const sorted = useMemo(() => [...points].sort((a, b) => a.x - b.x || a.y - b.y ||
    a.name.localeCompare(b.name) || a.id.localeCompare(b.id)), [points]);
  const groups = useMemo(() => {
    const byPosition = new Map<string, PlotPoint[]>();
    for (const point of sorted) {
      const key = `${point.x}:${point.y}`;
      const members = byPosition.get(key);
      if (members) members.push(point);
      else byPosition.set(key, [point]);
    }
    return byPosition;
  }, [sorted]);
  const plot = useRef<HTMLDivElement>(null);
  const chooserTitle = useRef<HTMLHeadingElement>(null);
  const chooserTrigger = useRef<HTMLElement | null>(null);
  const [openPosition, setOpenPosition] = useState<string | string[]>();
  const [measured, setDimensions] = useState<typeof initialPlot>();
  const dimensions = measured ?? initialPlot;
  // Reserve the usual marker boxes. Their portraits and names depend on the
  // actual plot size and final point positions. If the profile request stalls,
  // show the current points while the request continues in the background.
  const [showFallback, setShowFallback] = useState(false);
  useEffect(() => {
    if (!fittingBuilds) return;
    const timer = setTimeout(() => setShowFallback(true), 2000);
    return () => clearTimeout(timer);
  }, [fittingBuilds]);
  const portraitsReady = !!measured && (!fittingBuilds || showFallback);
  const [view, setView] = useState(homeView);
  const [dragging, setDragging] = useState(false);
  // Wheel and drag follow the hand, so points move at once. Buttons, keys and new data glide.
  const [wheeling, setWheeling] = useState(false);
  const wheelTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [leaving, setLeaving] = useState<Mark[]>([]);
  const shown = useRef(new Map<string, Mark>());
  const pointers = useRef(new Map<number, Coordinates>());
  const suppressClick = useRef(false);
  const touch = useRef(false);
  const nearby = Array.isArray(openPosition);
  const openGroup = nearby ? openPosition.flatMap(key => groups.get(key) ?? []) : openPosition && groups.get(openPosition);
  useEffect(() => {
    if (openPosition) chooserTitle.current?.focus();
  }, [openPosition]);

  function openChooser(position: string | string[], trigger: HTMLElement) {
    chooserTrigger.current = trigger;
    setOpenPosition(position);
  }

  function closeChooser() {
    setOpenPosition(undefined);
    const trigger = chooserTrigger.current;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
    chooserTrigger.current = null;
  }

  useEffect(() => {
    const element = plot.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (!width || !height) return;
      setDimensions(previous => previous?.width === width && previous.height === height ? previous : { width, height });
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const anchor = relativePoint(element, pointerPosition(event));
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? element.clientHeight : 1;
      const factor = Math.exp(event.deltaY * unit * 0.002);
      setWheeling(true);
      if (wheelTimer.current) clearTimeout(wheelTimer.current);
      wheelTimer.current = setTimeout(() => setWheeling(false), 160);
      setView(current => moveView(current, anchor, anchor, factor));
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    observer?.observe(element);
    element.addEventListener('wheel', wheel, { passive: false });
    return () => {
      if (wheelTimer.current) clearTimeout(wheelTimer.current);
      observer?.disconnect();
      element.removeEventListener('wheel', wheel);
    };
  }, []);

  // New axes or filters fit the results again and close any open point list.
  const firstKey = useRef(resetKey);
  useEffect(() => {
    if (firstKey.current === resetKey) return;
    firstKey.current = resetKey;
    setView(homeView);
    setOpenPosition(undefined);
  }, [resetKey]);

  const fitPortraitSize = points.length > 80 ? 16 : 24;
  // Limit large portraits on short or narrow plots while keeping the fitted roster compact.
  const portraitLimit = Math.max(fitPortraitSize, Math.min(64, Math.floor(Math.min(dimensions.width, dimensions.height) / 5)));
  const portraitSize = Math.round(Math.min(portraitLimit, fitPortraitSize / view.span ** 0.8));
  const scales = useMemo(() => ({
    x: x.scale === 'log' ? logScale(sorted.map(point => point.x)) : linear,
    y: y.scale === 'log' ? logScale(sorted.map(point => point.y)) : linear,
  }), [sorted, x, y]);
  const domains = useMemo(() => {
    const domain = (values: number[], axis: PlotAxis, count: number) => {
      if (axis.scale !== 'log') return scale(values, axis, count);
      const low = Math.min(...values), high = Math.max(...values);
      const margin = Math.max(0.04, (high - low) * 0.04);
      return { min: low - margin, max: high + margin };
    };
    return {
      x: domain(sorted.map(point => scales.x.forward(point.x)), x, 5),
      y: domain(sorted.map(point => scales.y.forward(point.y)), y, 6),
    };
  }, [sorted, x, y, scales]);
  const model = useMemo(() => {
    const xSpan = domains.x.max - domains.x.min;
    const ySpan = domains.y.max - domains.y.min;
    const horizontal = domains.x.min + xSpan * view.x;
    const vertical = domains.y.min + ySpan * view.y;
    const xMax = horizontal + xSpan * view.span;
    const yMax = vertical + ySpan * view.span;
    // Group columns spread their points across part of the column, the same way every render.
    const across = (point: PlotPoint) => isCategory(x) ? spread(point.id) * SPREAD : 0;
    const visible = Array.from(groups).flatMap(([key, members]) => {
      const first = members[0];
      const x = position(scales.x.forward(first.x) + across(first), horizontal, xMax);
      const y = position(scales.y.forward(first.y), vertical, yMax);
      if (x < 0 || x > 1 || y < 0 || y > 1) return [];
      const pinned = members.find(point => pinnedIds.has(point.id));
      const point = members.find(point => point.id === selected) ?? pinned ?? first;
      // The first member names the marker across renders, so it glides when its place changes.
      return [{ point, members, pinned: !!pinned, name: key, id: first.id, label: members.length === 1 ? point.name : String(members.length), x, y }];
    });
    const isSelectedGroup = (mark: typeof visible[number]) =>
      mark.members.length > 1 && mark.point.id === selected;
    const requiredPositions = new Set(visible.filter(mark => mark.pinned || mark.point.id === selected).map(mark => mark.name));
    // Reserve room for counts before ordinary labels, starting with the selected and largest groups.
    const layout = [...visible].sort((a, b) => Number(isSelectedGroup(b)) - Number(isSelectedGroup(a))
      || b.members.length - a.members.length);
    // A dense overview uses dots for individual records. Keep groups and the
    // most prominent outliers identifiable, then reveal portraits as we zoom.
    const dense = (visible.length > 55 || isCategory(x)) && view.span >= 0.65;
    // In groups the boxes say how many sit where, so shared points stay pressable dots there
    // and only the selected and pinned points are sure of a label.
    const priority = layout.filter(mark => (mark.members.length > 1 && !isCategory(x)) || requiredPositions.has(mark.name));
    const candidates = dotsOnly ? layout.filter(mark => requiredPositions.has(mark.name)) : !dense ? layout : [
      ...priority,
      ...layout.filter(mark => mark.members.length === 1 && !requiredPositions.has(mark.name))
        .sort((a, b) => b.y - a.y),
    ];
    // Never discard a group before placement. Its count also needs room to be pressed.
    const labels = placePortraits(candidates, dimensions.width, dimensions.height, 0, portraitSize, requiredPositions,
      dense ? priority.length + (dimensions.width < 440 ? 12 : 18) : undefined);
    const at = (value: number, axis: 'x' | 'y') => axis === 'x'
      ? position(scales.x.forward(value), horizontal, xMax) : position(scales.y.forward(value), vertical, yMax);
    // Group boxes on a category axis; otherwise the trend lines the reader asked for.
    const boxes = !isCategory(x) ? [] : (x.categories ?? []).flatMap((label, index) => {
      const stats = boxStats(sorted.filter(point => point.x === index).map(point => point.y), scales.y.forward, scales.y.inverse);
      if (!stats) return [];
      const center = at(index, 'x'), half = BOX / (xMax - horizontal);
      return [{ label, stats, left: center - half, right: center + half, center,
        low: at(stats.low, 'y'), q1: at(stats.q1, 'y'), median: at(stats.median, 'y'), q3: at(stats.q3, 'y'), high: at(stats.high, 'y') }];
    });
    const series = trend === 'off' || isCategory(x) ? [] : trend === 'all' ? [{ key: 'all', color: 'var(--text)', points: sorted }]
      : [...byColorGroup(sorted)].map(([key, members]) => ({ key, color: members[0].color, points: members }));
    const lines = series.flatMap(({ key, color, points }) => rollingMedian(points, scales.x.forward, scales.x.inverse)
      .map((line, part) => ({ key, part, color, path: line.map(point => `${at(point.x, 'x')},${1 - at(point.y, 'y')}`).join(' ') })));
    return {
      visible, labels, boxes, lines,
      xTicks: ticks(horizontal, xMax, x, dimensions.width < 440 ? 3 : 5, scales.x)
        .map(tick => ({ ...tick, fraction: position(tick.position, horizontal, xMax) })),
      yTicks: ticks(vertical, yMax, y, 6, scales.y).map(tick => ({ ...tick, fraction: position(tick.position, vertical, yMax) })),
    };
  }, [groups, sorted, x, y, scales, domains, dimensions, portraitSize, pinnedIds, selected, view, dotsOnly, trend]);

  // Markers keep one DOM order whatever their values: React moves a node whose place in the list
  // changes, and a moved node restarts its entrance and skips its glide. Stacking comes from the
  // z-index tiers in Trends.module.css, so the order only settles ties between nearby points.
  const markerOrder = useMemo(() => [...model.visible].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0), [model]);
  const instant = dragging || wheeling;
  const instantNow = useRef(instant);
  instantNow.current = instant;
  // Points that left the plot fade out where they were, unless the reader is steering the view.
  useEffect(() => {
    const before = shown.current;
    const now = new Map(model.visible.map(mark => [mark.id, {
      key: mark.id, x: mark.x, y: mark.y, color: mark.point.color,
      icon: portraitsReady ? mark.point.icon : undefined, size: portraitSize, portrait: model.labels.has(mark.name) && !!mark.point.icon,
    }]));
    shown.current = now;
    const gone = [...before.values()].filter(mark => !now.has(mark.key));
    if (!gone.length || gone.length > LEAVE_LIMIT || instantNow.current || !allowsMotion()) {
      setLeaving(current => current.length ? [] : current);
      return;
    }
    setLeaving(gone);
    const timer = setTimeout(() => setLeaving([]), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [model, portraitSize, portraitsReady]);

  function begin(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || pointers.current.size >= 2) return;
    if (!pointers.current.size) {
      suppressClick.current = false;
      touch.current = event.pointerType === 'touch';
    }
    pointers.current.set(event.pointerId, pointerPosition(event));
    if (pointers.current.size === 2) {
      suppressClick.current = true;
      setDragging(true);
      for (const id of pointers.current.keys()) event.currentTarget.setPointerCapture(id);
    }
  }

  function drag(event: PointerEvent<HTMLDivElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const next = pointerPosition(event);
    const element = event.currentTarget;
    if (!suppressClick.current) {
      // A press on an operator stays a click until it moves far enough to pan.
      if (distance(previous, next) < 4) return;
      suppressClick.current = true;
      element.setPointerCapture(event.pointerId);
      setDragging(true);
    }
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1];
    const before = relativePoint(element, other ? midpoint(previous, other) : previous);
    const after = relativePoint(element, other ? midpoint(next, other) : next);
    const factor = other ? Math.max(1, distance(previous, other)) / Math.max(1, distance(next, other)) : 1;
    pointers.current.set(event.pointerId, next);
    setView(current => moveView(current, before, after, factor));
  }

  function finish(event: PointerEvent<HTMLDivElement>) {
    pointers.current.delete(event.pointerId);
    if (!pointers.current.size) setDragging(false);
  }

  const zoom = (factor: number) => {
    const center = { x: 0.5, y: 0.5 };
    setView(current => moveView(current, center, center, factor));
  };
  const zoomIn = () => zoom(0.75);
  const zoomOut = () => zoom(1 / 0.75);
  const reset = () => setView(homeView);

  return <div className={css.chart} tabIndex={0} role="group" aria-label={t('chart.label', { y: y.label, x: x.label })}
    aria-describedby="trends-chart-help" data-trends-chart data-trends-selection data-time-y={isDate(y)}
    data-x-scale={x.scale ?? 'linear'} data-y-scale={y.scale ?? 'linear'}
    onKeyDown={event => {
      if (event.key === 'Escape') {
        if (openPosition) {
          event.preventDefault();
          closeChooser();
        } else if (!fullscreen) onClear();
        return;
      }
      if (event.currentTarget !== event.target) return;
      if (event.key === 'Enter' && selected) {
        const group = model.visible.find(mark => mark.members.length > 1 && mark.point.id === selected);
        if (group) {
          event.preventDefault();
          openChooser(group.name, event.currentTarget);
        }
        return;
      }
      if (event.key === '+' || event.key === '=' || event.key === '-' || event.key === '0') {
        event.preventDefault();
        if (event.key === '-') zoomOut();
        else if (event.key === '0') reset();
        else zoomIn();
        return;
      }
      if (event.shiftKey && event.key.startsWith('Arrow')) {
        event.preventDefault();
        const x = event.key === 'ArrowLeft' ? -0.15 : event.key === 'ArrowRight' ? 0.15 : 0;
        const y = event.key === 'ArrowDown' ? -0.15 : event.key === 'ArrowUp' ? 0.15 : 0;
        setView(current => moveView(current, { x, y }, { x: 0, y: 0 }));
        return;
      }
      const index = sorted.findIndex(point => point.id === selected);
      const next = event.key === 'ArrowRight' ? index + 1 : event.key === 'ArrowLeft' ? (index < 0 ? sorted.length - 1 : index - 1)
        : event.key === 'Home' ? 0 : event.key === 'End' ? sorted.length - 1 : undefined;
      if (next === undefined) return;
      event.preventDefault();
      onSelect(sorted[Math.min(sorted.length - 1, Math.max(0, next))].id);
    }}>
    <p id="trends-chart-help" className="visually-hidden">{[t('chart.help.zoom'), t(`chart.help.move.${noun}`),
      t(fullscreen ? 'chart.help.escapeFullscreen' : 'chart.help.escapeSelection'),
      ...model.boxes.map(box => t('chart.box', { group: box.label, count: box.stats.count, median: y.format(box.stats.median),
        q1: y.format(box.stats.q1), q3: y.format(box.stats.q3) })),
      model.lines.length > 0 && t('chart.trendHelp')].filter(Boolean).join(' ')}</p>
    <span id="trends-pinned-marker" hidden>{t(`chart.pinned.${noun}`)}</span>
    <span id="trends-pinned-group" hidden>{t(`chart.pinnedGroup.${noun}`)}</span>
    <div className={css.chartToolbar}>
      <div className={css.chartDisplay}>{display}</div>
      <button type="button" className="ghost btn-sm" aria-label={t('chart.zoomOut')} onClick={zoomOut}>−</button>
      <button type="button" className="ghost btn-sm" aria-label={t('chart.zoomIn')} onClick={zoomIn}>+</button>
      <button type="button" className="ghost btn-sm" onClick={reset}>{t('chart.reset')}</button>
      {fullscreenControl}
    </div>
    <div className={css.yTitle} data-trends-plot-top><span className={css.axisTitle}>{y.label}<LogCheck axis={y} toggle={logToggles?.y} /></span>
      <span className={css.inspect}>{t('chart.inspect')}</span></div>
    <div className={css.plot}>
      {model.yTicks.map(({ value, label, fraction }) => <div aria-hidden="true" className={css.yTick} key={value}
        style={{ bottom: percent(fraction) }}>
        <span>{label}</span>
      </div>)}
      {model.xTicks.map(({ value, label, fraction }) => <div aria-hidden="true" className={css.xTick} key={value}
        data-edge={fraction < 0.06 ? 'start' : fraction > 0.94 ? 'end' : undefined}
        style={{ left: plotLeft(fraction) }}>
        <span>{label}</span>
      </div>)}
      <div ref={plot} className={css.viewport} data-dragging={dragging} data-trends-plot data-instant={instant || undefined}
        data-dots={dotsOnly || undefined}
        onPointerDown={begin} onPointerMove={drag} onPointerUp={finish} onPointerCancel={finish}
        onLostPointerCapture={event => { if (event.target === event.currentTarget) finish(event); }}
        onPointerLeave={event => { if (!event.currentTarget.hasPointerCapture(event.pointerId)) finish(event); }}
        onClickCapture={event => {
          if (suppressClick.current && event.detail) {
            event.stopPropagation();
            suppressClick.current = false;
            return;
          }
          // A tap can land on several dots at this scale. Keep keyboard,
          // portraits and exact-coordinate counts on their usual direct path.
          if (!touch.current || !event.detail || !(event.target instanceof Element)) return;
          const dot = event.target.closest<HTMLElement>('button[data-portrait="false"]:not([data-group])');
          if (!dot) return;
          const { left, bottom, width, height } = event.currentTarget.getBoundingClientRect();
          const choices = model.visible.map(mark => ({
            key: mark.name,
            distance: Math.hypot(left + width * mark.x - event.clientX, bottom - height * mark.y - event.clientY),
          })).filter(mark => mark.distance <= 10).sort((a, b) => a.distance - b.distance);
          if (choices.length < 2) return;
          event.stopPropagation();
          openChooser(choices.map(mark => mark.key), dot);
        }} onClick={() => { setOpenPosition(undefined); onClear(); }}>
        {(model.boxes.length > 0 || model.lines.length > 0) && <svg className={css.overlay} viewBox="0 0 1 1" preserveAspectRatio="none"
          aria-hidden="true" data-trends-overlay>
          {model.boxes.map(box => <g key={box.label} className={css.box} data-trends-box={box.label}>
            <line x1={box.center} x2={box.center} y1={1 - box.high} y2={1 - box.q3} />
            <line x1={box.center} x2={box.center} y1={1 - box.q1} y2={1 - box.low} />
            <rect x={box.left} width={box.right - box.left} y={1 - box.q3} height={Math.max(0, box.q3 - box.q1)} />
            <line className={css.boxMedian} x1={box.left} x2={box.right} y1={1 - box.median} y2={1 - box.median} />
          </g>)}
          {model.lines.map(line => <polyline key={`${line.key}:${line.part}`} className={css.trendLine} points={line.path}
            style={{ '--line-color': line.color } as CSSProperties} data-trends-line={line.key} />)}
        </svg>}
        {leaving.map(mark => <span key={`leaving:${mark.key}`} className={css.marker} aria-hidden="true" data-trends-marker data-leaving
          data-portrait={mark.portrait} style={{
            '--x': place(mark.x), '--y': place(mark.y), '--point-color': mark.color, '--portrait-size': `${mark.size}px`,
          } as CSSProperties}>
          <span className={css.dot} />
          {mark.portrait && mark.icon && <PointPortrait icon={mark.icon} size={mark.size} />}
        </span>)}
        {markerOrder.map(({ point, members, pinned, name: key, id: stable, x: horizontal, y: vertical }) => {
          const grouped = members.length > 1;
          const { id, icon } = point;
          const name = officialNames.operatorName(point.name);
          const label = model.labels.get(key);
          const isSelected = selected === id;
          const reserved = model.labels.has(key);
          const portrait = (reserved || isSelected) && !!icon;
          const waiting = portrait && !portraitsReady && !isSelected && !pinned;
          const countInside = grouped && reserved && !label;
          const side = countInside ? 'center' : label ?? (horizontal > 0.6 ? 'left' : 'right');
          const title = grouped ? t(`chart.overlapping.${noun}`, { count: members.length }) : name;
          return <button type="button" key={stable} className={css.marker} tabIndex={-1} data-trends-marker
            data-chosen={members.some(member => member.flag) || undefined}
            aria-label={title} aria-describedby={pinned ? grouped ? 'trends-pinned-group' : 'trends-pinned-marker' : undefined}
            aria-pressed={grouped ? undefined : isSelected}
            aria-expanded={grouped ? openPosition === key : undefined}
            aria-controls={openPosition === key ? 'trends-point-chooser' : undefined}
            data-selected={grouped && isSelected || undefined} data-pinned={pinned || undefined}
            data-details-side={isSelected && horizontal > 0.5 ? 'start' : undefined}
            data-group={grouped || undefined} data-label={side} data-show-label={!!label || countInside}
            data-fitting={waiting || undefined}
            data-portrait={portrait} title={`${title} · ${x.format(point.x)} · ${y.format(point.y)}`}
            onClick={event => {
              event.stopPropagation();
              if (grouped) {
                if (openPosition === key) closeChooser();
                else openChooser(key, event.currentTarget);
                return;
              }
              setOpenPosition(undefined);
              onSelect(id);
            }} style={{
              // Placed by translate (Trends.module.css), not left and bottom: a move is then
              // composited and never lays the plot out again.
              '--x': place(horizontal), '--y': place(vertical),
              '--point-color': point.color,
              '--portrait-size': `${portraitSize}px`,
            } as CSSProperties}>
            <span className={css.dot} aria-hidden="true" />
            {portrait && <PointPortrait key={id} icon={icon} size={portraitSize} />}
            {grouped ? <span className={`${css.markerName} ${css.groupCount}`} aria-hidden="true">{members.length}</span>
              : <span className={css.markerName} aria-hidden="true">{name}</span>}
          </button>;
        })}
      </div>
    </div>
    <div className={css.xTitle}><span className={css.axisTitle}>{x.label}<LogCheck axis={x} toggle={logToggles?.x} /></span></div>
    {/* In full screen the legend comes along; on the page it sits under the selected card. */}
    {fullscreen && legend}
    {openGroup && openGroup.length > 1 && <section id="trends-point-chooser"
      className={css.pointChooser} aria-labelledby="trends-point-heading">
      <div className={css.pointChooserHeader}>
        <h3 ref={chooserTitle} tabIndex={-1} id="trends-point-heading">{nearby ? t(`chart.nearby.${noun}`) : t(`chart.atPoint.${noun}`, { count: openGroup.length })}</h3>
        <XButton label={t(`chart.closePoint.${noun}`)} onClick={closeChooser} />
      </div>
      <ul className={css.pointChoices}>
        {openGroup.map(member => {
          const pinned = pinnedIds.has(member.id);
          return <li key={member.id}>
            <button type="button" className="ghost btn-sm" aria-pressed={selected === member.id}
              aria-describedby={pinned ? 'trends-pinned-marker' : undefined} onClick={() => {
                onSelect(member.id);
                closeChooser();
              }}>
              <span>{member.name}</span>
              {nearby && <small>{x.format(member.x)} · {y.format(member.y)}</small>}
              {pinned && <small aria-hidden="true">{t('chart.pinnedTag')}</small>}
            </button>
          </li>;
        })}
      </ul>
    </section>}
  </div>;
}
