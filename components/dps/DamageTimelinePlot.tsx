import type { CSSProperties, RefObject } from 'react';
import { damageAtTime, openingWindow, type timelineSteps, type DamageTargetPhase, type DamageTimeline } from '@/lib/dps/damageTimeline';
import { hpAt, type HealthPoint } from '@/lib/dps/survival';
import type { Cast } from '@/lib/dps/skillCasts';
import { useDpsWords } from './words';
import css from './Dps.module.css';

const formatTick = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
const formatHpTick = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });

export default function DamageTimelinePlot({
  rows,
  reading,
  duration,
  time,
  inspect,
  width,
  chart,
  phases,
  hp,
}: {
  rows: { id: number; timeline: DamageTimeline | null; casts: Cast[]; steps: ReturnType<typeof timelineSteps>; color: string }[];
  reading: string;
  duration: number;
  time: number;
  inspect: (time: number) => void;
  width: number;
  chart: RefObject<SVGSVGElement | null>;
  phases: DamageTargetPhase[];
  hp: { maxHp: number; points: HealthPoint[] } | null;
}) {
  const { t } = useDpsWords();
  const phaseName = (phase: DamageTargetPhase | undefined) => phase?.defeated ? t('phase.depleted') : phase?.name;
  const left = 62;
  const right = width - (hp ? 49 : 30);
  const top = 38;
  const bottom = 218;
  const x = (s: number) => left + (s / duration) * (right - left);
  const plotted = rows.flatMap(({ id, timeline, casts, steps, color }, index) => {
    if (!timeline) return [];
    const times = new Set([0, duration]);
    if (timeline.ramp?.initialPause) times.add(Math.min(duration, timeline.ramp.initialPause));
    for (const step of steps ?? []) {
      times.add(step.time);
      if (step.finishDamage || step.reactionDamage || step.packetDamage) times.add(Math.min(duration, step.time + 1));
    }
    // Bellone reprices her next hit against the selected enemy's current HP.
    for (const point of timeline.health?.points ?? []) times.add(point.time);
    for (const phase of phases) {
      if (phase.start <= duration) times.add(phase.start);
    }
    for (const cast of casts) {
      times.add(cast.start);
      if (timeline.skill) times.add(Math.min(duration, cast.end));
      if (timeline.ramp?.afterDuration) times.add(Math.min(duration, cast.end + timeline.ramp.afterDuration));
      if (timeline.ramp?.downtime) times.add(Math.min(duration, cast.end + timeline.ramp.downtime));
      if (timeline.opening) times.add(Math.min(duration, cast.start + openingWindow(timeline)));
    }
    const points = [...times].sort((a, b) => a - b).map(s => [s, damageAtTime(timeline, s, casts, steps).dps] as const);
    return [{ id, color, index, points, cursor: damageAtTime(timeline, time, casts, steps).dps }];
  });
  const peak = Math.max(1, ...plotted.flatMap(row => row.points.map(([, dps]) => dps)));
  const unit = 10 ** Math.floor(Math.log10(peak));
  const max = Math.ceil(peak / unit * 2) * unit / 2;
  const y = (dps: number) => bottom - (dps / max) * (bottom - top);
  const schedules = rows.filter(row => row.timeline).map(row => row.casts);
  const sharedCasts = schedules.every(casts => casts.length === schedules[0].length
    && casts.every((cast, i) => cast.start === schedules[0][i].start && cast.end === schedules[0][i].end))
    ? schedules[0] ?? [] : [];
  const namedPhases = phases.filter((phase, i) => phase.name && phase.name !== phases[i - 1]?.name);
  const inspectedPhase = phases.filter(phase => phase.start <= time).at(-1);
  const hpY = (value: number) => bottom - (value / (hp?.maxHp ?? 1)) * (bottom - top);

  return (
    <div className={css.curveFrame}
      style={{
        maxWidth: (295 * width) / 261,
        '--axis-left': (left / width) * 100 + '%',
        '--axis-right': ((width - right) / width) * 100 + '%',
      } as CSSProperties}>
      <svg ref={chart} className={css.plot} viewBox={`0 0 ${width} 261`} role="img"
        aria-label={t(hp ? 'timeline.aria.hp' : 'timeline.aria')}
        onPointerDown={event => {
          const svg = event.currentTarget;
          const matrix = svg.getScreenCTM();
          if (!matrix) return;
          const point = svg.createSVGPoint();
          point.x = event.clientX;
          point.y = event.clientY;
          const position = point.matrixTransform(matrix.inverse());
          inspect(Math.max(0, Math.min(duration, Math.round(((position.x - left) / (right - left)) * duration * 10) / 10)));
        }}>
        <text x={namedPhases.length ? 12 : left} y="19">{t('timeline.axis.dps')}</text>
        {sharedCasts.map(cast => cast.end > cast.start && cast.start < duration && (
          <rect key={cast.start} x={x(cast.start)} y={top} width={x(Math.min(duration, cast.end)) - x(cast.start)}
            height={bottom - top} fill="var(--teal)" fillOpacity=".1" />
        ))}
        {hp && <text x={width - 12} y="19" textAnchor="end">{t('timeline.axis.hp')}</text>}
        {phases.map((phase, index) => phase.state === 'invulnerable' && phase.start < duration && (
          <rect key={index} x={x(phase.start)} y={top}
            width={x(Math.min(duration, phases[index + 1]?.start ?? duration)) - x(phase.start)}
            height={bottom - top} fill="var(--text-faint)" fillOpacity=".15" />
        ))}
        {[0, 1, 2, 3, 4].map(i => (
          <g key={i}>
            <line x1={left} x2={right} y1={y(max * i / 4)} y2={y(max * i / 4)} />
            <text x={left - 9} y={y(max * i / 4) + 4} textAnchor="end">{formatTick.format(max * i / 4)}</text>
            {hp && <text x={right + 6} y={hpY(hp.maxHp * i / 4) + 4}>{formatHpTick.format(hp.maxHp * i / 4)}</text>}
          </g>
        ))}
        {[0, duration / 3, duration * 2 / 3, duration].map(s => (
          <text key={s} x={x(s)} y="237" textAnchor="middle">{formatTick.format(s)}</text>
        ))}
        <text x={(left + right) / 2} y="256" textAnchor="middle">{t('timeline.axis.time')}</text>
        {namedPhases.map((phase, index) => {
          if (phase.start >= duration) return null;
          const finish = Math.min(duration, namedPhases[index + 1]?.start ?? duration);
          const phaseWidth = x(finish) - x(phase.start);
          return <g key={phase.name}>
            {index > 0 && <line x1={x(phase.start)} x2={x(phase.start)} y1={top} y2={bottom} style={{ stroke: 'var(--text-faint)' }} />}
            {phaseWidth >= 68 && <text x={x(phase.start) + phaseWidth / 2} y="19" textAnchor="middle">{phase.name}</text>}
          </g>;
        })}
        <line className={css.cursor} x1={x(time)} x2={x(time)} y1={top} y2={bottom} />
        {plotted.map(({ id, color, index, points, cursor }) => (
          <g key={id}>
            <path
              d={points.map(([s, dps], i) => i ? `H ${x(s)} V ${y(dps)}` : `M ${x(s)} ${y(dps)}`).join(' ')}
              fill="none" stroke={color} strokeWidth="2.5" strokeDasharray={index % 2 === 1 ? '7 3' : undefined} />
            <circle cx={x(time)} cy={y(cursor)} r="4" fill={color} />
          </g>
        ))}
        {hp && (
          <g>
            <path d={hp.points.map(({ time, hp }, i) => `${i ? 'L' : 'M'} ${x(time)} ${hpY(hp)}`).join(' ')}
              fill="none" stroke="var(--text-dim)" strokeWidth="2" strokeDasharray="3 3" />
            <circle cx={x(time)} cy={hpY(hpAt(hp.points, time))} r="4" fill="var(--text-dim)" />
          </g>
        )}
      </svg>
      <label className={css.probe}>
        <input type="range" aria-label={t('timeline.inspect')} aria-valuetext={[
            t('timeline.inspect.seconds', { time: formatTick.format(time) }),
            phaseName(inspectedPhase),
            reading,
            hp && t('timeline.inspect.enemyHp', { hp: formatTick.format(hpAt(hp.points, time)) }),
          ].filter(Boolean).join(', ')}
          min={0} max={duration} step={0.1} value={time} onChange={event => inspect(event.currentTarget.valueAsNumber)} />
        <output>{t('unit.seconds', { value: formatTick.format(time) })}</output>
      </label>
    </div>
  );
}
