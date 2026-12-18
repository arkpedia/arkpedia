import GameIcon, { hasGameIcon } from './GameIcon';
import { nodeGlyph } from '../lib/media';
import GameArt from './GameArt';
import styles from './OperatorBuild.module.css';

export function PotentialIcon({ rank }: { rank: number }) {
  // The archive starts at P1. At P0 the yellow stroke previews the first unlock.
  // Geometry follows https://endfield.wiki.gg/wiki/File:Potential_0.png
  return rank ? <GameArt className={styles.potentialIcon} src={`/item-icons/endfield/potential-${rank}.webp`} alt="" width={22} height={22} />
    : <svg className={styles.potentialIcon} width="22" height="22" aria-hidden="true" viewBox="0 0 36 34">
      <path fill="var(--ef-card-faint)" fillRule="evenodd"
        d="M0 20 10 12l1-4 3 2 4-4h6l6-5-5 17q7 0 11 4H23l-4 3-1 9-5-12-4-4h3l-1-2-5 4Zm15-6v4h6l2-10Zm2 8 2 3v-3Z" />
      <path fill="var(--ef-yellow)" stroke="var(--ef-ink)" strokeWidth="1.4" paintOrder="stroke"
        d="M8 0 25 12q3 2 3 6L11 6Q9 5 8 0Z" />
    </svg>;
}

// Use the game's attribute and element art first. The remaining stats have no exported glyphs.
const paths = {
  target: 'M12 2v6m0 8v6M2 12h6m8 0h6M12 4a8 8 0 1 0 .01 0ZM11 12h2',
  burst: 'm13 3-4 6-6-3 3 7-4 4 7-1 3 6 2-6 8 1-5-5 3-7-6 4ZM12 11v3',
  charge: 'M14 2 4 14h7l-1 8 10-12h-7z',
  arts: 'M12 2 5 12l7 10 7-10ZM12 8l-3 4 3 4 3-4Z',
  clock: 'M12 6a8 8 0 1 0 .01 0ZM8 2h8m-4 0v4m0 3v5l3 1',
  nodes: nodeGlyph,
  forge: 'm4 8 6-6 4 4-6 6ZM9 7l6 6m-3 0 3-3 7 7-3 3Z',
  set: 'm12 2 10 5-10 5L2 7ZM2 12l10 5 10-5M2 17l10 5 10-5',
  stagger: 'M9 3 6 11h5l-4 10M17 3l-3 8h5l-4 10',
};

export function BuildIcon({ icon }: { icon: keyof typeof paths }) {
  return <svg data-glyph="build" aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"
    fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round"><path d={paths[icon]} /></svg>;
}

export function StatIcon({ name }: { name: string }) {
  const element = name.split(' ')[0];
  if (hasGameIcon('element', element)) return <GameIcon kind="element" value={element} />;
  if (name.includes('Treatment')) return <GameIcon kind="stat" value="HP" />;
  if (name.includes('Resistance') || name === 'Final DMG Reduction' || name === 'Shield Applied') {
    return <GameIcon kind="stat" value="DEF" />;
  }
  if (name === 'Critical Rate') return <BuildIcon icon="target" />;
  if (name === 'Critical DMG') return <BuildIcon icon="burst" />;
  if (name === 'Arts Intensity') return <BuildIcon icon="arts" />;
  if (name.includes('Stagger')) return <BuildIcon icon="stagger" />;
  if (name.includes('Cooldown')) return <BuildIcon icon="clock" />;
  if (name.includes('Ultimate')) return <BuildIcon icon="charge" />;
  return <GameIcon kind="stat" value={name.includes('DMG') ? 'ATK' : name} />;
}
