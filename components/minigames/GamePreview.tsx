import type { CSSProperties } from 'react';
import { GAMES_TEXT } from '@/components/minigames/strings';
import { useSiteText } from '@/lib/i18n/useSiteText';
import type { GAMES } from '@/lib/minigames/catalogue';
import { CLIP_SECONDS } from '@/lib/music-guesser/game';
import styles from '@/styles/games/games.module.css';

/**
 * A small drawing of each game on its Games hub card, made of the game's own parts rather
 * than an icon: the unknown operator's frame and its clues, the clip and its lengths, the
 * five colours, a tile map, the recruitment tags. All decoration (aria-hidden): the card's
 * name and description say what the game is.
 *
 * Still by default. Under the pointer (or on keyboard focus) each one plays a beat of its
 * game -- a clue is uncovered, the clip runs, the swatches fan out, the path lights up, the
 * tags are dealt -- in motion.css ("Games hub"), on the data-game-preview hooks, so reduced
 * motion keeps the still drawing.
 */

/** The game's own recruitment tags (the game's words, a record: not translated). */
const TAGS = ['Top Operator', 'Shift', 'Melee'] as const;

/** A 7x4 tile map: g ground, h high ground, w wall, r red box (enemies), b blue box
 *  (the objective). The path the enemies walk is marked separately, in order. */
const MAP = [
  'wwhhwww',
  'rggggwb',
  'whhgggg',
  'wwwhhww',
] as const;
const PATH = [[1, 0], [1, 1], [1, 2], [1, 3], [2, 3], [2, 4], [2, 5], [2, 6], [1, 6]] as const;

export default function GamePreview({ game }: { game: (typeof GAMES)[number]['id'] }) {
  const text = useSiteText(GAMES_TEXT);
  if (game === 'operator') {
    return <div className={styles.preview} data-game-preview="operator" aria-hidden="true">
      <svg className={`${styles.frame} lift-ink`} viewBox="0 0 80 96" fill="none">
        <path d="M5 18V5h13M62 5h13v13M5 78v13h13M62 91h13V78" stroke="currentColor" strokeWidth="2" data-frame />
        <circle cx="40" cy="36" r="14" fill="currentColor" opacity=".16" />
        <path d="M14 80c0-18 10-29 26-29s26 11 26 29" fill="currentColor" opacity=".16" />
        <text x="40" y="44" textAnchor="middle" fill="currentColor" fontSize="22" fontWeight="700">?</text>
      </svg>
      <ul className={styles.clues}>
        {(['class', 'faction', 'illustrator'] as const).map((hint) => <li key={hint}><span>{text(`hint.${hint}`)}</span><i data-redaction /></li>)}
      </ul>
    </div>;
  }
  if (game === 'music') {
    return <div className={`${styles.preview} ${styles.previewMusic}`} data-game-preview="music" aria-hidden="true">
      <div className={styles.wave}>{Array.from({ length: 28 }, (_, i) => <span key={i} style={{ '--bar': `${(0.25 + Math.abs(Math.sin(i * 1.7) * 0.75)).toFixed(4)}` } as CSSProperties} />)}</div>
      <div className={styles.clip}><span data-playhead /></div>
      <div className={styles.lengths}>{CLIP_SECONDS.slice(0, 4).map((seconds, i) => <span key={seconds} data-on={i === 0 || undefined}>{text('hub.seconds', { seconds })}</span>)}</div>
    </div>;
  }
  if (game === 'palette') {
    return <div className={`${styles.preview} ${styles.previewPalette}`} data-game-preview="palette" aria-hidden="true">
      {['var(--rarity-6)', 'var(--teal)', 'var(--amber)', 'var(--danger)', 'var(--text-bright)'].map((color, i) => <span key={i} style={{ '--swatch': color, '--i': i } as CSSProperties} />)}
    </div>;
  }
  if (game === 'stage') {
    const onPath = new Map(PATH.map(([row, col], step) => [`${row}:${col}`, step]));
    return <div className={styles.preview} data-game-preview="stage" aria-hidden="true">
      <div className={styles.map}>
        {MAP.flatMap((row, r) => [...row].map((tile, c) => {
          const step = onPath.get(`${r}:${c}`);
          return <span key={`${r}:${c}`} data-tile={tile} data-step={step} style={step === undefined ? undefined : { '--step': step } as CSSProperties} />;
        }))}
      </div>
    </div>;
  }
  return <div className={`${styles.preview} ${styles.previewRecruitment}`} data-game-preview="recruitment" aria-hidden="true">
    {TAGS.map((tag, i) => <span key={tag} style={{ '--i': i } as CSSProperties}>{tag}</span>)}
    <span className={styles.slot}>?</span>
  </div>;
}
