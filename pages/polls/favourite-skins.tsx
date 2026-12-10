import PollTiming from '@/components/community/PollTiming';
import PollGate from '@/components/community/PollGate';
import type { PublicPoll } from '@/lib/polls/settings';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {GetStaticProps} from 'next';
import Link from 'next/link';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import {matchesSearch} from '@/lib/search/searchNormalize';
import SearchInput from '@/components/ui/SearchInput';
import SegmentedControl from '@/components/ui/SegmentedControl';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import Tabs,{tabPanelProps} from '@/components/ui/Tabs';
import ImportDialog from '@/components/account/ImportDialog';
import {useSwitchHold} from '@/components/ui/useSwitchHold';
import SkinRatingResults from '@/components/community/SkinRatingResults';
import ResponsiveSkinArtwork from '@/components/skins/ResponsiveSkinArtwork';
import SkinZoomOverlay from '@/components/skins/SkinZoomOverlay';
import {useCloudSync} from '@/lib/cloud-account/SyncProvider';
import {useQueryRecord} from '@/lib/hooks/useQueryState';
import {withContentPage} from '@/lib/content/server';
import type {PollSkin} from '@/lib/polls/skin-poll';
import {useSkinRatingResults,useSkinRatings} from '@/lib/polls/useSkinRatings';
import styles from '@/components/community/SkinRatings.module.css';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { withNodes } from '@/lib/i18n/messageNodes';
import { POLLS_TEXT } from '@/components/community/strings';

