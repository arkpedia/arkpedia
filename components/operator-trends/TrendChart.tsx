import { useMemo, type CSSProperties } from 'react';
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
}

export default function TrendChart({ points, x, y, selected, onSelect }: Props) {
  const sorted = useMemo(() => [...points].sort((a, b) => a.x.value - b.x.value || a.y.value - b.y.value ||
    a.operator.name.localeCompare(b.operator.name)), [points]);
  if (!points.length) return null;

  const horizontal = scale(points.map(point => point.x.value), x, 5);
  const vertical = scale(points.map(point => point.y.value), y, 6);

  return <div className={css.chart} tabIndex={0} role="group" aria-label={`${axisLabel(y)} by ${axisLabel(x)} scatter plot`}
    aria-describedby="operator-trends-chart-help"
    onKeyDown={event => {
      const index = sorted.findIndex(point => point.operator.name === selected);
      const next = event.key === 'ArrowRight' ? index + 1 : event.key === 'ArrowLeft' ? (index < 0 ? sorted.length - 1 : index - 1)
        : event.key === 'Home' ? 0 : event.key === 'End' ? sorted.length - 1 : undefined;
      if (next === undefined) return;
      event.preventDefault();
      onSelect(sorted[Math.min(sorted.length - 1, Math.max(0, next))].operator.name);
    }}>
    <p id="operator-trends-chart-help" className="visually-hidden">Use Left and Right to move between operators. The plotted operators table lists every point.</p>
    <div className={css.yTitle}>{axisLabel(y)}</div>
    <div className={css.plot}>
      {vertical.ticks.map(value => <div aria-hidden="true" className={css.yTick} key={value}
        style={{ bottom: `${position(value, vertical.min, vertical.max)}%` }}>
        <span>{formatAxis(y, value, true)}</span>
      </div>)}
      {horizontal.ticks.map((value, index) => <div aria-hidden="true" className={css.xTick} key={value}
        data-compact={index % 2 === 1 && index < horizontal.ticks.length - 1}
        style={{ left: plotLeft(value, horizontal.min, horizontal.max) }}>
        <span>{formatAxis(x, value, true)}</span>
      </div>)}
      {points.map(({ operator, x: xp, y: yp }) => <button type="button" key={operator.name}
        className={css.dot} tabIndex={-1} aria-label={operator.name} aria-pressed={selected === operator.name}
        title={`${operator.name} · ${formatAxis(x, xp.value)} · ${formatAxis(y, yp.value)}`}
        onClick={() => onSelect(operator.name)} style={{
          left: plotLeft(xp.value, horizontal.min, horizontal.max),
          bottom: `${position(yp.value, vertical.min, vertical.max)}%`,
          '--point-color': operator.rarity ? `var(--rarity-${operator.rarity})` : 'var(--text-dim)',
        } as CSSProperties} />)}
    </div>
    <div className={css.xTitle}>{axisLabel(x)}</div>
  </div>;
}
