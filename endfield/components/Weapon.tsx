import { ContentImg } from '@/components/content/ContentImage';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import { formatStat } from '../lib/operators';
import type { Weapon } from '../lib/reference';
import GameIcon, { hasGameIcon } from './GameIcon';
import styles from './Operators.module.css';

/** A weapon tile's content: the /weapons list's link and the weapon picker's. */
export function WeaponTile({ weapon }: { weapon: Weapon }) {
  return <>
    <div className={`avatar tier-${weapon.rarity} ${styles.equipment}`}>
      <ContentImg alreadyPinned src={weapon.image} alt="" width={200} height={200} />
      {/* The weapon type's mark, as the operators' class mark (roster.css). */}
      {hasGameIcon('weapon', weapon.type) && <span className="roster-class-mark" aria-hidden="true">
        <GameIcon kind="weapon" value={weapon.type} />
        <span className="roster-class-mark-label">{weapon.type}</span>
      </span>}
    </div>
    <p className={`op-name ${styles.title}`}>{weapon.name}</p>
    <p className="hint roster-class-branch"><Rarity n={rarityLevel(weapon.rarity)} />
      <span className={styles.fact}><GameIcon kind="weapon" value={weapon.type} />{weapon.type}</span>
    </p>
    <p className="hint">Max ATK {formatStat(weapon.maxAtk)}</p>
  </>;
}

/** Its type and attack, in the weapon's dialog and beside its operators. */
export function WeaponStats({ weapon }: { weapon: Weapon }) {
  return <>
    <span className={styles.fact}><GameIcon kind="weapon" value={weapon.type} />{weapon.type}</span>
    <dl className={styles.attack}>
      <div><dt>ATK · Lv 1</dt><dd>{formatStat(weapon.baseAtk)}</dd></div>
      <div><dt>ATK · Lv {weapon.maxLevel}</dt><dd>{formatStat(weapon.maxAtk)}</dd></div>
    </dl>
  </>;
}

export function WeaponSkills({ weapon }: { weapon: Weapon }) {
  return <>
    <h3>Skills · Rank 1</h3>
    {weapon.skills.map((skill, i) => <section key={i} className={styles.effect}>
      <h3 className="entity-title entity-title-xs entity-title-name">{skill.name}</h3>
      <p>{skill.description}</p>
    </section>)}
    {weapon.description && <p className={styles.description}>{weapon.description}</p>}
  </>;
}
