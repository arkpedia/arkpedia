import { useState } from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import CatalogueLink from '@/components/ui/CatalogueLink';
import type { Entry, Face } from '../lib/calendar';
import { gachaUrl } from '../lib/media';
import GameCard from './GameCard';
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

/** A banner's operators as the game's list cards, tall: each links to the operator's page. */
export default function OperatorTiles({ operators, faces, label }: { operators: NonNullable<Entry['operators']>; faces: Record<string, Face>; label: string }) {
  return <ul className={styles.tiles} aria-label={label}>
    {operators.map(({ id, name }) => {
      const face = id === undefined ? undefined : faces[id];
      // An operator newer than this site's own records: the name is all there is yet.
      if (!id || !face) return <li key={name}><span className={`${styles.tile} ${styles.unknown}`}>{name}</span></li>;
      return <li key={name}><CatalogueLink href={face.href} title={name} className={`lift ${styles.tile}`}>
        <GameCard name={breakable(name)} rarity={face.rarity} kind="profession" word={face.profession} element={face.element} shape="fill"><Portrait id={id} face={face} /></GameCard>
      </CatalogueLink></li>;
    })}
  </ul>;
}
