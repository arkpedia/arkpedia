import styles from './Operators.module.css';

// Game glyphs follow the ink of their control. Missing icons leave the label intact.
const icons = new Set(process.env.NEXT_PUBLIC_ENDFIELD_ICONS?.split(','));
const skills = new Set(process.env.NEXT_PUBLIC_ENDFIELD_SKILLS?.split(','));
export const hasEmblem = icons.has('brand-endfield.webp');

type Icon = 'profession' | 'element' | 'weapon' | 'stat' | 'skill' | 'nav' | 'brand';

export default function GameIcon({ kind, value }: { kind: Icon; value: string }) {
  const skill = kind === 'skill';
  const file = skill ? `${value}.webp` : `${kind}-${value.toLowerCase().replace(/[^a-z]/g, '')}.webp`;
  if (!(skill ? skills : icons).has(file)) return null;
  const icon = `url("/endfield/${skill ? 'skill' : 'icon'}/${file}")`;
  return <span aria-hidden="true" data-glyph={kind} className={styles.icon} style={{ maskImage: icon, WebkitMaskImage: icon }} />;
}
