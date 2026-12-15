import styles from './Operators.module.css';

// Game glyphs follow the ink of their control. Missing icons leave the label intact.
const icons = new Set(process.env.NEXT_PUBLIC_ENDFIELD_ICONS?.split(','));
const skills = new Set(process.env.NEXT_PUBLIC_ENDFIELD_SKILLS?.split(','));
export const hasEmblem = icons.has('brand-endfield.webp');

type Icon = 'profession' | 'element' | 'weapon' | 'stat' | 'skill' | 'nav' | 'brand';

function iconFile(kind: Icon, value: string) {
  return kind === 'skill' ? `${value}.webp` : `${kind}-${value.toLowerCase().replace(/[^a-z]/g, '')}.webp`;
}

/** Whether GameIcon draws anything for this value, so a caller can leave out a frame
 *  (a dark plate, a chip) that would otherwise hold no glyph. */
export function hasGameIcon(kind: Icon, value: string) {
  return (kind === 'skill' ? skills : icons).has(iconFile(kind, value));
}

export default function GameIcon({ kind, value }: { kind: Icon; value: string }) {
  if (!hasGameIcon(kind, value)) return null;
  const icon = `url("/endfield/${kind === 'skill' ? 'skill' : 'icon'}/${iconFile(kind, value)}")`;
  return <span aria-hidden="true" data-glyph={kind} className={styles.icon} style={{ maskImage: icon, WebkitMaskImage: icon }} />;
}
