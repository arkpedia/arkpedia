import type { StageLayout } from '@/lib/minigames/stageGuesser';
import { stageTileMark, tileStyle } from '@/lib/stages/stageTiles';
import common from '@/styles/games/minigames.module.css';
import styles from '@/styles/games/stage-guesser.module.css';
import XButton from '@/components/ui/XButton';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { GAMES_TEXT } from './strings';

export default function StageTileLegend({ layout, selected, onSelect }: {
  layout: StageLayout; selected: number | null; onSelect: (index: number | null) => void;
}) {
  const text = useSiteText(GAMES_TEXT);
  const tile = selected === null ? null : layout.tileLegend[selected];
  const used = new Set(layout.tileGrid.flat());
  const entries = layout.tileLegend.map((entry, index) => ({ entry, index })).filter(({ index }) => used.has(index));
  return <div className={styles.tileGuide}>
    <p>{text('stage.tile.help')}</p>
    {tile && <section className={styles.tileInfo} aria-label={text('stage.tile.selected')} aria-live="polite">
      <div><h3 className="entity-title entity-title-xs">{tile.name}</h3><XButton label={text('stage.tile.close')} onClick={() => onSelect(null)} /></div>
      <p>{tile.description}</p>
      <p>{text('stage.tile.facts', { height: text(tile.height === 'high' ? 'stage.tile.high' : 'stage.tile.ground'), deploy: text(tile.deployable === 'all' ? 'stage.tile.deployAll' : tile.deployable === 'melee' ? 'stage.tile.deployMelee' : tile.deployable === 'ranged' ? 'stage.tile.deployRanged' : 'stage.tile.deployNone'), walk: text(tile.walkable ? 'stage.tile.walkable' : 'stage.tile.notWalkable') })}</p>
    </section>}
    <details className={common.disclosure}>
      <summary>{text('stage.tile.legend')} <span>{text('stage.tile.types', { count: entries.length })}</span></summary>
      <div className={styles.tileTypes}>
        {entries.map(({ entry, index }) => {
          const appearance = tileStyle({ k: entry.key, high: entry.height === 'high', build: entry.deployable, walk: entry.walkable, fly: entry.flyable });
          return <button key={index} type="button" className={`btn-bare pick-card ${styles.tileType}`} aria-pressed={selected === index} onClick={() => onSelect(selected === index ? null : index)}>
            <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
              <rect x="1" y="1" width="30" height="30" rx="2" fill={appearance.fill} stroke={appearance.stroke || 'var(--text-faint)'} />
              {appearance.mark && <path d={stageTileMark(appearance.mark, 0, 0, 32)} fill="none" stroke="var(--text-dim)" strokeWidth="1.6" />}
              {appearance.box && <rect x="8" y="8" width="16" height="16" fill="none" stroke={appearance.box} strokeWidth="2" />}
            </svg>
            <span>{entry.name}<small>{text(entry.height === 'high' ? 'stage.tile.high' : 'stage.tile.ground')}</small></span>
          </button>;
        })}
      </div>
    </details>
  </div>;
}
