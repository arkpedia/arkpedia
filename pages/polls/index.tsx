import { usePublicPolls } from '@/lib/polls/usePublicPolls';
import PollTiming from '@/components/community/PollTiming';
import { ENDFIELD_POLL, endfieldBanners } from '@/lib/polls/endfield';
import Link from 'next/link';
import PullPollIndexCard from '@/components/community/PullPollIndexCard';
import type {PollBanner,PollPortrait} from '@/lib/polls/pull-poll';
import {useMemo} from 'react';
import MakerSampleCards from '@/components/community/MakerSampleCards';
import {useSkinRatingResults} from '@/lib/polls/useSkinRatings';
import {skinRatingRows} from '@/lib/polls/skin-rating-statistics';
import type {PollSkin} from '@/lib/polls/skin-poll';
import type { GetStaticProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import ResponsiveSkinArtwork from '@/components/skins/ResponsiveSkinArtwork';
import { withContentPage } from '@/lib/content/server';
import type { MakerSample } from '@/lib/tier-list/makerSamples';
import styles from '@/components/community/Polls.module.css';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { POLLS_TEXT } from '@/components/community/strings';

interface Outfit {image:string;name:string;operator:string}
interface Leader {id:string;name:string;operator?:string;image:string|null;rank:number;href?:string}
interface Props {now:number;pullBanners?:PollBanner[];pullPortraits?:Record<string,PollPortrait>;showcase:Outfit[];previousArt:string[];skins?:PollSkin[];previousLeaders?:Leader[];makerSamples?:MakerSample[]}

function LeaderFigures({leaders}:{leaders:Leader[]}){
  const text=useSiteText(POLLS_TEXT),officialNames=useOfficialRecordNames();
  return <>{[1,0,2].map((position,slot)=>{const leader=leaders[position];if(!leader)return <figure key={`empty-${slot}`} aria-hidden="true"/>;
    // A leader with an operator is an outfit; one without is an operator (the Power Scale's).
    const name=leader.operator?officialNames.outfitName({name:leader.name,model:leader.operator}):officialNames.operatorName(leader.name);
    const art=leader.image?<ResponsiveSkinArtwork src={leader.image} alt={leader.operator?text('index.leaderAlt',{name,operator:officialNames.operatorName(leader.operator)}):name} width={400} height={440} sizes="(max-width: 720px) 30vw, 240px"/>:<span className="art-placeholder">{text('index.artUnavailable')}</span>;
    return <figure key={leader.id} data-rank={leader.rank} data-podium-slot={slot}>
      {leader.href?<Link prefetch={false} className={`btn-bare ${styles.leaderImage}`} href={leader.href} aria-label={text('index.viewResults',{name})} title={name}>{art}</Link>:<span className={styles.leaderImage}>{art}</span>}
      <figcaption className={`hint ${styles.leaderCaption}`}><strong>#{leader.rank}</strong><span>{name}</span></figcaption>
    </figure>;
  })}</>;
}
export default function Polls({skins=[],previousLeaders=[],pullBanners=[],pullPortraits={},makerSamples=[],now}:Props){
  const {polls,error:settingsError}=usePublicPolls(5_000);
  const text=useSiteText(POLLS_TEXT);
  const pull=polls?.['pull-or-skip'], drip=polls?.['favourite-skins'], power=polls?.['power-scale'];
  const endfield = polls?.[ENDFIELD_POLL];
  const resultPaths = {'pull-or-skip':'/polls/pull-or-skip?view=results','favourite-skins':'/polls/favourite-skins?view=results','power-scale':'/polls/power-scale',[ENDFIELD_POLL]:'/polls/endfield-pull-or-skip?view=results'};
  const votePaths: Partial<Record<typeof closed[number], string>> = {
    'pull-or-skip': '/polls/pull-or-skip?view=vote',
    [ENDFIELD_POLL]: '/polls/endfield-pull-or-skip?view=vote',
  };
  const closed=(['pull-or-skip','favourite-skins',ENDFIELD_POLL,'power-scale'] as const).filter(id => polls?.[id] && !polls[id]?.open);
  const featured = closed.filter(id => polls?.[id]?.featured);
  const previous = closed.filter(id => !polls?.[id]?.featured);
  const showPull = pull && (pull.open || pull.featured);
  const showEndfield = endfield && (endfield.open || endfield.featured);
  const hasOpen = pull?.open || drip?.open || endfield?.open;
  const heading = !featured.length ? text('index.openNow') : hasOpen ? text('index.openAndRecent') : text('index.recent');
  function closedCard(id: typeof closed[number]) {
    const poll = polls?.[id];
    if (!poll) return null;
    const votePath = votePaths[id];
    return <section className={`panel ${styles.closedCard}`} key={id} aria-label={text(`name.${id}`)}>
      <div><span className="label-tag">{text('card.closed')}</span><h3 className="entity-title">{text(`name.${id}`)}</h3>
        <PollTiming poll={poll}/></div>
      <div className={styles.actions}>
        {poll.results ? <Link prefetch={false} className="ghost btn-sm" href={resultPaths[id]}>{text('card.viewResults')}</Link> : <span className="hint">{text('card.resultsHidden')}</span>}
        {votePath && <Link prefetch={false} className="ghost btn-sm" href={votePath}>{text('page.yourPicks')}</Link>}
      </div>
    </section>;
  }
  const {result,error}=useSkinRatingResults(!!drip?.results && drip.open);
  const leaders=useMemo(()=>skinRatingRows(result?.ranking??[],skins,'skins').slice(0,3).map(row=>({...row,href:`/polls/favourite-skins?view=results&detail=${encodeURIComponent(row.id)}`})),[result,skins]);
  return <>
    <PageMeta title={text('index.metaTitle')} description={text('index.metaDescription')} path="/polls"/>
    <PageHeader slim eyebrow={text('index.eyebrow')} title={text('index.title')} sub={text('index.sub')}/>
    <main className={styles.page}>
      <h2 className="section-title">{heading}</h2>
      {!hasOpen && !featured.length && <p className="hint" data-loading={!polls && !settingsError || undefined} role="status">{settingsError ? text('gate.loadFailed') : polls ? text('index.none') : text('index.loading')}</p>}
      {(showPull || showEndfield) && <div className={styles.pullEditions} data-paired={!!showPull && !!showEndfield}>
        {showPull && <PullPollIndexCard policy={pull} banners={pullBanners} portraits={pullPortraits} now={now}/>}
        {showEndfield && <PullPollIndexCard endfield policy={endfield} banners={endfieldBanners} portraits={{}} now={now}/>}
      </div>}
      {drip?.open && <section className={`panel ${styles.feature}`} aria-labelledby="drip-awards-title">
        <div className={styles.featureBody}>
          <div className={styles.copy}>
            <span className="label-tag">{text('index.dripTag')}</span>
            <h2 id="drip-awards-title" className={`entity-title entity-title-name ${styles.title}`}>{text('name.favourite-skins')}</h2>
            <p className={styles.subtitle}>{text('drip.subtitle')}</p>
            <p className={styles.invitation}>{text('index.dripInvite')}</p>
            <PollTiming poll={drip}/>
            <div className={styles.actions}>
              <Link prefetch={false} className="primary btn-sm" href="/polls/favourite-skins">{text('drip.rate')}</Link>
              {drip.results && <Link prefetch={false} className="ghost" href="/polls/favourite-skins?view=results">{text('drip.live')}</Link>}
            </div>
            <p className={`hint ${styles.access}`}>{text('index.accountRequired')}</p>
          </div>
          {drip.results && <div className={styles.showcase} role="group" aria-label={text('index.leaders')}>{leaders.length?<LeaderFigures leaders={leaders}/>:<p className={`hint ${styles.emptyLeaders}`} role="status">{error?text('index.leadersUnavailable'):result?text('index.noRatings'):text('index.loadingLeaders')}</p>}</div>}
        </div>
        <dl className={styles.ratingFacts} aria-label={text('index.howSkins')}>
          <div><dt>{text('index.scale')}</dt><dd>1–10</dd></div><div><dt>{text('index.noLimit')}</dt><dd>{text('index.anySkin')}</dd></div><div><dt>{text('index.progress')}</dt><dd>{text('index.anyTime')}</dd></div>
        </dl>
      </section>}
      {featured.filter(id => id !== 'pull-or-skip' && id !== ENDFIELD_POLL).map(closedCard)}
      {previous.length > 0 && <section className={styles.previous} aria-labelledby="previous-polls-title">
        <h2 id="previous-polls-title" className="section-title">{text('index.previous')}</h2>
        {previous.filter(id => id !== 'power-scale').map(closedCard)}
        {previous.includes('power-scale') && power && (power.results ? <Link prefetch={false} className={`directory-card lift ${styles.archive}`} href="/polls/power-scale" aria-label={text('index.powerResults')}>
          <div className={styles.archiveCopy}>
            <span className="label-tag">{text('card.closed')}</span>
            <h3 className={`entity-title entity-title-name ${styles.archiveTitle}`}>{text('name.power-scale')}</h3>
            <p>{text('index.powerHint')}</p>
            <span className={styles.archiveAction}>{text('index.explore')} <span aria-hidden="true">↗</span></span>
          </div>
          <div className={styles.archiveArt} role="group" aria-label={text('index.powerTop')}><LeaderFigures leaders={previousLeaders}/></div>
        </Link> : <div className={`panel ${styles.archive}`}><h3 className="entity-title">{text('name.power-scale')}</h3><span className="hint">{text('index.closedHidden')}</span></div>)}
      </section>}
      <MakerSampleCards samples={makerSamples}/>
    </main>
  </>;
}

async function loadMakerSamples() {
  const {tierListCatalogue}=await import('@/lib/community/catalogues');
  const {makeMakerSamples}=await import('@/lib/tier-list/makerSamples');
  return makeMakerSamples((await tierListCatalogue()).operators);
}

export const getStaticProps:GetStaticProps<Props>=withContentPage<Props>('/polls',async()=>{
  const {communityPoll}=await import('@/lib/community/catalogues');
  const catalogue=await communityPoll();
  const {pullPollPageCatalogue}=await import('@/lib/polls/pull-poll-catalogue');const pull=await pullPollPageCatalogue();
  return {props:{...catalogue,pullBanners:pull.banners,pullPortraits:pull.portraits,makerSamples:await loadMakerSamples()}};
},{bundledWhenUnpublished:true,finalize:async props=>{
  const pull=props.pullBanners&&props.pullPortraits?null:await (await import('@/lib/polls/pull-poll-catalogue')).pullPollPageCatalogue();
  const makerSamples=props.makerSamples??await loadMakerSamples();
  if(props.skins&&props.previousLeaders)return {...props,makerSamples,...(pull?{pullBanners:pull.banners,pullPortraits:pull.portraits}:{})};
  const {communityPoll}=await import('@/lib/community/catalogues');const catalogue=await communityPoll();
  return {...props,makerSamples,skins:props.skins??catalogue.skins,previousLeaders:props.previousLeaders??catalogue.previousLeaders,...(pull?{pullBanners:pull.banners,pullPortraits:pull.portraits}:{})};
}});
