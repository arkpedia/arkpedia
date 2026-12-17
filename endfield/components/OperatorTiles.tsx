import { useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import CatalogueLink from '@/components/ui/CatalogueLink';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import type { Entry, Face } from '../lib/calendar';
import { gachaUrl } from '../lib/media';
import GameIcon, { hasGameIcon } from './GameIcon';
import styles from './OperatorTiles.module.css';

/** The game's tall headhunting portrait; the square-ish roster portrait until it is published. */
function Portrait({ id, face }: { id: string; face: Face }) {
  const tall = gachaUrl(id);
  const [failed, setFailed] = useState('');
  return failed === tall
    ? <ContentImg alreadyPinned src={face.image} alt="" width={150} height={210} />
    : <ContentImg alreadyPinned className={styles.tall} src={tall} alt="" width={235} height={1050}
      ref={image => { if (image?.complete && !image.naturalWidth) setFailed(tall); }} onError={() => setFailed(tall)} />;
}

/** Where a name too long for a phone's small tile breaks, with a hyphen. */
const breakable = (name: string) => name.replace(/(?<=Pogra|Laeva|Snow|Tang|Endmini)(?=nichnik|tain|shine|tang|strator)/g, '\u00AD');

/** A banner's operators as the Arknights home draws its featured ones (.front-featured-op,
 *  styles/home/front.css): a tall portrait linked to the operator's page. Its class opens on hover or
 *  focus, and so does its name, which stands open on touch. */
export default function OperatorTiles({ operators, faces, label }: { operators: NonNullable<Entry['operators']>; faces: Record<string, Face>; label: string }) {
  return <ul className={styles.tiles} aria-label={label}>
    {operators.map(({ id, name }) => {
      const face = id === undefined ? undefined : faces[id];
      // An operator newer than this site's own records: the name is all there is yet.
      if (!id || !face) return <li key={name}><span className={`${styles.tile} ${styles.unknown}`}>{name}</span></li>;
      return <li key={name}><CatalogueLink href={face.href} title={name} className={`front-featured-op tier-${face.rarity} ${styles.tile}`}>
        <span className="front-featured-op-art">
          <Portrait id={id} face={face} />
          {hasGameIcon('profession', face.profession) && <span className="roster-class-mark front-featured-mark" aria-hidden="true">
            <GameIcon kind="profession" value={face.profession} />
            <span className="roster-class-mark-label">{face.profession}</span>
          </span>}
        </span>
        <span className="front-featured-op-plate">
          <span className="front-featured-op-name">{breakable(name)}</span>
          <Rarity n={rarityLevel(face.rarity)} className="front-featured-op-rarity" />
        </span>
      </CatalogueLink></li>;
    })}
  </ul>;
}
