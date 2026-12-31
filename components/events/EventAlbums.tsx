import { Fragment } from 'react';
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
        className={`pick-card pick-card-picture ${styles.album}`}>
        <AlbumCover coverPath={cover} size={72} className={styles.cover} />
        <span className={styles.caption}>
          <strong>{title.split(/(?<=[.\]])/).map((part, index) =>
            <Fragment key={index}>{index > 0 && <wbr />}{part}</Fragment>)}</strong>
          <span className="hint">{operator
            ? <>{text('page.operatorEp')} · <span lang={shown ? names.lang : undefined}>{shown || operator}</span></>
            : text('page.eventOst')}</span>
        </span>
      </Link>;
    })}
  </div>;
}
