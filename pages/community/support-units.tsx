import { matchesSearch, normalizeForSearch, searchRelevance } from '@/lib/search/searchNormalize';
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import type { GetStaticProps } from 'next';
import PageMeta from '@/components/layout/PageMeta';
import PageHeader from '@/components/ui/PageHeader';
import SearchInput from '@/components/ui/SearchInput';
import XButton from '@/components/ui/XButton';
import StyledSelect from '@/components/ui/StyledSelect';
import InfoPopover from '@/components/ui/InfoPopover';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import FilterSheet from '@/components/ui/FilterSheet';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import FriendSupportDetails from '@/components/friends/FriendSupportDetails';
import { playerSupportUnits } from '@/lib/community/supportUnits';
import FriendCard, { FriendSupports } from '@/components/friends/FriendCard';
import { avatarSources, profileArtPath } from '@/lib/account/portraits';
import { useQueryState } from '@/lib/hooks/useQueryState';
import { SERVERS } from '@/lib/account-import/yostar';
import type { SupportPlayer } from '@/lib/community/model';
import { withContentPage } from '@/lib/content/server';
import { useReleaseTable } from '@/lib/content/context';
import type { GameAccountMap } from '@/lib/planner/gameAccount';
import { DATA_DIALOG_TABLES, fillAccountMap } from '@/lib/content/dataDialogTables';
import type { FriendOperator } from '@/lib/account/friendCatalogue';
import styles from '@/components/community/Community.module.css';
import SupportAvailability from '@/components/community/SupportAvailability';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { COMMON_TEXT } from '@/components/ui/strings';
import { COMMUNITY_TEXT } from '@/components/community/strings';
import { useNoticeText, type Notice } from '@/components/community/notice';

type CommunityNotice = Notice<keyof typeof COMMUNITY_TEXT.messages>;

