import Link from 'next/link';
import AlbumCover from '@/components/music/AlbumCover';
import type { EventAlbum } from '@/lib/events/eventAlbums';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { EVENT_TEXT } from './strings';
import styles from './EventAlbums.module.css';

export default function EventAlbums({ albums }: { albums: EventAlbum[] }) {
  const text = useSiteText(EVENT_TEXT);
  const names = useOfficialRecordNames();
  return <div className={styles.albums}>
    {albums.map(({ id, cover, title, operator }) => {
      const shown = operator && names.operator(operator);
      return <Link key={id} href={`/music/discover?facet=${encodeURIComponent('album:' + id)}`} prefetch={false}
        className={`pick-card ${styles.album}`} title={title}>
        <AlbumCover coverPath={cover} size={44} className={styles.cover} />
        <span className={styles.caption}>
          <span className="hint">{text(operator ? 'page.operatorEp' : 'page.eventOst')}</span>
          <strong lang={shown ? names.lang : undefined}>{shown || operator || title}</strong>
        </span>
      </Link>;
    })}
  </div>;
}
