import type {ReactNode} from 'react';
import { ContentImg } from '@/components/content/ContentImage';
import ResponsiveSkinArtwork from '@/components/skins/ResponsiveSkinArtwork';
import CatalogueLink from '@/components/ui/CatalogueLink';
import styles from './Statistics.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMUNITY_TEXT } from './strings';

type Entry = {id:string;rank:number;name:string;operator?:string;image:string|null;href?:string;onClick?:()=>void;onArtClick?:()=>void;unit?:string;skillIcon?:string|null}&({points:number;firsts:number;value?:never;detail?:never}|{value:string;detail:ReactNode;points?:never;firsts?:never});
export default function RankingPodium({entries,portrait=false}:{entries:Entry[];portrait?:boolean}){
  const text=useSiteText(COMMUNITY_TEXT);
  return <ol className={`${styles.podium}${portrait?` ${styles.portraitPodium}`:''}`} aria-label={text('podium.label')}>{entries.slice(0,3).map(entry=><li key={entry.id} value={entry.rank} data-rank={entry.rank} className={styles.podiumEntry}>
    <div className={styles.podiumDisplay}>
      {entry.onArtClick&&entry.image?<button type="button" className={`btn-bare ${styles.podiumArt}`} onClick={entry.onArtClick} aria-haspopup="dialog" aria-label={text('podium.viewArt',{name:entry.name})}><ResponsiveSkinArtwork src={entry.image} alt="" width={180} height={180} sizes="180px"/></button>:<div className={styles.podiumArt}>{entry.image&&<ResponsiveSkinArtwork src={entry.image} alt="" width={180} height={180} sizes="180px"/>}</div>}
      <div className={`${styles.podiumName} reading-copy`}><strong className="entity-title entity-title-sm entity-title-name">{entry.href?<CatalogueLink href={entry.href}>{entry.name}</CatalogueLink>:entry.onClick?<button className="btn-bare" onClick={entry.onClick} aria-haspopup="dialog" aria-label={text('podium.showStats',{name:entry.name})}>{entry.name}</button>:entry.name}</strong>{entry.operator&&<small className={styles.podiumSkill}>{entry.skillIcon&&<ContentImg src={entry.skillIcon} alt="" width={28} height={28}/>} {entry.operator}</small>}</div>
      <div className={styles.podiumStep}><strong className={styles.podiumRank}>#{entry.rank}</strong></div>
    </div>
    <div className={styles.podiumScore}><span className={styles.podiumValue}>{entry.value??text('podium.points',{points:entry.points.toLocaleString('en-US')})}</span>{entry.unit&&<small>{entry.unit}</small>}{entry.value!==undefined?entry.detail&&<small>{entry.detail}</small>:<small>{text('podium.firsts',{count:entry.firsts})}</small>}</div>
  </li>)}</ol>;
}
