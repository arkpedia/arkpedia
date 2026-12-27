import { useId, useState, type CSSProperties } from 'react';
import OperatorGameIcon, { STAT_ICONS } from './OperatorGameIcon';
import { applyModuleStatBonuses, clampInteger, getBaseStats, getTrustBonus, OperatorStats, parseModuleStatBonuses, StatKey } from '@/lib/operators/operatorStats';
import type { OperatorModule } from '@/lib/operators/operatorTypes';
import styles from './OperatorDetails.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';
import { useFresh } from '@/lib/ui/useFresh';

const primary = ['hp', 'atk', 'def', 'res'] as const;
/** The row of smaller stats; the times are in seconds. */
const secondary: { key: StatKey; seconds?: boolean }[] = [
  { key: 'dp' }, { key: 'block' }, { key: 'interval', seconds: true }, { key: 'redeploy', seconds: true },
];
const format = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 3 });

/** Parent keys this by operator so client navigation cannot carry over an invalid elite/level. */
export default function OperatorStatsPanel({ stats, modules = [], hidden, temporary }: { temporary?: boolean; stats: OperatorStats; modules?: OperatorModule[]; hidden?: boolean }) {
  const id = useId();
  const text = useSiteText(OPERATOR_TEXT);
  const levelId = `${id}-level`, trustId = `${id}-trust`, helpId = `${id}-trust-help`;
  const upgradeModules = modules.filter(module => module.type === 'Upgrade' && module.stages.length > 0);
  const [phaseIndex, setPhaseIndex] = useState(stats.phases.length - 1);
  const [moduleIndex, setModuleIndex] = useState<number | null>(null);
  const [moduleStageIndex, setModuleStageIndex] = useState(0);
  const phase = stats.phases[phaseIndex];
  const [levelInput, setLevelInput] = useState(String(phase.maxLevel));
  const [trustInput, setTrustInput] = useState('100');
  const level = clampInteger(Number(levelInput), phase.minLevel, phase.maxLevel);
  const trust = clampInteger(Number(trustInput), 0, 200);
  const base = getBaseStats(phase, level);
  const bonus = getTrustBonus(stats, trust);
  const activeModule = moduleIndex === null ? null : upgradeModules[moduleIndex];
  const activeModuleStage = activeModule?.stages[moduleStageIndex] ?? null;
  const moduleBonuses = parseModuleStatBonuses(activeModuleStage?.attributesIncreased);
  const moduleAdjusted = applyModuleStatBonuses(base, moduleBonuses);
  const maxPhaseIndex = stats.phases.length - 1;
  /* A press (an Elite, a module or its level, MAX) re-reads the values it changed; a slider
     or a typed number does not, so what is under the hand just tracks it (motion.css). */
  const [stepped, setStepped] = useState(false);
  const step = () => setStepped(true);
  const drag = () => setStepped(false);
  const primaryRows = primary.map(key => ({ key, total: moduleAdjusted[key] + (key === 'res' ? 0 : bonus[key]), base: base[key],
    trust: key !== 'res' && stats.trust[key] !== 0 ? bonus[key] : 0, module: moduleBonuses[key] ?? 0 }));
  const secondaryCells = secondary.map(({ key, seconds }) => ({ key, value: moduleAdjusted[key], seconds }));
  const fresh = useFresh(Object.fromEntries([
    ...primaryRows.flatMap(row => [[`${row.key}.total`, row.total], [`${row.key}.base`, row.base], [`${row.key}.trust`, row.trust], [`${row.key}.module`, row.module]]),
    ...secondaryCells.map(cell => [cell.key, cell.value]),
  ]), stepped);

  const moduleLabel = (module: OperatorModule, index: number) => {
    const code = module.name?.match(/^([^:]+):/)?.[1]?.trim();
    return code || module.badgeText || text('modules.fallback', { number: index + 1 });
  };

  const moduleShortLabel = (module: OperatorModule, index: number) => {
    const suffix = moduleLabel(module, index).split('-').pop()?.trim() || moduleLabel(module, index);
    const symbols: Record<string, string> = { alpha: 'α', beta: 'β', gamma: 'γ', delta: 'Δ' };
    return symbols[suffix.toLowerCase()] || suffix;
  };

  return (
    <section className={styles.stats} aria-label={text('statsPanel.title')} hidden={hidden}>
      <h2>{text('section.stats')}</h2>
      <div className={styles.buildControls}>
        <fieldset className={styles.promotion}>
          <legend>{text('statsPanel.promotion')}</legend>
          <div className={styles.promotionOptions}>
            {stats.phases.map((item, index) => (
              <button type="button" key={item.elite} aria-pressed={index === phaseIndex}
                className="filter-chip" aria-label={text('statsPanel.elite', { elite: item.elite })} title={text('statsPanel.elite', { elite: item.elite })}
                onClick={() => {
                  step();
                  setPhaseIndex(index);
                  if (index !== maxPhaseIndex) setModuleIndex(null);
                  setLevelInput(String(level === phase.maxLevel ? item.maxLevel : clampInteger(level, item.minLevel, item.maxLevel)));
                }}>
                <OperatorGameIcon essential={`Elite ${item.elite}`} label={text('statsPanel.elite', { elite: item.elite })} />
              </button>
            ))}
          </div>
        </fieldset>

        {upgradeModules.length > 0 && (
          <fieldset className={styles.moduleControls}>
            <legend>{text('statsPanel.module')}</legend>
            <div className={styles.moduleRow}>
              <div className={styles.moduleOptions} role="group" aria-label={text('statsPanel.module')}>
                {upgradeModules.map((module, index) => (
                  <button type="button" key={module.name ?? index} className="filter-chip"
                    aria-pressed={moduleIndex === index} disabled={phaseIndex !== maxPhaseIndex}
                    aria-label={moduleLabel(module, index)}
                    title={phaseIndex === maxPhaseIndex
                      ? moduleIndex === index ? text('statsPanel.disableHint', { module: module.name ?? moduleLabel(module, index) }) : module.name ?? moduleLabel(module, index)
                      : text('statsPanel.needsFinal')}
                    onClick={() => {
                      step();
                      if (moduleIndex === index) setModuleIndex(null);
                      else {
                        setModuleIndex(index);
                        setModuleStageIndex(0);
                      }
                    }}>
                    {moduleShortLabel(module, index)}
                  </button>
                ))}
              </div>
              {activeModule && (
                <div className={styles.moduleLevels} role="group" aria-label={text('statsPanel.moduleLevel', { module: activeModule.name ?? text('statsPanel.module') })}>
                  <span>{text('statsPanel.level')}</span>
                  {activeModule.stages.map((stage, index) => (
                    <button type="button" key={stage.stage ?? index} className="filter-chip"
                      aria-pressed={moduleStageIndex === index} onClick={() => { step(); setModuleStageIndex(index); }}>{index + 1}</button>
                  ))}
                </div>
              )}
            </div>
          </fieldset>
        )}
      </div>

      <div className={`${styles.controls}${temporary ? ` ${styles.controlsSingle}` : ''}`}>
        <div className={styles.control}>
          <label htmlFor={levelId}>{text('statsPanel.level')}</label>
          <div className={styles.numeric}>
            <input id={levelId} type="number" min={phase.minLevel} max={phase.maxLevel} step="1"
              value={levelInput} onChange={event => { drag(); setLevelInput(event.target.value); }}
              onBlur={() => setLevelInput(String(level))} />
            <button type="button" className="btn-sm" aria-label={text('statsPanel.setMax', { level: phase.maxLevel })} onClick={() => { step(); setLevelInput(String(phase.maxLevel)); }}>{text('statsPanel.max', { level: phase.maxLevel })}</button>
          </div>
          <input className={styles.slider} type="range" aria-label={text('statsPanel.levelSlider')} min={phase.minLevel} max={phase.maxLevel}
            value={level} onChange={event => { drag(); setLevelInput(event.target.value); }} disabled={phase.minLevel === phase.maxLevel} />
        </div>
        {!temporary && <div className={styles.control}>
          <label htmlFor={trustId}>{text('statsPanel.trust')}</label>
          <div className={styles.numeric}>
            <input id={trustId} type="number" min="0" max="200" step="1" aria-describedby={helpId}
              value={trustInput} onChange={event => { drag(); setTrustInput(event.target.value); }}
              onBlur={() => setTrustInput(String(trust))} />
            <span>%</span>
          </div>
          <input className={styles.slider} type="range" aria-label={text('statsPanel.trustSlider')} min="0" max="200"
            value={trust} onChange={event => { drag(); setTrustInput(event.target.value); }} aria-describedby={helpId} />
        </div>}
      </div>
      {!temporary && <span id={helpId} className="visually-hidden">{text('statsPanel.trustHelp')}</span>}

      <StatReadout primary={primaryRows} secondary={secondaryCells} fresh={fresh} />
      <p className={styles.help}>{temporary ? text('temporary.base') : activeModuleStage ? text('statsPanel.withModule', { module: moduleLabel(activeModule!, moduleIndex!), stage: moduleStageIndex + 1 }) : text('statsPanel.baseTrust')}</p>
    </section>
  );
}