interface Props {operators:FriendOperator[]}
export default function SupportUnits({operators}:Props){
  const [query,setQuery]=useQueryState('operator'),[server,setServer]=useQueryState('server','en'),[elite,setElite]=useQueryState('elite'),[skill,setSkill]=useQueryState('skill'),[mastery,setMastery]=useQueryState('mastery');
  const [tag,setTag]=useQueryState('tag');
  const [minLevel,setMinLevel]=useQueryState('minLevel','1'),[maxLevel,setMaxLevel]=useQueryState('maxLevel','90');
  const router=useRouter();
  const text=useSiteText(COMMUNITY_TEXT),common=useSiteText(COMMON_TEXT),say=useNoticeText(COMMUNITY_TEXT),names=useOfficialRecordNames();
  const [filtersReady,setFiltersReady]=useState(false);
  // Query hooks apply URL filters in an effect. Fetch only after that render, so
  // a fast default response cannot expose an unfiltered support before hydration.
  useEffect(()=>{if(router.isReady)setFiltersReady(true);},[router.isReady]);
  const [rows,setRows]=useState<SupportPlayer[]>([]),[next,setNext]=useState<number|null>(null),[cursor,setCursor]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState<CommunityNotice|null>(null),[retry,setRetry]=useState(0),[copied,setCopied]=useState<CommunityNotice|null>(null);
  const [preview,setPreview]=useState<SupportPlayer|null>(null);
  const closePreview=useCallback(()=>setPreview(null),[]);
  const map=useReleaseTable<GameAccountMap>('game-account-map');
  const supportUnits=(row:SupportPlayer)=>playerSupportUnits(row,operators);
  const hold=useSwitchHold('community-supports');
  const catalogue=useMemo(()=>new Map(operators.map(op=>[normalizeForSearch(op.name),op])),[operators]);
  const selected=catalogue.get(normalizeForSearch(query.trim()));
  const choices=useMemo(()=>[...catalogue.values()].filter(op=>matchesSearch(op.name,tag.trim())).sort((a,b)=>searchRelevance(a.name,tag.trim())-searchRelevance(b.name,tag.trim())).slice(0,20),[catalogue,tag]);
  const filters=new URLSearchParams({server,tag:tag.trim(),operator:selected?.name??'',elite,skill,mastery,minLevel,maxLevel}).toString();
  useEffect(()=>{setCursor(0);},[filters]);
  useEffect(()=>{
    if(!filtersReady)return;
    const controller=new AbortController();
    if(query.trim()&&!selected){setBusy(false);setRows([]);setError({key:'supports.chooseOperator'});setNext(null);return;}
    if(!minLevel||!maxLevel||!Number.isInteger(Number(minLevel))||!Number.isInteger(Number(maxLevel))||Number(minLevel)<1||Number(maxLevel)>90||Number(minLevel)>Number(maxLevel)){setBusy(false);setRows([]);setNext(null);setError({key:'supports.levelRange'});return;}
    setBusy(true);setError(null);
    const timer=setTimeout(()=>{void fetch(`/api/community/supports?${filters}&cursor=${cursor}`,{signal:controller.signal,cache:'no-store'}).then(async response=>{const body=await response.json();if(!response.ok)throw Error(body.error);if(controller.signal.aborted)return;setRows(previous=>cursor?[...previous,...body.listings]:body.listings);setNext(body.next);}).catch(e=>{if(!controller.signal.aborted){setRows([]);setNext(null);const message=e?.message;setError(message==null?{key:'supports.loadFailed'}:message?{text:message}:null);}}).finally(()=>{if(!controller.signal.aborted)setBusy(false);});},250);
    return()=>{clearTimeout(timer);controller.abort();};
  },[filtersReady,filters,cursor,retry,query,selected,minLevel,maxLevel]);
  const reset=()=>{hold.capture();setQuery('');setTag('');setServer('en');setElite('');setSkill('');setMastery('');setMinLevel('1');setMaxLevel('90');};
  const active=[...Object.entries({server:server!=='en'&&Object.hasOwn(SERVERS,server)?common(`server.${server as keyof typeof SERVERS}`):'',elite:elite!==''?text('supports.tag.elite',{level:elite}):'',skill:skill?text('supports.tag.skill',{number:skill}):'',mastery:mastery!==''?text('supports.tag.mastery',{rank:mastery}):'',levels:minLevel!=='1'||maxLevel!=='90'?text('supports.tag.levels',{min:minLevel,max:maxLevel}):''})].filter(([,v])=>v).map(([key,label])=>({key,label,remove:()=>{hold.capture();if(key==='operator')setQuery('');if(key==='server')setServer('en');if(key==='elite')setElite('');if(key==='skill')setSkill('');if(key==='mastery')setMastery('');if(key==='levels'){setMinLevel('1');setMaxLevel('90');}}}));
  return <>
    <PageMeta title={text('supports.metaTitle')} description={text('supports.metaDescription')} path="/community/support-units" noindex />
    <PageHeader eyebrow={text('supports.eyebrow')} title={text('supports.title')} sub={text('supports.sub')}
      stickyActions actions={<div className={`${styles.filters} ${styles.supportToolbar}`}>
        <div className={styles.supportSearches}><SearchInput label={text('supports.search')} value={tag} onChange={value=>{hold.capture();setTag(value);}} placeholder={text('supports.searchPlaceholder')} suggestions={choices} getKey={op=>op.name} renderSuggestion={op=><span>{names.operatorName(op.name)}</span>} onPick={op=>{hold.capture();setQuery(op.name);setTag('');}} suggestLabel={text('supports.suggestions')} />
        </div>
        {selected&&<span className="filter-tag">{names.operatorName(selected.name)}<XButton dense label={text('supports.removeOperator',{name:names.operatorName(selected.name)})} onClick={()=>{hold.capture();setQuery('');}} /></span>}
        <FilterSheet controlsClassName={styles.filters} hold={hold} active={active} onReset={reset} controls={<div className={styles.filters}>
          <StyledSelect label={text('supports.server')} value={server} onChange={value=>{hold.capture();setServer(value);}} options={(Object.keys(SERVERS) as (keyof typeof SERVERS)[]).map(value=>({value,label:common(`server.${value}`)}))} />
          <StyledSelect label={text('supports.promotion')} value={elite} onChange={value=>{hold.capture();setElite(value);}} options={[{value:'',label:text('supports.anyPromotion')},...[0,1,2].map(v=>({value:String(v),label:text('supports.tag.elite',{level:v})}))]} />
          <div className={styles.range}><label htmlFor="support-min">{text('supports.level')}</label><input className="number-input" id="support-min" aria-label={text('supports.minLevel')} type="number" min={1} max={90} value={minLevel} onChange={e=>{hold.capture();setMinLevel(e.target.value);}} /><span>–</span><input className="number-input" aria-label={text('supports.maxLevel')} type="number" min={1} max={90} value={maxLevel} onChange={e=>{hold.capture();setMaxLevel(e.target.value);}} /></div>
          <StyledSelect label={text('supports.skill')} value={skill} onChange={value=>{hold.capture();setSkill(value);}} options={[{value:'',label:text('supports.anySkill')},...[1,2,3].map(v=>({value:String(v),label:text('supports.tag.skill',{number:v})}))]} />
          <StyledSelect label={text('supports.mastery')} value={mastery} onChange={value=>{hold.capture();setMastery(value);}} options={[{value:'',label:text('supports.anyMastery')},...[0,1,2,3].map(v=>({value:String(v),label:v?text('supports.tag.mastery',{rank:v}):text('supports.noMastery')}))]} />
          <button type="button" className="ghost btn-sm filter-reset-inline" onClick={reset}>{text('supports.resetFilters')}</button>
        </div>} />
      </div>} />
    <main>
      <div className={styles.supportMetaBar}>
        <div className={styles.supportMetaLead}>
          <span role="status" className={styles.supportCount}>{busy?text('supports.checking'):text(next!==null?'supports.playersMore':'supports.players',{count:rows.length})}</span>
          <span className="hint">{text('supports.recent')}</span>
          <InfoPopover label={text('supports.aboutLabel')}><p>{text('supports.about1')}</p><p>{text('supports.about2')}</p><p>{text('supports.about3')}</p><p>{text('supports.about4')}</p></InfoPopover>
        </div>
        <Link className="ghost btn-sm" href="/account?settings=community">{text('supports.share')}</Link>
      </div>
      {error?<p className={`notice notice-danger ${styles.supportAlert}`} role="alert"><span>{say(error)}</span><button type="button" className="ghost btn-sm" onClick={()=>setRetry(v=>v+1)}>{text('supports.retry')}</button></p>:!busy&&!rows.length?<div className={`panel ${styles.supportEmpty}`}><h2 className="entity-title entity-title-sm">{text('supports.noneTitle')}</h2><p className="hint">{text('supports.noneHint')}</p>{(selected||tag.trim()||active.length>0)&&<button type="button" className="ghost btn-sm" onClick={reset}>{text('supports.resetFilters')}</button>}</div>:null}
      <div className={styles.results} ref={hold.ref} style={hold.style}>
        {rows.map(row=>{
          const appearance=row.appearance,card=appearance?.nameCard??'nc_rhodes_default',variants=map.nameCardVariants?.[card];
          const strip=`${card}-strip${variants?`-${Math.min(appearance?.nameCardVariant??0,variants-1)}`:''}`;
          return <FriendCard key={row.id} name={row.friendTag}
          avatar={avatarSources(appearance??{},map.chars,new Map())[0]} background={profileArtPath('profile-namecards',strip)}
          metadata={<><span className="hint">{appearance?.level?text('supports.card.levelSlots',{server:common(`server.${row.server}`),level:appearance.level,slots:row.slots}):text('supports.card.slots',{server:common(`server.${row.server}`),slots:row.slots})}</span>{appearance&&<span className="hint">{text('supports.card.counts',{operators:appearance.operators,skins:appearance.skins})}</span>}<span className="hint">{text('supports.card.imported',{date:new Date(row.importedAt).toLocaleDateString()})}</span>{(row.fullReports>0||row.openReports>0)&&<span className="hint">{text('report.recent',{full:row.fullReports,open:row.openReports})}</span>}</>}
          onProfile={()=>setPreview(row)} profileLabel={text('supports.viewProfile',{tag:row.friendTag})}
          supports={<FriendSupports map={map} units={supportUnits(row)} />}
          actions={<>
          <button type="button" className="ghost btn-sm" aria-label={text('supports.copyTagLabel',{tag:row.friendTag})} onClick={()=>void navigator.clipboard.writeText(row.friendTag).then(()=>setCopied({key:'supports.copied',params:{tag:row.friendTag}})).catch(()=>setCopied({key:'supports.copyFailed'}))}>{text('supports.copyTag')}</button>
          <SupportAvailability row={row} onReport={result=>{
            const listing=row.id.split(':')[0];
            setRows(previous=>result.hidden?previous.filter(r=>r.id.split(':')[0]!==listing):previous.map(r=>r.id.split(':')[0]===listing?{...r,fullReports:result.fullReports,openReports:result.openReports}:r));
            if(result.hidden)setCopied({key:'supports.hidden'});
          }} />
        </>} />;})}
      </div>
      {next!==null&&!busy&&!error&&<LoadOnScroll shown={rows.length} total={rows.length+1} onMore={()=>setCursor(next)} />}
      <p role="status" className={styles.supportStatus}>{say(copied)}</p>
    </main>
    {preview&&<FriendSupportDetails name={preview.friendTag} units={supportUnits(preview)} map={map} operators={operators} onClose={closePreview} />}
  </>;
}
export const getStaticProps:GetStaticProps<Props>=withContentPage<Props>('/community/support-units',async()=>{
  const [{getAllOperators},{friendOperators}]=await Promise.all([import('@/lib/operators/operators'),import('@/lib/account/friendCatalogue')]);
  const map=await DATA_DIALOG_TABLES['game-account-map']();
  return {props:{operators:friendOperators(map,getAllOperators())}};
},{bundledWhenUnpublished:true,tables:{'game-account-map':DATA_DIALOG_TABLES['game-account-map']},finalize:fillAccountMap});
