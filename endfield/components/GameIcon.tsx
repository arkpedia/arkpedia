import { useGameArt } from './GameArt';
import { cssUrl } from '@/lib/content/urls';
import styles from './Operators.module.css';

// Game glyphs follow the ink of their control. Missing icons leave the label intact.
const icons = new Set(process.env.NEXT_PUBLIC_ENDFIELD_ICONS?.split(','));
export const hasEmblem = icons.has('brand-endfield.webp');

type Icon = 'profession' | 'element' | 'weapon' | 'stat' | 'nav' | 'brand';

const iconFile = (kind: Icon, value: string) => `${kind}-${value.toLowerCase().replace(/[^a-z]/g, '')}.webp`;

/** Whether GameIcon draws anything for this value, so a caller can leave out a frame
 *  (a dark plate, a chip) that would otherwise hold no glyph. */
export function hasGameIcon(kind: Icon, value: string) {
  return icons.has(iconFile(kind, value));
}

function Glyph({ kind, path }: { kind: string; path: string }) {
  const icon = cssUrl(useGameArt()(path));
  return <span aria-hidden="true" data-glyph={kind} className={styles.icon} style={{ maskImage: icon, WebkitMaskImage: icon }} />;
}

export default function GameIcon({ kind, value }: { kind: Icon; value: string }) {
  if (process.env.NODE_ENV === 'development' && kind === 'stat' && value === 'DEF' && !hasGameIcon(kind, value)) {
    return <Glyph kind={kind} path="/.cache/endfield/icon/stat-def.webp" />;
  }
  return hasGameIcon(kind, value) ? <Glyph kind={kind} path={`/endfield/icon/${iconFile(kind, value)}`} /> : null;
}

/** A skill's own icon. The operator's page says which are published (lib/pageData.ts). */
export function SkillIcon({ id }: { id: string }) {
  return <Glyph kind="skill" path={`/endfield/skill/${id}.webp`} />;
}
