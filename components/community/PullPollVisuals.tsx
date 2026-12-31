import {ApplicationImage,ContentImg} from '@/components/content/ContentImage';
import {stampKey,type PollBanner,type PollPortrait,type Want,type Stamp,type OwnedPotentials} from '@/lib/polls/pull-poll';
import {applicationBannerArt} from '@/lib/polls/pull-poll-art';
import styles from './PullPoll.module.css';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { useTimingLabel } from '@/components/ui/useTimingQualifier';
import { COMMON_TEXT } from '@/components/ui/strings';
import { formatDayMonth, formatDayMonthYear } from '@/lib/pulls/format';
import { POLLS_TEXT } from './strings';

/** The Arknights vote always refers to Global, even for a JP or KR reader.
 * A legacy estimate flag alone cannot distinguish datamined and confirmed dates. */
export function PollBannerDates({ banner, compact = false }: { banner: PollBanner; compact?: boolean }) {
  const locale = useSiteLocale();
  const common = useSiteText(COMMON_TEXT);
  const text = useSiteText(POLLS_TEXT);
  const timingLabel = useTimingLabel();
  if (banner.artwork) return null;
  if (!banner.start || !banner.end) return <span className={styles.bannerDates}>{text('banner.unknownDate')}</span>;
  const timing = banner.releaseTiming ?? (banner.estimated ? 'estimated' : null);
  const fullStart = !compact && banner.start.slice(0, 4) !== banner.end.slice(0, 4);
  return <span className={styles.bannerDates} data-banner-dates={timing ?? 'unknown'}>
    {common('server.en')} · <time dateTime={banner.start}>{(fullStart ? formatDayMonthYear : formatDayMonth)(banner.start, locale)}</time>
    {' – '}<time dateTime={banner.end}>{(compact ? formatDayMonth : formatDayMonthYear)(banner.end, locale)}</time>
    {' · '}<span className="meta-part">{timingLabel(timing) ?? text('banner.unknownSource')}</span>
  </span>;
}

export function OperatorTile({name,want,portraits,small=false,owned=0,reportedOwned=false}:{name:string;want?:Want;portraits:Record<string,PollPortrait>;small?:boolean;owned?:number;reportedOwned?:boolean}){
  const officialNames = useOfficialRecordNames(),text=useSiteText(POLLS_TEXT);
  // A manual declaration carries no potential and must not imply P1.
  const manual=reportedOwned&&!owned&&want===0;
  const portrait=portraits[name],planned=(want??0)>owned,label=manual?text('tile.owned'):want===-1?text('want.niceToHave'):want===0?text('want.dontWant'):want?text('want.potential',{level:want}):text('want.unanswered');
  return <span className={styles.operatorTile}>
    <span className={`poll-portrait tier-${portrait?.rarity??6} ${small?styles.smallPortrait:''}`} role="img" aria-label={owned?text('tile.labelOwned',{name:officialNames.operatorName(name),choice:label,owned}):text('tile.label',{name:officialNames.operatorName(name),choice:label})} title={text('tile.title',{name:officialNames.operatorName(name),choice:label})}>
      <span aria-hidden="true">{name.slice(0,2)}</span>{portrait?.icon&&<ContentImg src={portrait.icon} alt="" width="52" height="52" onError={e=>{e.currentTarget.style.visibility='hidden';}} onLoad={e=>{e.currentTarget.style.visibility='visible';}}/>}
      {!manual&&(want!==undefined||owned>0)&&<span className="poll-potential" data-want={planned?'pull':owned?'owned':want===-1?'maybe':'skip'} aria-hidden="true">{planned?`P${want}`:owned?`P${owned}`:want===-1?'?':'×'}</span>}
    </span>
    {(owned>0||manual)&&<span className="poll-owned">{text('tile.owned')}</span>}
  </span>;
}
export function VerdictStamp({value,label}:{value:Stamp;label?:string}){
  const text=useSiteText(POLLS_TEXT);
  return <span className="poll-stamp" data-stamp={value}>{label??text(`stamp.${value}`)}</span>;
}
export function BannerArt({banner,choices,portraits,stamp,owned={}}:{banner:PollBanner;choices?:Record<string,Want>;portraits:Record<string,PollPortrait>;stamp?:{value:Stamp;label:string};owned?:OwnedPotentials}){
  const value=stamp?.value??stampKey(choices,banner,portraits,owned),applicationArt=applicationBannerArt(banner),text=useSiteText(POLLS_TEXT);
  return <div className={styles.art} data-reveal={banner.artwork ? true : undefined}>
    {banner.artwork && banner.image ? <a href={banner.artwork.original} target="_blank" rel="noreferrer" aria-label={text('art.viewFull',{description:banner.artwork.description})}>
      <ContentImg alreadyPinned src={banner.image} width={3840} height={1634} alt={banner.artwork.description} onError={e=>{e.currentTarget.style.visibility='hidden';}} onLoad={e=>{e.currentTarget.style.visibility='visible';}}/>
    </a> : applicationArt?<ApplicationImage asset={applicationArt} alt="" width={1024} height={559}/>:banner.image?<ContentImg src={banner.image} alt="" width="1024" height="559" onError={e=>{e.currentTarget.style.visibility='hidden';}} onLoad={e=>{e.currentTarget.style.visibility='visible';}}/>:<span className={styles.artFallback}>{text('art.pending')}</span>}
    {value&&<VerdictStamp value={value} label={stamp?.label ?? (banner.artwork ? text(`stamp.artwork.${value}`) : undefined)}/>}
  </div>;
}
export const bannerTitle=(banner:PollBanner)=>banner.name.replace(/^\[[^\]]*\]\s*/,'');
/** A banner's title as shown: its official name in the reader's language where the game has one
 *  (looked up by the Global name it is stored under), without the bracketed kind. */
export function useBannerTitle(){
  const officialNames=useOfficialRecordNames();
  return (banner:PollBanner)=>bannerTitle({...banner,name:officialNames.bannerName(banner.name)});
}
