import { useState } from 'react';
import { artAt, wideCover, type Entry } from '../lib/calendar';
import type { CalendarProps } from '../lib/pageData';
import GameArt from './GameArt';

/** A live calendar can reference artwork before it reaches the static site. On the board,
 *  fall back to a known weapon or trial portrait. The dialog already shows those below. */
export default function Picture({ entry, board }: { entry: Entry; board?: Pick<CalendarProps, 'faces' | 'weapons'> }) {
  const [missing, setMissing] = useState('');
  const fallback = board && (board.weapons[entry.weapons?.[0]?.id ?? '']?.image || board.faces[entry.operators?.[0]?.id ?? '']?.image);
  if (missing && missing === fallback) return null;
  // In local review, try the staged event art after a CDN miss. A missing
  // staged file still falls through to the ordinary weapon or portrait.
  const staged = process.env.NODE_ENV === 'development' && entry.cover?.startsWith('/endfield/events/')
    ? `/.cache${entry.cover}` : '';
  const cover = missing === entry.cover ? staged : missing && missing === staged ? '' : entry.cover;
  const src = cover || fallback;
  if (!src) return null;
  const icon = !cover || (entry.coverWidth && entry.coverWidth === entry.coverHeight);
  return <GameArt key={src} src={artAt(src, board ? 640 : 1200)} alt=""
    width={entry.coverWidth || 640} height={entry.coverHeight || 360}
    data-strip={cover && wideCover(entry) || undefined} data-item={icon ? !cover && entry.operators?.length ? 'portrait' : 'icon' : undefined}
    ref={image => { if (image?.complete && !image.naturalWidth) setMissing(src); }} onError={() => setMissing(src)} />;
}