interface Props {skins:PollSkin[]}
const defaults={q:'',view:'vote',rated:'all',ratedOrder:'desc',tierSize:'full',skin:'',group:'skins',display:'podium',resultsQ:'',sort:'score',order:'desc',weighted:'on',detail:''};
const scores=Array.from({length:10},(_,i)=>i+1);
export default function FavouriteSkins(props:Props){
  const {remote,status}=useCloudSync();
  return <PollGate id="favourite-skins">{policy => <SkinRatings policy={policy} key={remote?.user.id??'guest'} {...props} owner={remote?.user.id??null} accountLoading={status==='loading'}/>}</PollGate>;
}
function SkinRatings({policy,skins,owner,accountLoading}:Props&{policy:PublicPoll;owner:string|null;accountLoading:boolean}){
  const officialNames = useOfficialRecordNames(), text = useSiteText(POLLS_TEXT);
  const options=scores.map(score=>({value:score,label:String(score),ariaLabel:text('drip.outOf',{score})}));
  const toolbar=useRef<HTMLDivElement>(null);
  const tiers=useRef<HTMLDivElement>(null);
  const tierOpener=useRef<{id:string;button:HTMLButtonElement}|null>(null);
  const [filters,set]=useQueryRecord(defaults),[shown,setShown]=useState(30),[zooming,setZooming]=useState(false);
  const {error,saved,draft,failures,pending,retry,save,reloadSaved,ready}=useSkinRatings(owner),hold=useSwitchHold('skin-ratings');
  const catalogue=useMemo(()=>new Map(skins.map(skin=>[skin.id,skin])),[skins]);
  const selected=catalogue.get(filters.skin),results=policy.results && (!policy.open || filters.view==='results');
  const ranking=useSkinRatingResults(results);
  const tierList=!!owner&&filters.rated==='rated';
  const ratedOrder=filters.ratedOrder==='asc'?'asc':'desc';
  const compact=filters.tierSize==='compact';
  const imageSizes=tierList&&compact?'(max-width: 720px) 72px, 88px':'(max-width: 720px) 45vw, 240px';
  useEffect(()=>setZooming(false),[selected?.id]);
  const filtered=useMemo(()=>{
    const matching=skins.filter(skin=>{
      if(![skin.operator,skin.name,...skin.aliases].some(value=>matchesSearch(value,filters.q)))return false;
      if(!owner||filters.rated==='all')return true;
      const hasRating=saved.get(skin.id)?.rating!=null;
      return filters.rated==='rated'?hasRating:!hasRating;
    });
    if(tierList)matching.sort((a,b)=>{
      const difference=(saved.get(a.id)?.rating??0)-(saved.get(b.id)?.rating??0);
      return ratedOrder==='asc'?difference:-difference;
    });
    return matching;
  },[skins,filters.q,filters.rated,owner,saved,tierList,ratedOrder]);
  const rated=[...saved.values()].filter(row=>row.rating!==null).length;
  const visible=filtered.slice(0,shown);
  const groups=new Map<number,PollSkin[]>();
  if(tierList)for(const skin of visible){
    const score=saved.get(skin.id)?.rating;
    if(score==null)continue;
    const group=groups.get(score);
    if(group)group.push(skin);
    else groups.set(score,[skin]);
  }
  const change=(next:Partial<typeof defaults>)=>{hold.capture();setShown(30);set(next);};
  const vote=(skin:string,rating:number|null)=>{hold.capture();void save(skin,rating);};
  const displayRating=(id:string)=>Object.hasOwn(draft,id)?draft[id]:saved.get(id)?.rating??null;
  const closeSkin=()=>{
    const opener=tierOpener.current;
    tierOpener.current=null;
    setZooming(false);
    set({skin:''});
    requestAnimationFrame(()=>{
      // A saved score change can move the opener into a different row and remount it.
      if(opener?.button.isConnected)return;
      const moved=opener&&tiers.current?.querySelector<HTMLButtonElement>(`[data-skin-id="${CSS.escape(opener.id)}"]`);
      if(moved)moved.focus();
      else if(opener||!filtered.some(skin=>skin.id===selected?.id))toolbar.current?.querySelector('input')?.focus({preventScroll:true});
    });
  };
  const navigate=(step:number)=>{
    const index=filtered.findIndex(skin=>skin.id===selected?.id),next=index<0?0:index+step;
    if(next>=0&&next<filtered.length)set({skin:filtered[next].id});
  };
  const skinCard=(skin:PollSkin)=>{
    const score=saved.get(skin.id)?.rating;
    const status=pending.has(skin.id)?text('drip.saving'):failures[skin.id]?text('drip.notSaved'):tierList?null:score!=null?text('drip.yours',{score}):text('drip.rateThis');
    return <button type="button" key={skin.id} className={`pick-card pick-card-picture ${styles.skin}`}
      data-skin-id={tierList?skin.id:undefined} onClick={event=>{
        tierOpener.current=tierList?{id:skin.id,button:event.currentTarget}:null;
        set({skin:skin.id});
      }} aria-haspopup="dialog" aria-label={text('drip.rateLabel',{outfit:officialNames.outfitName({ name: skin.name, model: skin.operator }),operator:officialNames.operatorName(skin.operator)})}>
      <div className={styles.art}>{skin.image?<ResponsiveSkinArtwork src={skin.image} alt="" width={220} height={220} sizes={imageSizes}/>:<span className={`art-placeholder ${styles.missing}`}>{text('drip.artUnavailable')}</span>}</div>
      <span className={styles.skinCopy}><strong>{officialNames.outfitName({ name: skin.name, model: skin.operator })}</strong><small>{officialNames.operatorName(skin.operator)}</small>{status&&<span className={styles.ownRating} data-rated={score!=null&&!pending.has(skin.id)&&!failures[skin.id]?'true':undefined} data-failed={failures[skin.id]?'true':undefined}>{status}</span>}</span>
    </button>;
  };
  return <>
    <PageMeta title={text('drip.metaTitle')} description={text('drip.metaDescription')} path="/polls/favourite-skins"/>
    <PageHeader slim back={{href:'/polls',label:text('gate.back')}} eyebrow={text('gate.eyebrow')} title={text('name.favourite-skins')} sub={text('drip.subtitle')}/>
    <main>
      {policy.open && <PollTiming poll={policy}/>}
      {policy.open && filters.view === 'results' && !policy.results && <p className="notice">{text('page.resultsHidden')}</p>}
      {!policy.open && <p className="notice">{text('page.closed')}</p>}
      {policy.open && policy.results && <Tabs label={text('drip.sections')} id="skin-poll" value={results?'results':'vote'} onChange={view=>change({view,skin:''})} options={[{value:'vote',label:text('drip.rate')},{value:'results',label:text('drip.live')}]}/>}
      <div ref={hold.ref} style={hold.style}>
        <section {...(policy.results && policy.open ? tabPanelProps('skin-poll','vote') : {})} hidden={results} className={styles.ratePanel}>
          <div className={styles.intro}><p>{text('drip.intro')}</p>
            {!owner&&!accountLoading&&<Link className="ghost btn-sm" href="?settings=profile">{text('drip.signIn')}</Link>}
          </div>
          <div className={styles.toolbar} ref={toolbar}><SearchInput label={text('drip.searchLabel')} placeholder={text('drip.searchPlaceholder')} value={filters.q} onChange={q=>change({q})}/>
            {owner&&<SegmentedControl label={text('drip.show')} value={filters.rated} onChange={rated=>change({rated})} options={[{value:'all',label:text('drip.all')},{value:'unrated',label:text('drip.unrated')},{value:'rated',label:text('drip.rated')}]}/>}
          </div>
          <div className={styles.progress}>
            <span className="hint">{text('drip.skinsCount',{count:filtered.length.toLocaleString('en-US')})}</span>
            <span className="hint" role="status">{accountLoading?text('drip.checking'):owner?!ready?text('drip.loadingSaved'):text(pending.size?'drip.progressSaving':Object.keys(failures).length?'drip.progressAttention':'drip.progressSaved',{rated,total:skins.length}):text('drip.signInToSave')}</span>
            {owner&&<div className={styles.tierOptions} inert={!tierList}>
              <SegmentedControl label={text('drip.order')} value={ratedOrder} onChange={ratedOrder=>change({ratedOrder})} options={[{value:'desc',label:text('drip.highest')},{value:'asc',label:text('drip.lowest')}]}/>
              <label className="check">
                <input type="checkbox" aria-label={text('drip.compactLabel')} checked={compact} onChange={event=>change({tierSize:event.target.checked?'compact':'full'})}/>
                <span>{text('drip.compact')}<span className={styles.compactSuffix}>{text('drip.compactSuffix')}</span></span>
              </label>
            </div>}
          </div>
          {error&&<p className={`notice notice-danger ${styles.noticeAction}`} role="status"><span>{'kind' in error?text(`ratingsError.${error.kind}`):error.text}</span><button className="ghost btn-sm" onClick={()=>void retry()}>{text('drip.retry')}</button></p>}
          {tierList?<div className={styles.ratedTiers} ref={tiers} role="group" aria-label={text('drip.yourTiers')}>
            {[...groups].map(([score,entries])=><section className={styles.tier} key={score} aria-label={text('drip.yourTier',{score})}>
              <div className={styles.tierScore} aria-hidden="true">{score}/10</div>
              <div className={styles.catalogue} data-compact={compact||undefined}>{entries.map(skinCard)}</div>
            </section>)}
          </div>:<div className={styles.catalogue}>{visible.map(skinCard)}</div>}
          {!filtered.length&&(!tierList||ready)&&<p className="notice" role="status">{tierList&&!rated?text('drip.noneRated'):filters.rated==='unrated'&&!filters.q?text('drip.allRated'):text('drip.noMatch')}</p>}
          <LoadOnScroll shown={Math.min(shown,filtered.length)} total={filtered.length} onMore={()=>setShown(n=>n+30)}/>
        </section>
        <section {...(policy.results && policy.open ? tabPanelProps('skin-poll','results') : {})} hidden={!results} className={styles.results}>
          {results&&<SkinRatingResults ownRatings={owner&&ready?saved:null} skins={skins} result={ranking.result} error={ranking.error} onRetry={ranking.retry} filters={filters} onChange={patch=>{hold.capture();set(patch);}}/>}
        </section>
      </div>
      {!results&&selected&&<ImportDialog title={officialNames.outfitName({ name: selected.name, model: selected.operator })} className={styles.ratingDialog} dismissible={!zooming} onClose={closeSkin} actions={!zooming&&<button className="ghost btn-sm" onClick={closeSkin}>{text('drip.backToSkins')}</button>}>
        <div className={styles.ratingLayout} inert={zooming}><div className={styles.selectedArt}>{selected.image&&<button type="button" className="btn-bare skin-detail-art-button" aria-label={text('drip.viewArt',{name:officialNames.outfitName({ name: selected.name, model: selected.operator })})} onClick={()=>setZooming(true)}><ResponsiveSkinArtwork src={selected.image} alt={officialNames.outfitName({ name: selected.name, model: selected.operator })} width={400} height={400} sizes="(max-width: 720px) 80vw, 440px"/><span className="skin-detail-expand" aria-hidden="true">{text('drip.viewFull')}</span></button>}{!selected.image&&<span className={`art-placeholder ${styles.missing}`}>{text('drip.artUnavailable')}</span>}</div>
          <div className={styles.ratingEditor}><p className="entity-title entity-title-sm entity-title-name">{officialNames.operatorName(selected.operator)}</p><div className={styles.ratingHeading}><p className={styles.ratingPrompt}>{withNodes(params=>text('drip.yourRating',params),{score:<strong>{displayRating(selected.id)===null?'—':`${displayRating(selected.id)}/10`}</strong>})}</p>{owner&&<button className="ghost btn-sm" aria-label={text('drip.clearLabel')} disabled={!ready||displayRating(selected.id)===null||pending.has(selected.id)||!!failures[selected.id]?.current} onClick={()=>vote(selected.id,null)}>{text('drip.clear')}</button>}</div>
            {owner?<><SegmentedControl label={text('drip.rateRange')} className={styles.ratingChoices} value={displayRating(selected.id)??0} onChange={rating=>vote(selected.id,rating)} options={options.map(option=>({...option,disabled:!ready||pending.has(selected.id)}))}/>
              <p className={`hint ${styles.ratingStatus}`} role="status">{pending.has(selected.id)?text('drip.savingYours'):!ready?text('drip.loadingSavedOne'):failures[selected.id]?text('drip.notSaved'):saved.has(selected.id)?saved.get(selected.id)!.rating===null?text('drip.cleared'):text('drip.savedAccount'):text('drip.choose')}</p>
              {failures[selected.id]&&<div className="notice notice-danger" role="status"><p>{(said=>'kind' in said?text(`ratingFailure.${said.kind}`):said.text)(failures[selected.id].said)}</p>{failures[selected.id].profile&&<Link className="ghost btn-sm" href="?settings=profile">{text('drip.completeProfile')}</Link>}{failures[selected.id].current?<button className="ghost btn-sm" onClick={()=>reloadSaved(selected.id)}>{text('drip.reload')}</button>:<button className="ghost btn-sm" onClick={()=>vote(selected.id,displayRating(selected.id))}>{text('drip.retrySaving')}</button>}</div>}
            </>:accountLoading?<p role="status">{text('drip.checking')}</p>:<><p className="hint">{text('drip.signInContinue')}</p><Link className="primary btn-sm" href="?settings=profile">{text('drip.signIn')}</Link></>}
            <div className={styles.navigation}><button className="ghost btn-sm" disabled={filtered.findIndex(skin=>skin.id===selected.id)<=0} onClick={()=>navigate(-1)}>{text('drip.previous')}</button><button className="ghost btn-sm" disabled={!filtered.length||filtered.findIndex(skin=>skin.id===selected.id)===filtered.length-1} onClick={()=>navigate(1)}>{text('drip.next')}</button></div>
          </div>
        </div>
        {zooming&&selected.image&&(()=>{const idx=filtered.findIndex(skin=>skin.id===selected.id);const canPrev=idx>0;const canNext=idx>=0&&idx<filtered.length-1;return <SkinZoomOverlay image={selected.image} name={officialNames.outfitName({ name: selected.name, model: selected.operator })} voiceOperator={selected.operator} dynamic={selected.dynamic??null} alternate={selected.alternate??null} onPrev={canPrev?()=>navigate(-1):undefined} onNext={canNext?()=>navigate(1):undefined} positionLabel={idx>=0&&filtered.length>1?`${idx+1} / ${filtered.length}`:undefined} closeLabel={text('drip.backToRating')} onClose={()=>setZooming(false)}/>;})()}
      </ImportDialog>}
    </main>
  </>;
}
export const getStaticProps:GetStaticProps<Props>=withContentPage<Props>('/polls/favourite-skins',async()=>{
  const {communityPoll}=await import('@/lib/community/catalogues');
  const catalogue=await communityPoll();
  const {withFriendDynamicArt}=await import('@/lib/skins/dynamicArtFallback');
  return {props:await withFriendDynamicArt({skins:catalogue.skins})};
},{bundledWhenUnpublished:true,finalize:async props=>{const {withFriendDynamicArt}=await import('@/lib/skins/dynamicArtFallback');return withFriendDynamicArt(props);}});