/** The stat block itself: HP, ATK, DEF and RES large with what makes each up (base, trust, a
 *  module), then DP, block, interval and redeploy in a row. The operator page's build controls
 *  feed it, and the operator quick preview (OperatorPreview) shows the same block. */
export function StatReadout({ primary: rows, secondary: cells, fresh }: {
  primary: { key: 'hp' | 'atk' | 'def' | 'res'; total: number; base: number; trust: number; module?: number }[];
  secondary: { key: StatKey; value: number; seconds?: boolean }[];
  /** The operator page's panel only: which values its last press changed (lib/ui/useFresh). */
  fresh?: ReturnType<typeof useFresh>;
}) {
  const text = useSiteText(OPERATOR_TEXT);
  // A changed value re-reads in reading order, 25ms apart (--i, capped in motion.css).
  const tick = (key: string) => {
    const mark = fresh?.mark(key);
    return mark ? { 'data-fresh-value': mark, style: { '--i': fresh!.order(key) } as CSSProperties } : {};
  };
  return <>
    <dl className={styles.primaryStats}>
      {rows.map(({ key, total, base, trust, module = 0 }) => (
        <div key={key} className={styles.stat}>
          <dt><OperatorGameIcon label={text(`stat.${key}`)} src={`/stat-icons/${STAT_ICONS[key]}.webp`} size={24} /></dt>
          <dd>
            <span className={styles.total} {...tick(`${key}.total`)}>{format(total)}</span>
            <span className={styles.breakdown}>
              <span {...tick(`${key}.base`)}>{text('stat.base', { value: format(base) })}</span>
              {trust !== 0 && <span className={styles.trustBonus} {...tick(`${key}.trust`)}>{text('stat.trust', { value: format(trust) })}</span>}
              {module !== 0 && <span className={styles.moduleBonus} data-stat-bonus={fresh ? '' : undefined} {...tick(`${key}.module`)}>{text(module > 0 ? 'stat.moduleUp' : 'stat.moduleDown', { value: format(Math.abs(module)) })}</span>}
            </span>
          </dd>
        </div>
      ))}
    </dl>
    <dl className={styles.secondaryStats}>
      {cells.map(({ key, value, seconds }) => (
        <div key={key}><dt><OperatorGameIcon label={text(`stat.${key}`)} src={`/stat-icons/${STAT_ICONS[key]}.webp`} size={24} /></dt><dd {...tick(key)}>{format(value)}{seconds && <span> {text('stat.seconds')}</span>}</dd></div>
      ))}
    </dl>
  </>;
}
