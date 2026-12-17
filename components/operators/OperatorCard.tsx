import type { ReactNode } from 'react';
import Image from '@/components/content/ContentImage';
import Rarity, { rarityLevel } from '@/components/ui/Rarity';
import OperatorGameIcon from './OperatorGameIcon';

/**
 * An operator as the game's own roster draws one (styles/operators/card.css): the tall portrait,
 * the class and the stars in its top corner, and a dark foot under a slanted line that glows in
 * the rarity's colour, holding the branch's icon and the name. The branch's name and the class's
 * word show while the pointer or the keyboard is on the card; a screen reader always has both.
 * Goes inside the card's link. `tag` is what must not be missed (a countdown), on the picture;
 * `children` is what the reader asked the list for (the value it is sorted by), under it.
 */
export default function OperatorCard({ name, lang, rarity, portrait, icon, classIcon, className, branchIcon, branch, branchLang, tag, children }: {
  name: string; lang?: string; rarity: number | null;
  /** The 180x360 portrait. Without one the square icon is drawn whole, over a soft copy of itself. */
  portrait: string | undefined; icon: string;
  classIcon?: string | null; className?: string;
  branchIcon?: string | null; branch?: string | null; branchLang?: string;
  tag?: ReactNode; children?: ReactNode;
}) {
  const sizes = '(max-width: 640px) 33vw, (max-width: 900px) 25vw, 180px';
  return <>
    <div className="op-card" data-rarity={rarity ?? undefined}>
      <div className="op-card-art" data-square={portrait ? undefined : ''}>
        {!portrait && <Image className="op-card-fill" src={icon} alt="" fill sizes={sizes} />}
        <Image src={portrait ?? icon} alt="" fill sizes={sizes} />
      </div>
      <div className="op-card-foot">
        <p className="op-name op-card-name" lang={lang}>{name}</p>
        {branch && <p className="op-card-branch" lang={branchLang}>{branch}</p>}
        {branchIcon && branch && <span className="op-card-branch-icon" aria-hidden="true"><OperatorGameIcon src={branchIcon} label={branch} size={24} /></span>}
      </div>
      <div className="op-card-head">
        {classIcon && className && <span className="op-card-class" aria-hidden="true"><OperatorGameIcon src={classIcon} label={className} size={22} /></span>}
        {rarity ? <Rarity n={rarityLevel(rarity)} format="stars" className="op-card-stars" /> : null}
        {className && <span className="op-card-class-word">{className}</span>}
      </div>
      {tag && <div className="op-card-tag">{tag}</div>}
    </div>
    {children}
  </>;
}
