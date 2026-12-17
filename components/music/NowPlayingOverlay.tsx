import type { OverlayLayout } from '@/lib/music/musicOverlay';
import { formatSeconds } from '@/lib/ui/formatSeconds';
import { msrCoverPath } from '@/lib/music/songArt';
import AlbumCover from './AlbumCover';
import css from './NowPlayingOverlay.module.css';

interface Track {
  title: string;
  artist?: string | null;
  album?: string | null;
  cover?: string | null;
  cid?: string;
}

export default function NowPlayingOverlay({ layout, track, position, duration }: {
  layout: OverlayLayout; track: Track; position: number; duration: number;
}) {
  return <div className={css.frame} data-layout={layout}>
    <div className={css.artwork}>
      <AlbumCover className={css.cover} size={256} coverPath={track.cover || (track.cid ? msrCoverPath(track.cid) : null)} />
      <div className={css.details}>
        <div className={css.credits}>
          <b>{track.title}</b>
          <span>{track.artist || track.album}</span>
        </div>
        {duration > 0 && <div className={css.time}>
          <span>{formatSeconds(position)}</span>
          <div className={css.seek} aria-hidden="true"><div style={{ width: Math.min(100, position / duration * 100) + '%' }} /></div>
          <span>{formatSeconds(duration)}</span>
        </div>}
      </div>
    </div>
  </div>;
}
