import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import { getOperatorIconPath } from '@/lib/operators/operatorIcon';
import { placePortraits } from '@/lib/operator-trends/chartLayout';
import { axisLabel, formatAxis, type Axis, type TrendPoint } from '@/lib/operator-trends/metrics';
import css from './OperatorTrends.module.css';

const position = (value: number, min: number, max: number) => (value - min) / (max - min) * 100;
const plotLeft = (value: number, min: number, max: number) =>
  `calc(var(--axis-gutter) + (100% - var(--axis-gutter)) * ${position(value, min, max) / 100})`;
const spacing = (min: number, max: number, count: number) => Array.from({ length: count }, (_, index) =>
  min + (max - min) * index / (count - 1));

function scale(values: number[], axis: Axis, count: number) {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const date = axis === 'releaseDate' || axis === 'birthday';
  if (date) {
    const margin = Math.max(86400000 * 4, (high - low) * 0.025);
    const min = low - margin;
    const max = high + margin;
    return { min, max, ticks: low === high ? [low] : spacing(low, high, count) };
  }
  const span = high - low || Math.max(high * 0.15, 1);
  const raw = span / (count - 1);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const step = axis === 'rarity' ? 1 : ([1, 2, 2.5, 5, 10].find(factor => factor * magnitude >= raw) ?? 10) * magnitude;
  const first = Math.floor(low / step) * step;
  const last = Math.ceil(high / step) * step;
  const ticks = Array.from({ length: Math.round((last - first) / step) + 1 }, (_, index) => first + step * index);
  const pad = Math.max(step * 0.16, (last - first) * 0.018);
  return { min: first - pad, max: last + pad, ticks };
}

interface Props {
  points: TrendPoint[];
  x: Axis;
  y: Axis;
  selected?: string;
  onSelect: (name: string) => void;
  onClear: () => void;
}

const initialPlot = { width: 670, height: 310, gutter: 64 };

export default function TrendChart({ points, x, y, selected, onSelect, onClear }: Props) {
  const sorted = useMemo(() => [...points].sort((a, b) => a.x.value - b.x.value || a.y.value - b.y.value ||
    a.operator.name.localeCompare(b.operator.name)), [points]);
  const plot = useRef<HTMLDivElement>(null);
  const [dimensions, setDimensions] = useState(initialPlot);
  useEffect(() => {
    const element = plot.current;
    if (!element) return;
    const measure = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      const gutter = Number.parseFloat(getComputedStyle(element).getPropertyValue('--axis-gutter'));
      if (width <= gutter || !height) return;
      setDimensions(previous => previous.width === width && previous.height === height && previous.gutter === gutter
        ? previous : { width, height, gutter });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const portraitSize = points.length > 80 ? 16 : 24;
  const model = useMemo(() => {
    if (!sorted.length) return null;
    const horizontal = scale(sorted.map(point => point.x.value), x, 5);
    const vertical = scale(sorted.map(point => point.y.value), y, 6);
    const coordinates = sorted.map(point => ({
      name: point.operator.name,
      x: position(point.x.value, horizontal.min, horizontal.max) / 100,
      y: position(point.y.value, vertical.min, vertical.max) / 100,
    }));
    const labels = placePortraits(coordinates, dimensions.width, dimensions.height, dimensions.gutter, portraitSize);
    return { horizontal, vertical, labels };
  }, [sorted, x, y, dimensions, portraitSize]);
  if (!model) return null;
  const { horizontal, vertical, labels } = model;

  return <div className={css.chart} tabIndex={0} role="group" aria-label={`${axisLabel(y)} by ${axisLabel(x)} scatter plot`}
    aria-describedby="operator-trends-chart-help"
    onKeyDown={event => {
      if (event.key === 'Escape') {
        onClear();
        return;
      }
      const index = sorted.findIndex(point => point.operator.name === selected);
      const next = event.key === 'ArrowRight' ? index + 1 : event.key === 'ArrowLeft' ? (index < 0 ? sorted.length - 1 : index - 1)
        : event.key === 'Home' ? 0 : event.key === 'End' ? sorted.length - 1 : undefined;
      if (next === undefined) return;
      event.preventDefault();
      onSelect(sorted[Math.min(sorted.length - 1, Math.max(0, next))].operator.name);
  }}>
    <p id="operator-trends-chart-help" className="visually-hidden">Use Left and Right to move between operators, including overlapping points. Press Escape to clear the selection.</p>
    <div className={css.yTitle}>{axisLabel(y)}</div>
    <div ref={plot} className={css.plot}>
      {vertical.ticks.map(value => <div aria-hidden="true" className={css.yTick} key={value}
        style={{ bottom: `${position(value, vertical.min, vertical.max)}%` }}>
        <span>{formatAxis(y, value, true)}</span>
      </div>)}
      {horizontal.ticks.map((value, index) => <div aria-hidden="true" className={css.xTick} key={value}
        data-compact={index % 2 === 1 && index < horizontal.ticks.length - 1}
        style={{ left: plotLeft(value, horizontal.min, horizontal.max) }}>
        <span>{formatAxis(x, value, true)}</span>
      </div>)}
      {sorted.filter(({ operator }) => labels.has(operator.name) || selected === operator.name).map(({ operator, x: xp, y: yp }) => {
        const name = operator.name;
        const label = labels.get(name);
        const side = label ?? (position(xp.value, horizontal.min, horizontal.max) > 60 ? 'left' : 'right');
        return <button data-trends-selection type="button" key={name} className={css.marker} tabIndex={-1}
          aria-label={name} aria-pressed={selected === name} data-label={side} data-show-label={!!label}
          title={`${name} · ${formatAxis(x, xp.value)} · ${formatAxis(y, yp.value)}`}
          onClick={() => onSelect(name)} style={{
            left: plotLeft(xp.value, horizontal.min, horizontal.max),
            bottom: `${position(yp.value, vertical.min, vertical.max)}%`,
            '--point-color': operator.rarity ? `var(--rarity-${operator.rarity})` : 'var(--text-dim)',
            '--portrait-size': `${portraitSize}px`,
          } as CSSProperties}>
          <ContentImg src={getOperatorIconPath(operator)} alt="" width={portraitSize} height={portraitSize} />
          <span className={css.markerName} aria-hidden="true">{name}</span>
        </button>;
      })}
    </div>
    <div className={css.xTitle}>{axisLabel(x)}</div>
  </div>;
}
