import { useState } from 'react';
import { number } from '../lib/gear';
import type { BuildSkill } from '../lib/build';
import type { SkillEffect } from '../lib/skillEffects';
import StyledSelect from '@/components/ui/StyledSelect';
import { SkillIcon } from './GameIcon';
import { StatIcon } from './BuildIcon';
import { skillLabels } from './useOperatorSections';
import styles from './BuildSkills.module.css';

const text = {
  rank: 'Rank', select: 'Choose a skill', missing: 'Rank data unavailable',
  basic: 'Basic', battle: 'Battle', combo: 'Combo', ultimate: 'Ultimate',
  damage: 'Damage', healing: 'Healing', buff: 'Effects', rankValues: 'Skill data',
  show: 'Show calculations', hide: 'Hide calculations', scales: 'Scales with',
  mode: 'Damage preview', normal: 'Normal hit', critical: 'Critical hit', average: 'Crit average',
  note: 'Estimates before enemy defenses and ally bonuses. Excludes reactions and combat triggers.',
  compare: 'vs. saved rank',
};

export type HitMode = 'normal' | 'critical' | 'average';
type Props = {
  mode: HitMode; setMode: (mode: HitMode) => void;
  skills: BuildSkill[]; ranks: number[]; active: number; select: (index: number) => void;
  baseline?: SkillEffect[]; savedRank?: number;
  update: (rank: number) => void; effects: SkillEffect[]; capture: () => void;
};

function Delta({ row, baseline }: { row: SkillEffect; baseline?: SkillEffect[] }) {
  const saved = baseline?.find(other => other.kind === row.kind && other.label === row.label);
  if (saved?.amount === undefined || row.amount === undefined) return null;
  const delta = Math.round((row.amount - saved.amount) * 100) / 100;
  return <span data-negative={delta < 0}>{delta > 0 ? '+' : ''}{number(delta)}{row.value.endsWith('%') ? '%' : ''}</span>;
}

function Output({ effects, capture, baseline, savedRank }: Pick<Props, 'effects' | 'capture' | 'baseline' | 'savedRank'>) {
  const [formulas, toggle] = useState(false);
  const raw = effects.filter(e => e.kind === 'rank');
  // Show shared inputs once, even for multi-hit attacks with seven different multipliers.
  const groups = new Map<string, { kind: Exclude<SkillEffect['kind'], 'rank'>; sources: string[]; rows: SkillEffect[] }>();
  for (const effect of effects) {
    if (effect.kind === 'rank') continue;
    const key = [effect.kind, ...effect.sources].join('|');
    const group = groups.get(key);
    if (group) group.rows.push(effect);
    else groups.set(key, { kind: effect.kind, sources: effect.sources, rows: [effect] });
  }
  return <>
    {!!groups.size && <button className="ghost btn-sm" type="button" aria-expanded={formulas}
      onClick={() => { capture(); toggle(!formulas); }}>{formulas ? text.hide : text.show}</button>}
    {baseline && !!groups.size && <small className={styles.baseline}>{text.compare} {savedRank}</small>}
    {!!groups.size && <div aria-live="polite" className={styles.results} data-compare={!!baseline}>
      {[...groups].map(([key, { kind, sources, rows }]) => <section className={styles.group} key={key}>
        <div className={styles.heading}>
          <h3 className="section-title">{text[kind]}</h3>
          {!!sources.length && <div className={styles.inputs}>{text.scales}
            {sources.map(name => <span key={name}><StatIcon name={name} />{name}</span>)}
          </div>}
        </div>
        <dl>
          {rows.map(({ label, value, formula }, index) => <div key={index}>
            <dt>{label}{formulas && <small>{formula}</small>}</dt>
            <dd><b>{value}</b>{baseline && <Delta row={rows[index]} baseline={baseline} />}</dd>
          </div>)}
        </dl>
      </section>)}
    </div>}
    {!!groups.size && <small className={styles.scope}>{text.note}</small>}
    {!!raw.length && <details open={!groups.size || undefined}>
      <summary onClick={capture}>{text.rankValues}</summary>
      <dl>{raw.map(({ label, value }, index) => <div key={index}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </details>}
  </>;
}

export default function BuildSkills({ skills, ranks, active, select, update, capture, effects, mode, setMode, baseline, savedRank }: Props) {
  const skill = skills[active];
  if (!skill) return <p>{text.missing}</p>;
  const count = skill.ranks.length;
  return <div className={styles.skills}>
    <div role="group" aria-label={text.select} className={styles.choices}>
      {skills.map(({ id, kind, ranks: options, icon }, index) => <button type="button"
        key={id} className="btn-bare pick-card" aria-pressed={active === index}
        aria-label={skillLabels[kind] + (options.length ? ' · ' + text.rank + ' ' + ranks[index] : '')}
        onClick={() => { capture(); select(index); }}>
        {icon && <SkillIcon id={id} />}
        <span>{text[kind]}<small>{options.length ? text.rank + ' ' + ranks[index] : '—'}</small></span>
      </button>)}
    </div>
    <div className={styles.slider}>
      <div className={styles.heading}>
        <h2 className="entity-title entity-title-sm entity-title-name">{skill.name}</h2>
        {effects.some(effect => effect.kind === 'damage') && <StyledSelect className={styles.mode}
          label={text.mode} value={mode} onChange={value => { capture(); setMode(value as HitMode); }}
          options={(['normal', 'critical', 'average'] as const).map(value => ({ value, label: text[value] }))} />}
      </div>
      {count > 1 && <label>{text.rank}
        <input type="range" min="1" max={count} step="1" value={ranks[active]}
          aria-label={skillLabels[skill.kind] + ' rank'} onChange={e => update(e.currentTarget.valueAsNumber)} />
        <b>{ranks[active]} / {count}</b>
      </label>}
    </div>
    {effects.length ? <Output baseline={baseline} savedRank={savedRank} key={skill.id} effects={effects} capture={capture} /> : <p>{text.missing}</p>}
  </div>;
}
