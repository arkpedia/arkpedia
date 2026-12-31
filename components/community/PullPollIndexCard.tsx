import {EndfieldResultPreview} from './EndfieldPollResults';
import PollTiming from './PollTiming';
import type { PublicPoll } from '@/lib/polls/settings';
import { ENDFIELD_DRAFT } from '@/lib/polls/endfield';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {useReaderClock} from '@/lib/time/readerClock';
import {PULL_POLL_DRAFT,activePollBanners,bannerChoice,parseBallot,type Ballot,type PollBanner,type PollPortrait} from '@/lib/polls/pull-poll';
import {BannerArt,PollBannerDates,useBannerTitle} from './PullPollVisuals';
import {useSiteText} from '@/lib/i18n/useSiteText';
import {POLLS_TEXT} from './strings';
import styles from './PullPollIndexCard.module.css';
import overview from './Polls.module.css';
export default function PullPollIndexCard({banners,portraits,now,policy,endfield=false}:{endfield?:boolean;policy:PublicPoll;banners:PollBanner[];portraits:Record<string,PollPortrait>;now:number}){
  const path=endfield?'/polls/endfield-pull-or-skip':'/polls/pull-or-skip';
  const text=useSiteText(POLLS_TEXT),bannerTitle=useBannerTitle();
  const title=text(endfield?'name.endfield-pull-or-skip':'name.pull-or-skip');
  const headingId=endfield?'endfield-poll-title':'pull-poll-title';
  const clock=useReaderClock(now,{onFocus:true}),[ballot,setBallot]=useState<Ballot>({});
  useEffect(()=>{try{const raw=localStorage.getItem(endfield ? ENDFIELD_DRAFT : PULL_POLL_DRAFT);if(raw)setBallot(parseBallot(JSON.parse(raw),banners));}catch{}},[banners,endfield]);
  const ballotTime = !policy.open && policy.closesAt !== null ? policy.closesAt - 1 : clock;
  const upcoming=activePollBanners(banners,ballotTime).sort((a,b)=>a.start.localeCompare(b.start,'en'));
  const featured=[...upcoming.filter(b=>b.image),...upcoming.filter(b=>!b.image)].slice(0,3),answered=upcoming.filter(b=>bannerChoice(ballot[b.id],b)).length;
  return <section className={`panel ${overview.feature}${endfield ? ' endfield-poll' : ''}`} aria-labelledby={headingId}>
    <div className={overview.featureBody}><div className={`${overview.copy} ${styles.copy}`} data-closed={endfield && !policy.open || undefined}><span className="label-tag">{policy.open ? text('card.open') : text('card.closed')}</span><h2 id={headingId} className="entity-title entity-title-name">{title}</h2>{policy.open && <p>{text('card.question')}</p>}
      <PollTiming poll={policy}/>
      <div className={styles.actions}>
        {policy.open ? <>
          <Link prefetch={false} className="primary btn-sm" href={path}>{answered ? text('card.continue') : text('card.makePicks')}</Link>
          {policy.results && <Link prefetch={false} className="ghost btn-sm" href={path + '?view=results'}>{text('card.results')}</Link>}
        </> : <>
          {policy.results && <Link prefetch={false} className="primary btn-sm" href={path + '?view=results'}>{text('card.viewResults')}</Link>}
          <Link prefetch={false} className="ghost btn-sm" href={path + '?view=vote'}>{text('page.yourPicks')}</Link>
          {!policy.results && <span className="hint">{text('card.resultsHidden')}</span>}
        </>}
      </div>
      {policy.open && answered>0&&<p className={`hint ${overview.access}`}>{text('card.answered',{answered,total:upcoming.length})}</p>}
    </div>
    {endfield && !policy.open && policy.results ? <EndfieldResultPreview banners={banners}/> : <div className={styles.strip} role="group" aria-label={text('card.banners')}>{featured.map(b=><figure key={b.id}><div className={styles.preview}><BannerArt banner={b} portraits={portraits}/></div>{!b.artwork && <figcaption>{bannerTitle(b)}<PollBannerDates banner={b} compact/></figcaption>}</figure>)}</div>}
    </div>
    {policy.open && <dl className={overview.ratingFacts} aria-label={text('card.how')}><div><dt>{endfield?text('card.revealed'):text('card.upcoming')}</dt><dd>{text(endfield?'card.operatorsCount':'card.bannersCount',{count:upcoming.length})}</dd></div><div><dt>{text('card.noAccount')}</dt><dd>{text('card.anonymous')}</dd></div>{policy.results && <div><dt>{text('card.communityPlans')}</dt><dd>{text('card.liveResults')}</dd></div>}</dl>}
  </section>;
}
