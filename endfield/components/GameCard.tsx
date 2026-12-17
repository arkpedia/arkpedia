import type { ReactNode } from 'react';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import GameIcon, { hasGameIcon } from './GameIcon';
import styles from './GameCard.module.css';

/** Where a name too long for a small card breaks, with a hyphen. */
const breakable = (name: string) => name.replace(/(?<=Pogra|Laeva|Snow|Tang|Endmini|Avy|Purr)(?=nichnik|tain|shine|tang|strator|wenna|chena)/g, '\u00AD');

/**
 * An operator or a weapon as the game's own lists draw one: the picture on plain ground, the
 * class or weapon type on a dark square in its corner, and a band with the element and
 * the name over a bar in the rarity's colour. The class opens to its word while the pointer or the
 * keyboard is on the card; the element stays its icon, clear of the name. A screen reader has both. It is spans
 * throughout and goes inside the card's link. `fact` is a weapon's attack, where an operator has
 * its element. `children` is the picture.
 */
export default function GameCard({ name, rarity, kind, word, element, fact, shape = 'roster', children }: {
  name: string; rarity: number;
  /** The corner's glyph: an operator's class, or a weapon's type. */
  kind: 'profession' | 'weapon'; word: string;
  element?: string; fact?: string;
  /** `roster` and `weapon` have the game's proportions; `fill` takes its tile's. */
  shape?: 'roster' | 'weapon' | 'fill';
  children: ReactNode;
}) {
  return <span className={styles.card} data-ef-card="" data-rarity={rarity} data-shape={shape}>
    <span className={styles.face}>
      <span className={styles.art} data-ef-card-art="">{children}</span>
      <span className={styles.band}>
        <span className={`op-name ${styles.name}`}>{breakable(name)}</span>
        <Rarity n={rarityLevel(rarity)} className="visually-hidden" />
        {element && <span className={styles.element} data-element={element.toLowerCase()}>
          {hasGameIcon('element', element) && <GameIcon kind="element" value={element} />}
          <span className="visually-hidden">{element}</span>
        </span>}
      </span>
      {fact && <span className={`${styles.word} ${styles.fact}`} data-ef-card-word="">{fact}</span>}
      <span className={styles.mark}>
        {hasGameIcon(kind, word) && <GameIcon kind={kind} value={word} />}
        <span className={styles.word} data-ef-card-word="">{word}</span>
      </span>
    </span>
  </span>;
}
