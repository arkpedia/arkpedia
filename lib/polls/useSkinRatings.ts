import {useCallback,useEffect,useRef,useState} from 'react';
import type {SavedSkinRating,SkinRatingResult} from './skin-ratings';
import {usePollResults} from './usePollResults';
import {SaidError,saidOf,type Said} from '@/lib/i18n/said';

const isSkinResults=(data:SkinRatingResult)=>data?.version===2&&Array.isArray(data.ranking)&&Number.isFinite(data.raters)&&Number.isFinite(data.ratings);
const requestResults=(signal:AbortSignal)=>fetch('/api/cloud-account/polls/favourite-skins?mode=ratings&view=results',{credentials:'omit',cache:'no-store',signal});
export function useSkinRatingResults(enabled=true){
  return usePollResults(requestResults,isSkinResults,enabled);
}

/** Why ratings could not be read: the server's words, a failed read, or an outdated page. */
export type SkinRatingsError=Said<'loadFailed'|'reload'>;
/** Why one rating was not saved: the server's words, a refusal, or no connection. */
interface RatingError {said:Said<'notSaved'|'offline'>;current?:SavedSkinRating;profile?:boolean}
export function useSkinRatings(owner:string|null){
  const [loaded,setLoaded]=useState(false),[error,setError]=useState<SkinRatingsError|null>(null);
  const [saved,setSaved]=useState<Map<string,SavedSkinRating>>(new Map()),[draft,setDraft]=useState<Record<string,number|null>>({}),[failures,setFailures]=useState<Record<string,RatingError>>({}),[pending,setPending]=useState<Set<string>>(new Set());
  const savedRef=useRef(saved),locks=useRef(new Set<string>()),mounted=useRef(true),generation=useRef(0),read=useRef(0);
  const load=useCallback(async(signal?:AbortSignal)=>{
    if(!owner||locks.current.size)return;
    const version=generation.current,sequence=++read.current;
    const response=await fetch(`/api/cloud-account/polls/favourite-skins?mode=ratings&view=mine&owner=${encodeURIComponent(owner)}`,{cache:'no-store',signal});
    const data=await response.json().catch(()=>({}));
    if(!response.ok)throw data.error!=null?Error(data.error):new SaidError('loadFailed','Could not load ratings.');
    if(data.version!==2||!Array.isArray(data.mine))throw new SaidError('reload','Reload the page to use the new skin ratings.');
    if(!mounted.current||signal?.aborted||version!==generation.current||sequence!==read.current)return;
    const next=new Map<string,SavedSkinRating>(data.mine.map((row:SavedSkinRating)=>[row.skin,row]));
    savedRef.current=next;setSaved(next);setLoaded(true);setError(null);
  },[owner]);
  useEffect(()=>{
    mounted.current=true;
    if(!owner)return ()=>{mounted.current=false;};
    const controller=new AbortController();let loading=false;
    const refresh=()=>{if(document.hidden||loading)return;loading=true;void load(controller.signal).catch(e=>{if(!controller.signal.aborted)setError(saidOf<'loadFailed'|'reload'>(e,'loadFailed'));}).finally(()=>{loading=false;});};
    refresh();const timer=setInterval(refresh,30000);window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
    return()=>{mounted.current=false;controller.abort();clearInterval(timer);window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
  },[load,owner]);
  const save=async(skin:string,rating:number|null)=>{
    if(!owner||!loaded||locks.current.has(skin))return;
    locks.current.add(skin);generation.current++;setPending(new Set(locks.current));setDraft(prev=>({...prev,[skin]:rating}));setFailures(prev=>{const next={...prev};delete next[skin];return next;});
    try{
      const response=await fetch('/api/cloud-account/polls/favourite-skins?mode=ratings',{method:rating===null?'DELETE':'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner,skin,rating,revision:savedRef.current.get(skin)?.revision??0})});
      const data=await response.json().catch(()=>({}));if(!mounted.current)return;
      if(!response.ok){setFailures(prev=>({...prev,[skin]:{said:data.error!=null?{text:data.error}:{kind:'notSaved'},profile:response.status===428,...(data.current?{current:data.current}:{})}}));return;}
      const next=new Map(savedRef.current);next.set(skin,data);savedRef.current=next;setSaved(next);setDraft(prev=>{const next={...prev};delete next[skin];return next;});
    }catch{if(mounted.current)setFailures(prev=>({...prev,[skin]:{said:{kind:'offline'}}}));}
    finally{locks.current.delete(skin);generation.current++;if(mounted.current)setPending(new Set(locks.current));}
  };
  const retry=useCallback(()=>{
    return load().catch(e=>{
      if(mounted.current)setError(saidOf<'loadFailed'|'reload'>(e,'loadFailed'));
    });
  },[load]);
  const reloadSaved=(skin:string)=>{
    const current=failures[skin]?.current;if(!current)return;
    const next=new Map(savedRef.current);next.set(skin,current);savedRef.current=next;setSaved(next);
    setDraft(prev=>{const next={...prev};delete next[skin];return next;});setFailures(prev=>{const next={...prev};delete next[skin];return next;});
  };
  return {error,saved,draft,failures,pending,load,retry,save,reloadSaved,ready:!owner||loaded};
}
