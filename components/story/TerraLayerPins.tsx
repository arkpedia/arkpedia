import { TERRA_LANDMARKS } from '@/lib/story/terraAtlas';
import type { LayerMark } from '@/lib/story/terraLayers';
import styles from './TerraLayerPins.module.css';

export type { LayerMark };
type Glyph = 'read' | 'partial' | 'bookmark' | 'character' | 'type';

// Distinct silhouettes keep the story key usable without colour.
const types = {
  main: 'M8 1 15 8 8 15 1 8Z',
  side: 'M2 2H14V14H2Z',
  intermezzi: 'M8 1 15 14H1Z',
  vignette: 'M8 1 10 6 15 8 10 10 8 15 6 10 1 8 6 6Z',
  manga: 'M1 2H7V14H1ZM9 2H15V14H9Z',
  other: 'M14 8a6 6 0 1 1-12 0 6 6 0 1 1 12 0',
  mixed: 'M8 1 15 5 8 9 1 5ZM1 9 2 7.5 8 11 14 7.5 15 9 8 13ZM1 12 2 10.5 8 14 14 10.5 15 12 8 16Z',
};

export function TerraLayerGlyph({ kind, type }: { kind: Glyph; type?: LayerMark['type'] }) {
  return <svg aria-hidden="true" className={styles.glyph} data-layer-glyph={kind} data-layer-type={type}
    width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
    {kind === 'read' && <path d="M2 8 6 12 14 4" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinejoin="round" />}
    {kind === 'partial' && <>
      <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.6" />
      <path d="M8 2a6 6 0 0 1 0 12Z" />
    </>}
    {kind === 'bookmark' && <path d="M3 1H13V15L8 11 3 15Z" />}
    {kind === 'character' && <><circle cx="8" cy="4.5" r="3.5" /><path d="M1.5 15a6.5 6 0 0 1 13 0Z" /></>}
    {kind === 'type' && <path d={types[type ?? 'main']} />}
  </svg>;
}

function visible(mark?: LayerMark): mark is LayerMark {
  return !!(mark?.progress || mark?.bookmark || mark?.character || mark?.type);
}

export function TerraLayerBadge({ mark }: { mark?: LayerMark }) {
  if (!visible(mark)) return null;
  return <i aria-hidden="true" data-layer-badge="" data-character={mark.character || undefined} className={styles.badge}>
    {mark.progress && <TerraLayerGlyph kind={mark.progress} />}
    {mark.bookmark && <TerraLayerGlyph kind="bookmark" />}
    {mark.character && <TerraLayerGlyph kind="character" />}
    {mark.type && <TerraLayerGlyph kind="type" type={mark.type} />}
  </i>;
}

interface Props {
  marks: ReadonlyMap<string, LayerMark>;
  ready: readonly string[];
  scale: number;
}

// Regional zoom replaces the country summaries. Use the same visible,
// decoded models as TerraLocal, and keep symbols inside their footprints.
export function TerraLayerPins({ marks, ready, scale }: Props) {
  if (!marks.size) return null;
  const inverse = `calc(var(--label-scale, 1) / ${scale})`;
  return <div className={styles.sites} aria-hidden="true">
    {ready.map(key => {
      const mark = marks.get(key);
      if (!visible(mark)) return null;
      const { focus, bounds, outline } = TERRA_LANDMARKS[key];
      const base = (focus.y + bounds[3]) / 2;
      return <div key={key} data-layer-site={key} className={styles.site}>
        {mark.character && <svg className={styles.base}
          style={{ transform: `translate(${bounds[0] - 2}px,${focus.y}px)`, strokeWidth: `calc(2px * ${inverse})` }}
          width={bounds[2] - bounds[0] + 4} height={bounds[3] - focus.y + 2}>
          <polygon fill="none" strokeLinejoin="round"
            points={outline.map(([x, y]) => `${x - bounds[0] + 2},${y - focus.y}`).join(' ')} />
        </svg>}
        <div style={{ transform: `translate(${focus.x}px,${base}px) scale(${inverse})` }}>
          <TerraLayerBadge mark={mark} />
        </div>
      </div>;
    })}
  </div>;
}
