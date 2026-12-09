import { useState, type CSSProperties } from 'react';
import { useMediaQuery } from '@/lib/hooks/useMediaQuery';
import { hpAt, type HealthPoint, type simulateSurvival } from '@/lib/dps/survival';
import { fmt, Pick } from './ComparisonPlot';
import { useDpsWords } from './words';
import css from './Dps.module.css';

export const survivalTimeWindows = [15, 30, 60, 90, 120, 180, 240];

export default function SurvivalPlot({ result, duration, setDuration, hasHealers, missing }: {
  result: ReturnType<typeof simulateSurvival> | null;
  duration: number;
  setDuration: (value: number) => void;
  hasHealers: boolean;
  missing: string;
}) {
  const [probe, setProbe] = useState<number>();
  const { t } = useDpsWords();
  const seconds = (value: number) => t('unit.seconds', { value: fmt(value) });
  const range = (start: number, end: number) => t('unit.range', { start: fmt(start), end: fmt(end) });
  const phaseName = (name: string) => t(`survival.phase.${name as 'Marching' | 'Revival' | 'Ruination'}`);
  const compact = useMediaQuery('(max-width: 780px)');
  const width = compact ? 400 : 720;
  const left = 65, right = width - 24, top = 32, bottom = 229;
  const x = (time: number) => left + time / duration * (right - left);
  const maxHp = result?.peakHp ?? 1;
  const y = (hp: number) => bottom - hp / maxHp * (bottom - top);
  const path = (points: HealthPoint[]) => points.map(({ time, hp }, i) =>
    `${i ? 'L' : 'M'} ${x(time).toFixed(2)} ${y(hp).toFixed(2)}`).join(' ');
  const inspected = Math.min(probe ?? duration, duration);
  const inspectedHp = result ? hpAt(result.healed.points, inspected) : 0;
  const windows = result?.defenderWindows ?? [];
  const phases = result?.enemyPhases ?? [];
  const phaseAtProbe = phases.filter(phase => phase.start <= inspected).at(-1);
  const skillHits = result?.abilityHits.filter(hit => hit.time <= (result.healed.defeatedAt ?? duration)) ?? [];
  const latestHit = skillHits.filter(hit => hit.time <= inspected).at(-1);

  return (
    <section className={css.panel} id="survival-hp-chart">
      <div className={css.heading}>
        <h2 className="section-title">{t('survival.hpOverTime')}</h2>
        <Pick label={t('survival.window')} value={duration}
          options={survivalTimeWindows.map(value => ({ value: String(value), label: t('unit.seconds', { value }) }))}
          change={value => setDuration(Number(value))} />
      </div>
      {result ? (
        <>
          <div className={css.targetResults}>
            <div role="status">
              <strong>{result.healed.defeatedAt === null ? t('survival.survives', { duration }) : t('survival.defeatedAt', { time: fmt(result.healed.defeatedAt) })}</strong>
              <small>{t('survival.final', { hp: fmt(result.healed.finalHp), max: fmt(result.finalMaxHp), duration, lowest: fmt(result.healed.lowest) })}</small>
            </div>
            {result.basicHits > 0 && <small>{[
              t('survival.attacks', {
                label: t(`survival.${phases.length ? 'marching' : 'basic'}${windows.length > 0 ? '.offSkill' : ''}`),
                dps: fmt(result.dps), damage: fmt(result.hitDamage),
              }),
              result.basicHits > 1 && t('survival.hitsPerAttack', { hits: result.basicHits }),
            ].filter(Boolean).join(' · ')}</small>}
            {result.aura && <small>{t('survival.aura', { damage: fmt(result.aura.damage), interval: fmt(result.aura.interval) })}</small>}
            {phases.length > 0 && <small aria-label={t('survival.phases')}>{phases.map((phase, i) => {
              const next = phases[i + 1];
              return next ? t('phase.span', { name: phaseName(phase.name), start: fmt(phase.start), end: fmt(next.start) })
                : t('phase.from', { name: phaseName(phase.name), start: fmt(phase.start) });
            }).join(' · ')}</small>}
          </div>
          <div className={css.curveFrame} style={{
            maxWidth: 295 * width / 265,
            '--axis-left': left / width * 100 + '%',
            '--axis-right': (width - right) / width * 100 + '%',
          } as CSSProperties}>
            <svg className={css.plot} viewBox={`0 0 ${width} 265`} role="img" aria-label={t('survival.aria')}>
              <text x="14" y="18">{t('timeline.axis.hp')}</text>
              {windows.map(window => window.start === window.end
                ? <line key={window.start} x1={x(window.start)} x2={x(window.start)} y1={top} y2={bottom}
                  style={{ stroke: 'var(--teal)' }}>
                  <title>{t('survival.at', { name: result.defenderSkill ?? '', time: fmt(window.start) })}</title>
                </line>
                : <rect key={window.start} x={x(window.start)} y={top}
                  width={x(Math.min(duration, window.end ?? duration)) - x(window.start)} height={bottom - top} fill="var(--teal-dim)" />)}
              {[0, 0.25, 0.5, 0.75, 1].map(fraction => (
                <g key={fraction}>
                  <line x1={left} x2={right} y1={y(fraction * maxHp)} y2={y(fraction * maxHp)} />
                  <text x={left - 8} y={y(fraction * maxHp) + 4} textAnchor="end">{fmt(Math.round(fraction * maxHp))}</text>
                  <text x={x(fraction * duration)} y={bottom + 19} textAnchor="middle">{seconds(fraction * duration)}</text>
                </g>
              ))}
              {phases.map((phase, i) => {
                if (phase.start >= duration) return null;
                const finish = Math.min(duration, phases[i + 1]?.start ?? duration);
                const phaseWidth = x(finish) - x(phase.start);
                return <g key={phase.name}>
                  {i > 0 && <line x1={x(phase.start)} x2={x(phase.start)} y1={top} y2={bottom} style={{ stroke: 'var(--text-faint)' }} />}
                  {phaseWidth >= 68 && <text x={x(phase.start) + phaseWidth / 2} y="17" textAnchor="middle">{phaseName(phase.name)}</text>}
                </g>;
              })}
              {hasHealers && <path fill="none" stroke="var(--text-dim)" strokeWidth="1.6" strokeDasharray="5 4" d={path(result.alone.points)} />}
              <path fill="none" stroke="var(--teal)" strokeWidth="2" d={path(result.healed.points)} />
              {skillHits.map(hit => <circle key={hit.time} cx={x(hit.time)} cy={top - 9} r="3" fill="var(--amber)">
                <title>{t('survival.at', { name: hit.name, time: fmt(hit.time) })}</title>
              </circle>)}
              <line className={css.cursor} x1={x(inspected)} x2={x(inspected)} y1={top} y2={bottom} />
              <circle cx={x(inspected)} cy={y(inspectedHp)} r="3" fill="var(--teal)" />
            </svg>
            <div className={css.probe}>
              <input type="range" aria-label={t('timeline.inspect')} aria-valuetext={[
                t('timeline.inspect.seconds', { time: fmt(inspected) }),
                t('unit.hp', { value: fmt(inspectedHp) }),
                phaseAtProbe && phaseName(phaseAtProbe.name),
              ].filter(Boolean).join(', ')}
                min={0} max={duration} step={0.1} value={inspected} onChange={event => setProbe(event.currentTarget.valueAsNumber)} />
              <output>{seconds(inspected)}</output>
            </div>
          </div>
          <div className={css.targetResults} role="group" aria-label={t('survival.inspected')}>
            {phaseAtProbe && <small>{t('survival.phaseNow', { name: phaseName(phaseAtProbe.name) })}</small>}
            <div><span style={{ borderColor: 'var(--teal)' }}>{t(hasHealers ? 'survival.withHealing' : 'survival.operatorHp')}</span>
              <strong>{t('unit.hp', { value: fmt(inspectedHp) })}</strong></div>
            {hasHealers && <div><span style={{ borderColor: 'var(--text-dim)', borderInlineStartStyle: 'dashed' }}>{t('survival.withoutHealing')}</span>
              <strong>{t('unit.hp', { value: fmt(hpAt(result.alone.points, inspected)) })}</strong>
              {result.alone.defeatedAt !== null && <small>{t('survival.defeatedAt', { time: fmt(result.alone.defeatedAt) })}</small>}
            </div>}
            {latestHit && <small><span style={{ borderColor: 'var(--amber)' }}>{t('survival.lastHitLabel')}</span> {t('survival.lastHit', { name: latestHit.name, time: fmt(latestHit.time), damage: fmt(latestHit.damage) })}</small>}
            {result.defenderSkill && <small><span style={{ borderColor: 'var(--teal)' }}>{t('survival.defenderSkill')}</span> {result.defenderSkill} · {windows.map(({ start, end }) => {
              if (end === null) return start === 0 ? t('survival.alwaysActive') : t('survival.fromPermanent', { start: fmt(start) });
              return end === start ? seconds(start) : range(start, end);
            }).join(', ') || t('survival.noActivation')}</small>}
          </div>
          {result.healerCycles.length > 0 && <div className={css.targetResults} role="group" aria-label={t('survival.healerPlan')}>
            <small>{t('survival.healerPlan')}</small>
            {result.healerCycles.map(({ id, name, casts }) => <small key={id}>{name} · {casts.map(cast =>
              cast.end === null ? t('survival.permanent', { start: fmt(cast.start) }) : range(cast.start, cast.end)).join(', ') || t('survival.noActivation')}</small>)}
          </div>}
        </>
      ) : <p>{missing}</p>}
    </section>
  );
}
