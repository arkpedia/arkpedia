import { useEffect, useMemo, useState } from 'react';
import ImportDialog from '@/components/account/ImportDialog';
import SearchInput from '@/components/ui/SearchInput';
import StyledSelect from '@/components/ui/StyledSelect';
import LoadOnScroll from '@/components/ui/LoadOnScroll';
import XButton from '@/components/ui/XButton';
import InfoPopover from '@/components/ui/InfoPopover';
import { matchesSearch, searchRelevance } from '@/lib/search/searchNormalize';
import type { FriendOperator } from '@/lib/account/friendCatalogue';
import type { SupportPlayer } from '@/lib/community/model';
import { SERVERS } from '@/lib/account-import/yostar';
import { useReleaseTable } from '@/lib/content/context';
import type { GameAccountMap } from '@/lib/planner/gameAccount';
import { friendRequest } from '@/lib/friends/useSharedFriends';
import SharedFriendCard from './SharedFriendCard';
import { useSiteText } from '@/lib/i18n/useSiteText';
import { COMMON_TEXT } from '@/components/ui/strings';
import { useNoticeText } from '@/components/community/notice';
import { FRIENDS_TEXT } from './strings';
import { friendsNotice, type FriendsNotice } from './friendsNotice';
import styles from './Friends.module.css';

export default function FindFriends({operators,saved,onAdd,onOpen,onClose}:{operators:FriendOperator[];saved:string[];onAdd:(id:string)=>void;onOpen:(id:string)=>void;onClose:()=>void}) {
  const map=useReleaseTable<GameAccountMap>('game-account-map');
  const text=useSiteText(FRIENDS_TEXT),common=useSiteText(COMMON_TEXT),say=useNoticeText(FRIENDS_TEXT);
  const [query,setQuery]=useState(''),[operator,setOperator]=useState(''),[server,setServer]=useState('en');
  const [rows,setRows]=useState<(SupportPlayer&{collectionShared:boolean;supportsShared:boolean})[]>([]),[next,setNext]=useState<number|null>(null),[cursor,setCursor]=useState(0);
  const [busy,setBusy]=useState(false),[error,setError]=useState<FriendsNotice|null>(null),[message,setMessage]=useState<FriendsNotice|null>(null),[attempt,setAttempt]=useState(0);
  const choices=useMemo(()=>operators.filter(op=>matchesSearch(op.name,query.trim())).sort((a,b)=>searchRelevance(a.name,query.trim())-searchRelevance(b.name,query.trim())).slice(0,20),[operators,query]);
  const filters=new URLSearchParams({server,operator,tag:query.trim()}).toString();
  useEffect(()=>{setCursor(0);setRows([]);setNext(null);},[filters]);
  useEffect(()=>{
    const controller=new AbortController();setBusy(true);setError(null);
    const timer=setTimeout(()=>{void friendRequest<{listings:(SupportPlayer&{collectionShared:boolean;supportsShared:boolean})[];next:number|null}>(`?${filters}&cursor=${cursor}`,{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])})
      .then(result=>{if(!controller.signal.aborted){setRows(previous=>cursor?[...previous,...result.listings]:result.listings);setNext(result.next);}})
      .catch(reason=>{if(!controller.signal.aborted){setNext(null);setError(friendsNotice(reason,'find.loadFailed'));}})
      .finally(()=>{if(!controller.signal.aborted)setBusy(false);});},250);
    return()=>{clearTimeout(timer);controller.abort();};
  },[filters,cursor,attempt]);
  return <ImportDialog title={text('find.title')} onClose={onClose} className={styles.profileDialog}>
    <div className={`${styles.filters} ${styles.findFilters}`}>
      <SearchInput label={text('find.search')} value={query} onChange={setQuery} placeholder={text('find.placeholder')} suggestions={choices} getKey={op=>op.name} renderSuggestion={op=><span>{op.name}</span>} onPick={op=>{setOperator(op.name);setQuery('');}} suggestLabel={text('find.suggestions')} />
      <StyledSelect label={text('find.server')} value={server} onChange={setServer} options={Object.keys(SERVERS).map(value=>({value,label:common(`server.${value as keyof typeof SERVERS}`)}))} />
      {operator&&<span className="filter-tag">{operator}<XButton dense label={text('find.removeOperator',{operator})} onClick={()=>setOperator('')} /></span>}
      <InfoPopover label={text('find.aboutLabel')}><p>{text('find.about1')}</p><p>{text('find.about2')}</p><p>{text('find.about3')}</p></InfoPopover>
    </div>
    <p className={styles.findStatus} role="status">{busy?text('find.finding'):text('find.count',{count:rows.length})}</p>
    {error&&<div className={`notice notice-danger ${styles.errorRow}`} role="alert"><span>{say(error)}</span><button type="button" className="btn-sm ghost" onClick={()=>setAttempt(value=>value+1)}>{text('find.retry')}</button></div>}
    {!busy&&!error&&!rows.length&&<div className={`panel ${styles.statePanel}`}><p className={styles.stateEyebrow}>{text('find.emptyEyebrow')}</p><h3 className="entity-title entity-title-xs">{text('find.emptyTitle')}</h3><p className={styles.stateBody}>{text('find.empty')}</p></div>}
    <div className={styles.friendList}>{rows.map(row=><SharedFriendCard key={row.id} summary={{player:row,collectionShared:row.collectionShared,supportsShared:row.supportsShared,profileUpdatedAt:null}} map={map} operators={operators} onOpen={()=>onOpen(row.id)} actions={<>
      <button type="button" className="ghost btn-sm" aria-haspopup="dialog" onClick={()=>onOpen(row.id)}>{text('find.view')}</button>
      <button type="button" className="btn-sm" disabled={saved.includes(row.id)} onClick={()=>{try{onAdd(row.id);setMessage({key:'find.followed',params:{tag:row.friendTag}});}catch(reason){setError(friendsNotice(reason,'find.followFailed'));}}}>{saved.includes(row.id)?text('find.following'):text('find.follow')}</button>
    </>} />)}</div>
    {next!==null&&!busy&&!error&&<LoadOnScroll shown={rows.length} total={rows.length+1} onMore={()=>setCursor(next)} />}
    {message&&<p role="status">{say(message)}</p>}
  </ImportDialog>;
}
