import { useId, useState } from 'react';
import SegmentedControl from '@/components/ui/SegmentedControl';
import OperatorGameIcon, { STAT_ICONS } from './OperatorGameIcon';
import CombatText from './CombatText';
import type { OperatorRecordTextLookups } from '@/lib/i18n/useOperatorRecordText';
import { summonStats, type Summon } from '@/lib/operators/summonStats';
import { clampInteger } from '@/lib/operators/operatorStats';
import styles from './OperatorDetails.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { OPERATOR_TEXT } from './strings';

/* The summon's numbers in the operator's own stat block (OperatorStatsPanel): the four
   primary stats with their icons and the big total, then DP, block, interval and redeploy on
   the smaller row, so the eye reads a summon the way it just read its operator. The summon's
   keys are the game's (maxHp, blockCnt, baseAttackTime …); these name our stat for each, which picks its icon and label. */
type Stat = 'hp' | 'atk' | 'def' | 'res' | 'dp' | 'block' | 'interval' | 'redeploy';
const primary: { key: string; stat: Stat }[] = [
  { key: 'maxHp', stat: 'hp' }, { key: 'atk', stat: 'atk' }, { key: 'def', stat: 'def' }, { key: 'magicResistance', stat: 'res' },
];
const secondary: { key: string; stat: Stat; seconds?: boolean }[] = [
  { key: 'cost', stat: 'dp' }, { key: 'blockCnt', stat: 'block' },
  { key: 'baseAttackTime', stat: 'interval', seconds: true }, { key: 'respawnTime', stat: 'redeploy', seconds: true },
];
const format = (value: number) => Number(value.toFixed(2)).toLocaleString('en-US', { maximumFractionDigits: 2 });

/** Parent keys this by operator so client navigation cannot carry over another summon's choice. */
export default function OperatorSummons({ summons, recordText }: {
  summons: Summon[];
  recordText: Pick<OperatorRecordTextLookups, 'lang' | 'summon' | 'translate'>;
}) {
  const id = useId();
  const text = useSiteText(OPERATOR_TEXT);
  const levelId = `${id}-level`;
  const [selected, setSelected] = useState(summons[0]?.id);
  const [elite, setElite] = useState(2);
  const [levelInput, setLevelInput] = useState('90');
  const summon = summons.find(value => value.id === selected) ?? summons[0];
  if (!summon) return null;
  const stage = Math.min(elite, summon.phases.length - 1), phase = summon.phases[stage];
  const level = clampInteger(Number(levelInput), 1, phase.maxLevel);
  const stats = summonStats(summon, stage, level);
  const official = recordText.summon(summon.id);
  const description = official?.description || recordText.translate(summon.description);
  const lang = recordText.lang ?? undefined;
  const options = summons.map(value => {
    const name = recordText.summon(value.id)?.name;
    return { value: value.id, label: <span lang={name ? lang : undefined}>{name || recordText.translate(value.name)}</span> };
  });
  return <div className="operator-summons">
    {summons.length > 1
      ? <SegmentedControl label={text('summons.summon')} options={options} value={summon.id} onChange={setSelected} />
      : <strong className="entity-title entity-title-xs" lang={official?.name ? lang : undefined}>{official?.name || recordText.translate(summon.name)}</strong>}
    {description && <p className="reading-copy" lang={official?.description ? lang : undefined}><CombatText text={description} /></p>}
    <div className={styles.buildControls}>
      <fieldset className={styles.promotion}>
        <legend>{text('summons.promotion')}</legend>
        <div className={styles.promotionOptions} role="group" aria-label={text('summons.promotion')}>
          {summon.phases.map((_, index) => (
            <button type="button" key={index} aria-pressed={index === stage} className="filter-chip" aria-label={text('statsPanel.elite', { elite: index })} title={text('statsPanel.elite', { elite: index })}
              onClick={() => { setElite(index); setLevelInput(String(level === phase.maxLevel ? summon.phases[index].maxLevel : clampInteger(level, 1, summon.phases[index].maxLevel))); }}>
              <OperatorGameIcon essential={`Elite ${index}`} label={text('statsPanel.elite', { elite: index })} />
            </button>
          ))}
        </div>
      </fieldset>
    </div>
    <div className={`${styles.controls} ${styles.controlsSingle}`}>
      <div className={styles.control}>
        <label htmlFor={levelId}>{text('statsPanel.level')}</label>
        <div className={styles.numeric}>
          <input id={levelId} type="number" min={1} max={phase.maxLevel} step="1" value={levelInput}
            onChange={event => setLevelInput(event.target.value)} onBlur={() => setLevelInput(String(level))} />
          <button type="button" className="btn-sm" aria-label={text('summons.setMax', { level: phase.maxLevel })} onClick={() => setLevelInput(String(phase.maxLevel))}>{text('statsPanel.max', { level: phase.maxLevel })}</button>
        </div>
        <input className={styles.slider} type="range" aria-label={text('summons.level')} min={1} max={phase.maxLevel} value={level}
          onChange={event => setLevelInput(event.target.value)} disabled={phase.maxLevel === 1} />
      </div>
    </div>
    <dl className={styles.primaryStats}>
      {primary.map(({ key, stat }) => (
        <div key={key} className={styles.stat}>
          <dt><OperatorGameIcon label={text(`stat.${stat}`)} src={`/stat-icons/${STAT_ICONS[stat]}.webp`} size={24} /></dt>
          <dd>
            <span className={styles.total}>{format(stats[key] ?? 0)}</span>
            <span className={styles.breakdown}><span>{text('stat.base', { value: format(stats[key] ?? 0) })}</span></span>
          </dd>
        </div>
      ))}
    </dl>
    <dl className={styles.secondaryStats}>
      {secondary.map(({ key, stat, seconds }) => (
        <div key={key}><dt><OperatorGameIcon label={text(`stat.${stat}`)} src={`/stat-icons/${STAT_ICONS[stat]}.webp`} size={24} /></dt><dd>{format(stats[key] ?? 0)}{seconds && <span> {text('stat.seconds')}</span>}</dd></div>
      ))}
    </dl>
    <p className={styles.help}>{text('summons.help')}</p>
  </div>;
}
