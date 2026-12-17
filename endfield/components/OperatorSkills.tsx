import { useState } from 'react';
import { SKILL_KINDS } from '@/lib/tier-list/endfieldPreview';
import { renderGameText } from '@/components/ui/HighlightedText';
import page from '@/components/operators/OperatorPage.module.css';
import type { Operator } from '../lib/operators';
import type { OperatorRecord, Rank } from '../lib/records';
import { skillLabels } from './useOperatorSections';
import { SkillIcon } from './GameIcon';
import styles from './Operator.module.css';

type Skill = Operator['details']['skills'][number];

function Ability({ skill, ranks, icon }: { skill: Skill; ranks: Rank[]; icon: boolean }) {
  const [level, setLevel] = useState(skill.level);
  /* The rank shown before the reader's last move (null until they move it). The values it
     changed tick (data-ef-tick, styles/core/motion.css); a tile is keyed by its value, so
     only a changed one remounts and plays, and nothing plays on first paint. */
  const [previous, setPrevious] = useState<number | null>(null);
  const rank = ranks.find(item => item.level === level);
  const before = previous === null ? null : ranks.find(item => item.level === previous);
  const label = skillLabels[skill.kind];
  return <article id={`operator-${skill.kind}`} data-skill={skill.kind} tabIndex={-1} aria-label={label} className={styles.ability}>
    <div className={styles.skillTitle}>
      {icon && <SkillIcon id={skill.id} />}
      <div>
        <span className="hint">{label}</span>
        <h3 className={`entity-title entity-title-sm entity-title-name ${page.selectedSkill}`}>{skill.name}</h3>
      </div>
      {!ranks.length && <span className="label-tag">Rank {skill.level}</span>}
    </div>
    {ranks.length > 1 && <div className={page.skillLevelControl}>
      <label htmlFor={`rank-${skill.kind}`}>Rank</label>
      <span key={level} className={page.skillLevelValue} aria-hidden="true" data-ef-rank-readout
        data-ef-tick={previous !== null || undefined}>{level} / {ranks.length}</span>
      <input id={`rank-${skill.kind}`} type="range" min={1} max={ranks.length} step={1}
        aria-label={`${label} rank`} value={level} onChange={event => {
          setPrevious(level);
          setLevel(Number(event.target.value));
        }} />
    </div>}
    <div className="op-skill-step-detail">
      <p>{renderGameText(rank?.description || ranks[0]?.description || skill.description)}</p>
      {!!rank?.stats.length && <dl className={`${page.skillMetrics} ${styles.metrics}`}>
        {rank.stats.map(({ name, value }, i) => <div key={`${name}-${i}-${value}`} data-ef-metric
          data-ef-tick={(before && before.stats[i]?.value !== value) || undefined}><dt>{name}</dt><dd>{value}</dd></div>)}
      </dl>}
    </div>
  </article>;
}

export default function OperatorSkills({ operator, record, icons }: { operator: Operator; record: OperatorRecord | null; icons: string[] }) {
  return <>
    <h2>Skills</h2>
    {SKILL_KINDS.map(kind => {
      const skill = operator.details.skills.find(value => value.kind === kind)!;
      return <Ability key={skill.id} skill={skill} ranks={record?.skillRanks[skill.id] ?? []} icon={icons.includes(skill.id)} />;
    })}
  </>;
}

export function Traits({ items }: { items: OperatorRecord['talents'] | OperatorRecord['potentials'] }) {
  return <div className={styles.traits}>
    {items.map((item, index) => <div className="op-skill-step-detail" key={index}>
      <div className={styles.traitTitle}>
        <h3 className={`entity-title entity-title-sm entity-title-name ${page.selectedSkill}`}>
          {item.name === '???' ? 'Not revealed' : item.name}
        </h3>
        <span className="label-tag">{'unlock' in item ? item.unlock || `Level ${item.level}` : `Potential ${item.level}`}</span>
      </div>
      {item.description !== '???' && <p>{renderGameText(item.description)}</p>}
    </div>)}
  </div>;
}
