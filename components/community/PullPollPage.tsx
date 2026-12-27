import PollTiming from '@/components/community/PollTiming';
import PollGate from '@/components/community/PollGate';
import type { PublicPoll } from '@/lib/polls/settings';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ENDFIELD_DRAFT, ENDFIELD_POLL, ENDFIELD_SOURCE } from '@/lib/polls/endfield';
import ExternalLinkIcon from '@/components/ui/ExternalLinkIcon';
import PageHeader from '@/components/ui/PageHeader';
import OperatorGameIcon from '@/components/operators/OperatorGameIcon';
import {useAccountActions} from '@/components/account/AccountActions';
import {PULL_POLL_SUBMISSION,PULL_POLL_SUBMIT_PARAM,SUBMISSION_TTL,submissionIntent,submissionReturnPath,type PollSubmissionIntent} from '@/lib/polls/pull-poll-submission';
import {readPollOwnedPotentials,useOwnedPotentials} from '@/lib/polls/useOwnedPotentials';
import SegmentedControl from '@/components/ui/SegmentedControl';
import Tabs,{tabPanelProps} from '@/components/ui/Tabs';
import PullPollResults from '@/components/community/PullPollResults';
import PullPollShareImage from '@/components/community/PullPollShareImage';
import {BannerArt,OperatorTile,useBannerTitle} from '@/components/community/PullPollVisuals';
import {emptyPullPlan,plannerIntoPoll,pollIntoPlanner,PULL_POLL_SYNC,PULL_PLAN_EVENT} from '@/lib/polls/pull-poll-sync';
import ImportDialog from '@/components/account/ImportDialog';
import ProviderIcon from '@/components/account/ProviderIcon';
import { ApplicationImage, ContentImg, type ApplicationAsset } from '@/components/content/ContentImage';
import endfieldItems from '@/config/endfield-poll-items.json';
import { useSwitchHold } from '@/components/ui/useSwitchHold';
import { useQueryRecord } from '@/lib/hooks/useQueryState';
import { useCloudSync } from '@/lib/cloud-account/SyncProvider';
import { accountClient } from '@/lib/cloud-account/client';
import { nativeAccountAuth, nativeSignIn } from '@/lib/cloud-account/native-client';
import { formatDayMonthYear } from '@/lib/pulls/format';
import { parsePullPlan, PULL_PLAN_KEY, MAX_PLAN_FILE_SIZE } from '@/lib/pulls/plan';
import { useReaderClock } from '@/lib/time/readerClock';
import { bannerChoice, decodeBallot, importGoals, currentBallot, constrainOwned, activePollBanners, PULL_POLL_DRAFT, pullIntent, pullWant, setBannerChoice, walletMood, type PollPortrait, type Ballot, type PollBanner, type Want } from '@/lib/polls/pull-poll';
import {ownedBannerIds,selectedOwnedOperators,skippedFeaturedOperators,skippedOperators,type OwnedOperatorChoices} from '@/lib/polls/pull-poll-owned';
import styles from '@/components/community/PullPoll.module.css';
import { useSiteLocale, useSiteText } from '@/lib/i18n/useSiteText';
import { withNodes } from '@/lib/i18n/messageNodes';
import { useOfficialRecordNames } from '@/lib/i18n/useOfficialRecordNames';
import { POLLS_TEXT } from '@/components/community/strings';
import { NoticeError, noticeOf, useNoticeText, type Notice } from '@/components/community/notice';
import { SaidError } from '@/lib/i18n/said';

type PollsKey = keyof typeof POLLS_TEXT.messages;
type PollNotice = Notice<PollsKey>;
/** A planner sync's failure: a full planner is said in the reader's language (lib/polls/pull-poll-sync.ts). */
const syncNotice = (error: unknown, fallback: PollsKey): PollNotice | null =>
  error instanceof SaidError && error.kind === 'plannerFull' ? { key: 'notice.plannerFull' } : noticeOf<PollsKey>(error, fallback);

export interface PullPollProps { banners: PollBanner[]; now: number; portraits?:Record<string,PollPortrait> }
type Edition = 'pull-or-skip' | typeof ENDFIELD_POLL;
type PageProps = PullPollProps & {edition?: Edition; children: ReactNode};
function requestBallot(edition: Edition, options: RequestInit) {
  return edition === ENDFIELD_POLL
    ? fetch('/api/cloud-account/polls/endfield-pull-or-skip', options)
    : fetch('/api/cloud-account/polls/pull-or-skip', options);
}
function PollItemIcon({endfield, item}: {endfield: boolean; item: 'permit' | 'currency'}) {
  if (endfield) {
    return <ApplicationImage asset={endfieldItems[item] as ApplicationAsset} alt="" width={22} height={22}/>;
  }
  const src = item === 'permit' ? '/material-icons/Headhunting%20Permit.webp' : '/material-icons/Orundum.webp';
  return <ContentImg src={src} alt="" width={22} height={22}/>;
}
export default function PullPollPage(props: PageProps) {
  const sync = useCloudSync();
  return <PollGate id={props.edition ?? 'pull-or-skip'} allowClosed>{policy => <PullPoll policy={policy} key={`${props.edition ?? 'pull-or-skip'}:${sync.remote?.user.id ?? 'anonymous'}`} {...props} owner={sync.remote?.user.id ?? null}/>}</PollGate>;
}
const QUERY_DEFAULTS = { view: '', display: 'simple' } as const;
const emptyPortraits: Record<string, PollPortrait> = {};
function clearSubmissionIntent(submissionKey: string) {
  try { sessionStorage.removeItem(submissionKey); } catch { /* private mode / disabled storage */ }
}
function PullPoll({policy,banners,now,owner,portraits=emptyPortraits,edition='pull-or-skip',children}:PageProps & {policy:PublicPoll;owner:string|null}) {
  const endfield = edition === ENDFIELD_POLL;
  const path = endfield ? '/polls/endfield-pull-or-skip' : '/polls/pull-or-skip';
  const draftKey = endfield ? ENDFIELD_DRAFT : PULL_POLL_DRAFT;
  const submissionKey = endfield ? 'arkpedia.endfield-pull-poll.submit.v1' : PULL_POLL_SUBMISSION;
  const router = useRouter(), sync = useCloudSync(), accountActions=useAccountActions();
  const text = useSiteText(POLLS_TEXT), say = useNoticeText(POLLS_TEXT), bannerTitle = useBannerTitle(), officialNames = useOfficialRecordNames();
  const locale = useSiteLocale();
  const operatorName = (name:string) => officialNames.operatorName(name);
  const [filters,setFilters] = useQueryRecord(QUERY_DEFAULTS);
  const [ballot,setBallot] = useState<Ballot>({}), [hydrated,setHydrated] = useState(false);
  const [storageError,setStorageError] = useState<PollNotice|null>(null), [notice,setNotice] = useState<PollNotice|null>(null);
  const [revision,setRevision] = useState(0), [ready,setReady] = useState(false), [error,setError] = useState<PollNotice|null>(null), [reload,setReload] = useState(0);
  const [working,setWorking] = useState(false), [prompt,setPrompt] = useState(false), [importing,setImporting] = useState(false);
  const [success,setSuccess]=useState(false);
  const [submitted,setSubmitted] = useState(''),[continuation,setContinuation]=useState<PollSubmissionIntent|null>(null);
  const [submittedOwned,setSubmittedOwned]=useState<OwnedOperatorChoices>({});
  const [ownership,setOwnership]=useState<OwnedOperatorChoices>({});
  const mounted=useRef(false);useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const [expanded,setExpanded]=useState<Record<string,boolean>>({}),[linked,setLinked]=useState(false),[syncDismissed,setSyncDismissed]=useState(false),[imageOpen,setImageOpen]=useState(false);
  const owned=useOwnedPotentials(portraits);
  const ballotRef=useRef(ballot);ballotRef.current=ballot;
  const file = useRef<HTMLInputElement>(null), hadDraft = useRef(false), edited = useRef(false), request = useRef(false);
  const hold = useSwitchHold('pull-poll'), clock = useReaderClock(now,{onFocus:true,tickMs:1000});
  const ballotTime = !policy.open && policy.closesAt !== null ? policy.closesAt - 1 : clock;
  const active = activePollBanners(banners,ballotTime);
  const visible = endfield ? active : [...active].sort((a,b)=>a.start.localeCompare(b.start,'en')||a.id.localeCompare(b.id,'en'));
  const results = policy.results && (filters.view === 'results' || (!policy.open && filters.view !== 'vote')), detailed = filters.display === 'detailed';
  const answered = visible.filter(b => Object.keys(ballot[b.id] ?? {}).length).length;
  const eligibleOwnership = endfield?[]:visible.map(banner=>({banner,names:skippedOperators(banner,ballot[banner.id])})).filter(row=>row.names.length);
  const currentOwnership = selectedOwnedOperators(active,ballot,owned,submittedOwned);
  const ownedBanners = ownedBannerIds(active,ballot,currentOwnership);
  const dirty = JSON.stringify(ballot) !== submitted || Object.entries(currentOwnership).some(([id,names])=>names.some(name=>!submittedOwned[id]?.includes(name)));
  const ownershipChanged = eligibleOwnership.some(({banner:{id},names})=>
    names.some(name=>!!ownership[id]?.includes(name)!==!!submittedOwned[id]?.includes(name)));
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) { hadDraft.current = true; const draft=currentBallot(JSON.parse(raw),banners);ballotRef.current=draft;setBallot(draft); }
      if(!endfield && localStorage.getItem(PULL_POLL_SYNC)==='1'&&!window.location.hash.includes('plan=')){const plan=localStorage.getItem(PULL_PLAN_KEY);if(plan){const next=plannerIntoPoll(ballotRef.current,parsePullPlan(plan),banners);ballotRef.current=next;setBallot(next);setLinked(true);}}
    } catch { setStorageError({key:'notice.draftUnreadable'}); }
    try {
      const shared = new URLSearchParams(window.location.hash.slice(1)).get('plan');
      if (shared) { setBallot(decodeBallot(shared,banners)); edited.current = true; setNotice({key:'notice.sharedLoaded'}); }
    } catch { setNotice({key:'notice.sharedFailed'}); }
    const params=new URLSearchParams(window.location.search),nonce=params.get(PULL_POLL_SUBMIT_PARAM);
    if(nonce){
      let pending:PollSubmissionIntent|null=null;try{pending=submissionIntent(sessionStorage.getItem(submissionKey),nonce,activePollBanners(banners));}catch{ pending = null; /* unavailable or malformed sessionStorage */ }
      if(pending){ballotRef.current=pending.choices;setBallot(pending.choices);hadDraft.current=true;}
      if(params.get('signin')==='failed'||!pending){clearSubmissionIntent(submissionKey);setNotice({key:params.get('signin')==='failed'?'notice.signInFailed':'notice.expired'});}
      else setContinuation(pending);
    }
    setHydrated(true);
  },[banners,draftKey,submissionKey,endfield]);
  useEffect(() => {
    if (!hydrated || storageError) return;
    try { localStorage.setItem(draftKey,JSON.stringify(ballot)); }
    catch { setStorageError({key:'notice.storageUnavailable'}); }
  },[ballot,hydrated,storageError,draftKey]);
  useEffect(() => {
    const abort = new AbortController();
    void requestBallot(edition,{credentials:'same-origin',cache:'no-store',signal:abort.signal}).then(async response => {
      const result = await response.json();
      if (!response.ok) throw result.error != null ? Error(result.error) : new NoticeError<PollsKey>({key:'error.unavailable'});
      if (result.owner !== owner) throw new NoticeError<PollsKey>({key:'error.accountChanged'});
      setRevision(result.revision); setReady(true); setSubmitted(JSON.stringify(result.choices));
      setSubmittedOwned(result.ownedOperators??Object.fromEntries(banners.filter(b=>result.ownedBanners?.includes(b.id))
        .map(b=>[b.id,skippedFeaturedOperators(b,result.choices[b.id])])));
      if (!edited.current && !hadDraft.current && Object.keys(result.choices).length) setBallot(currentBallot(result.choices,banners));
    }).catch(e => { if (!abort.signal.aborted) setError(noticeOf<PollsKey>(e,'error.loadEntry')); });
    return () => abort.abort();
  },[owner,banners,reload,edition]);
  useEffect(()=>{
    if(!linked||!hydrated)return;
    const receive=()=>{try{const raw=localStorage.getItem(PULL_PLAN_KEY);if(!raw)return;const next=plannerIntoPoll(ballotRef.current,parsePullPlan(raw),banners,owned);if(JSON.stringify(next)!==JSON.stringify(ballotRef.current)){edited.current=true;ballotRef.current=next;setBallot(next);}}catch{setNotice({key:'notice.plannerUnreadable'});setLinked(false);}};
    const storage=(event:StorageEvent)=>{if(event.key===PULL_PLAN_KEY)receive();};
    receive();window.addEventListener(PULL_PLAN_EVENT,receive);window.addEventListener('storage',storage);window.addEventListener('focus',receive);window.addEventListener('arkpedia:cloud-restored',receive);
    return()=>{window.removeEventListener(PULL_PLAN_EVENT,receive);window.removeEventListener('storage',storage);window.removeEventListener('focus',receive);window.removeEventListener('arkpedia:cloud-restored',receive);};
  },[linked,hydrated,banners,owned]);
  useEffect(()=>{if(!endfield && hydrated)try{localStorage.setItem(PULL_POLL_SYNC,linked?'1':'0');}catch{ /* best-effort planner link persistence */ }},[linked,hydrated,endfield]);
  useEffect(()=>{
    const receive=()=>{const encoded=new URLSearchParams(window.location.hash.slice(1)).get('plan');if(!encoded)return;try{const next=decodeBallot(encoded,banners);edited.current=true;ballotRef.current=next;setBallot(next);setLinked(false);setNotice({key:'notice.sharedLoaded'});}catch{setNotice({key:'notice.sharedFailed'});}};
    window.addEventListener('hashchange',receive);return()=>window.removeEventListener('hashchange',receive);
  },[banners]);
  useEffect(()=>{if(!hydrated)return;setBallot(previous=>{const next=constrainOwned(currentBallot(previous,activePollBanners(banners,ballotTime)),owned);if(JSON.stringify(next)===JSON.stringify(previous))return previous;ballotRef.current=next;return next;});},[owned,hydrated,ballot,banners,ballotTime]);
  function writePlanner(next:Ballot){
    const raw=localStorage.getItem(PULL_PLAN_KEY),plan=raw?parsePullPlan(raw):emptyPullPlan();
    localStorage.setItem(PULL_PLAN_KEY,JSON.stringify(pollIntoPlanner(plan,next,visible,owned)));window.dispatchEvent(new Event(PULL_PLAN_EVENT));
  }
  function change(next:Ballot) { next=constrainOwned(next,owned); const removed=Object.keys(ballotRef.current).filter(id=>!next[id]);edited.current = true; ballotRef.current=next;setBallot(next); setNotice(null);if(linked)try{writePlanner({...Object.fromEntries(removed.map(id=>[id,{}])),...next});}catch(e){setLinked(false);setNotice(syncNotice(e,'notice.syncPaused'));} }
  function linkPlanner(){
    try{const raw=localStorage.getItem(PULL_PLAN_KEY),plan=raw?parsePullPlan(raw):emptyPullPlan();const next=plan.goals.length?plannerIntoPoll(ballotRef.current,plan,visible,owned):ballotRef.current;ballotRef.current=next;setBallot(next);edited.current=true;writePlanner(next);setLinked(true);setNotice({key:'notice.synced'});}
    catch(e){setNotice(syncNotice(e,'notice.syncFailed'));}
  }
  function chooseBanner(banner:PollBanner,choice:string){
    if(bannerChoice(ballot[banner.id],banner,owned)===choice){const next={...ballot};delete next[banner.id];change(next);}
    else change(setBannerChoice(ballot,banner,choice,owned));
  }
  function chooseOperator(banner:PollBanner,name:string,want:Want){
    if(want>0&&want<=(owned[name]??0))return;
    const choices={...ballot[banner.id]};if(choices[name]===want)delete choices[name];else choices[name]=want;
    const next={...ballot};if(Object.keys(choices).length)next[banner.id]=choices;else delete next[banner.id];change(next);
  }
  function importPlan(raw:string) {
    try {
      const imported = importGoals(parsePullPlan(raw).goals,active,owned);
      if (!Object.keys(imported).length) throw new NoticeError<PollsKey>({key:'import.noMatch'});
      change({...ballot,...imported}); setNotice({key:'import.imported',params:{count:Object.keys(imported).length}}); setImporting(false);
    } catch(e) { setNotice(noticeOf<PollsKey>(e,'import.failed')); }
  }
  async function share() {
    try {
      const url = new URL(path,window.location.origin);
      await navigator.clipboard.writeText(url.href); setNotice({key:'notice.linkCopied'});
    } catch { setNotice({key:'notice.copyFailed'}); }
  }
  async function submit(choices=ballot,selection=ownership) {
    if (!policy.open || request.current || !ready) return;
    request.current = true; setSuccess(false);setContinuation(null);clearSubmissionIntent(submissionKey);setWorking(true); setError(null);
    const active = activePollBanners(banners), roster = readPollOwnedPotentials(portraits);
    const sent = constrainOwned(currentBallot(choices,active),roster);
    // The selection already includes roster matches. A restore during login must not add unreviewed ownership.
    const ownedOperators=endfield?{}:selectedOwnedOperators(active,sent,{},selection);
    ballotRef.current=sent;setBallot(sent);
    try {
      const response = await requestBallot(edition,{method:'PUT',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({owner,revision,choices:sent,ownedBanners:ownedBannerIds(active,sent,ownedOperators),...(!endfield&&{ownedOperators})})});
      const result = await response.json();
      if (!response.ok) { if(response.status===409){setReady(false);setPrompt(false);} throw result.error != null ? Error(result.error) : new NoticeError<PollsKey>({key:'error.submit'}); }
      setRevision(result.revision); setSubmitted(JSON.stringify(sent)); setSubmittedOwned(result.ownedOperators??ownedOperators); setNotice({key:owner?'notice.submittedAccount':'notice.submittedAnonymous'}); setPrompt(false);setSuccess(true);if(owner&&router.query[PULL_POLL_SUBMIT_PARAM])void accountActions.close([PULL_POLL_SUBMIT_PARAM]).catch(()=>{ /* query cleanup is non-critical */ });
    } catch(e) { setError(noticeOf<PollsKey>(e,'error.submission')); }
    finally { setWorking(false); request.current = false; }
  }
  async function login(provider:'google'|'discord') {
    setWorking(true); setError(null);
    try {
      const choices=constrainOwned(currentBallot(ballotRef.current,activePollBanners(banners)),readPollOwnedPotentials(portraits));
      const nonce=crypto.randomUUID(),intent:PollSubmissionIntent={nonce,createdAt:clock,choices,ownedOperators:selectedOwnedOperators(active,choices,{},ownership)};
      sessionStorage.setItem(submissionKey,JSON.stringify(intent));localStorage.setItem(draftKey,JSON.stringify(choices));
      const returnPath=submissionReturnPath(router.asPath,nonce);
      const native = nativeAccountAuth();
      if (native) {
        sync.pause();
        try { const path = await nativeSignIn(native,provider,'sign-in',returnPath); await router.replace(path,undefined,{scroll:false}); }
        finally { await sync.resume(); }
      } else {
        const result = await accountClient.signIn.social({provider,callbackURL:returnPath,errorCallbackURL:submissionReturnPath(router.asPath,nonce,true)});
        if (result.error) throw new NoticeError<PollsKey>({key:'error.signInStart'});
      }
    } catch(e) { clearSubmissionIntent(submissionKey);setError(noticeOf<PollsKey>(e,'error.signIn')); }
    finally { setWorking(false); }
  }
  useEffect(()=>{
    if(continuation&&owner&&hydrated&&ready&&router.isReady&&sync.status==='setup'&&!sync.remote?.profile&&router.query.account!=='welcome'){
      setContinuation(null);clearSubmissionIntent(submissionKey);setNotice({key:'notice.setupCancelled'});
    }
  },[continuation,owner,hydrated,ready,router.isReady,router.query.account,sync.status,sync.remote?.profile,submissionKey]);
  const submitRef=useRef(submit);submitRef.current=submit;
  useEffect(()=>{
    if(!continuation)return;
    if(!policy.open){setContinuation(null);clearSubmissionIntent(submissionKey);return;}
    if(!owner||!hydrated||!ready||!router.isReady||!sync.remote?.profile||!sync.remote.syncReviewed||!['ready','paused'].includes(sync.status))return;
    setContinuation(null);
    if(clock-continuation.createdAt>SUBMISSION_TTL){clearSubmissionIntent(submissionKey);setNotice({key:'notice.expired'});return;}
    void accountActions.close().then(()=>{if(mounted.current)void submitRef.current(continuation.choices,continuation.ownedOperators??submittedOwned);}).catch(()=>setNotice({key:'notice.finishSubmitting'}));
  },[continuation,policy.open,owner,hydrated,ready,router.isReady,sync.remote?.profile,sync.remote?.syncReviewed,sync.status,accountActions,clock,submissionKey,submittedOwned]);
  function closeSubmission(){setPrompt(false);setContinuation(null);clearSubmissionIntent(submissionKey);}
  function openSubmission(){
    if(!policy.open)return;
    if(owner&&!eligibleOwnership.length){void submit(ballot,currentOwnership);return;}
    setOwnership(currentOwnership);
    setPrompt(true);
  }
  function markOwned(id:string,name:string,checked:boolean){
    setOwnership(previous=>({...previous,[id]:checked?[...(previous[id]??[]),name]:(previous[id]??[]).filter(operator=>operator!==name)}));
  }
  const displayControl = <SegmentedControl label={text('page.display')} value={detailed?'detailed':'simple'} onChange={display=>{hold.capture();setFilters({display});}} options={[{value:'simple',label:text('page.simple')},{value:'detailed',label:text('page.detailed')}]}/>;
  const closedEndfield = endfield && !policy.open;
  return <>
    {children}
    <PageHeader className={endfield ? 'endfield-poll' : undefined} slim back={{href:'/polls',label:text('gate.back')}} eyebrow={endfield ? text('page.eyebrowEndfield') : text('gate.eyebrow')} title={text(`name.${edition}`)} sub={closedEndfield ? text(policy.results ? 'page.closed' : 'gate.closed') : endfield ? text('page.subEndfield') : text('page.sub')}/>
    <main className={endfield ? `${styles.page} endfield-poll` : styles.page}>
      {policy.open && <PollTiming poll={policy}/>}
      {policy.open && filters.view === 'results' && !policy.results && <p className="notice">{text('page.resultsHidden')}</p>}
      {!policy.open && !endfield && <p className="notice">{text(policy.results ? 'page.closed' : 'gate.closed')}</p>}
      {policy.results && <Tabs label={text('page.sections')} id="pull-poll" value={results?'results':'vote'} onChange={view=>{hold.capture();setFilters({view:policy.open&&view==='vote'?'':view});}} options={[{value:'vote',label:text('page.yourPicks')},{value:'results',label:text('page.results')}]}/>}
      {results&&!endfield&&<div className={styles.viewTools}>{displayControl}</div>}
      {results?<section {...(policy.results ? tabPanelProps('pull-poll','results') : {})}><PullPollResults banners={visible} portraits={portraits} ballot={ballot} detailed={detailed} owned={owned} ownedBanners={ownedBanners} edition={edition} closed={!policy.open} displayControl={displayControl}/></section>:<section {...(policy.results ? tabPanelProps('pull-poll','vote') : {})}>
        <div className={styles.key} aria-label={text('page.howToVote')}>
          <span data-choice="pull"><PollItemIcon endfield={endfield} item="permit"/><b>{text('choice.pull')}</b>{endfield ? text('key.pullEndfield') : text('key.pull')}</span>
          <span data-choice="maybe"><b>{text('choice.maybe')}</b>{text('key.maybe')}</span>
          <span data-choice="skip"><PollItemIcon endfield={endfield} item="currency"/><b>{text('choice.skip')}</b>{endfield ? text('key.skipEndfield') : text('key.skip')}</span>
          {endfield ? <a className="ghost btn-sm" href={ENDFIELD_SOURCE} target="_blank" rel="noreferrer">{text('page.officialReveal')} <ExternalLinkIcon/></a> : <button className="ghost btn-sm" onClick={()=>setImporting(true)} disabled={!hydrated}>{text('page.importPlan')}</button>}
        </div>
        {!endfield && (!syncDismissed||linked)&&<div className={styles.sync} data-linked={linked}>
          <b className={styles.syncIcon} aria-hidden="true">⟲</b><span><strong>{linked?text('sync.linked'):text('sync.ask')}</strong>{linked?text('sync.linkedHint'):text('sync.askHint')}</span>
          {linked?<><Link className="ghost btn-sm" href="/pull-planner">{text('sync.open')}</Link><button className="ghost btn-sm" onClick={()=>setLinked(false)}>{text('sync.stop')}</button></>:<><button className="primary btn-sm" onClick={linkPlanner} disabled={!hydrated}>{text('sync.yes')}</button><button className="ghost btn-sm" onClick={()=>setSyncDismissed(true)}>{text('sync.notNow')}</button></>}
        </div>}
        {storageError&&<p className="notice notice-danger" role="alert">{say(storageError)}</p>}
        {notice&&<p className="notice" role="status">{say(notice)}</p>}
        {error&&<p className="notice notice-danger notice-action" role="alert"><span>{text('page.errorDraft',{error:say(error)})}</span><button className="ghost btn-sm" onClick={()=>{setReady(false);setError(null);setReload(value=>value+1);}}>{text('page.refresh')}</button></p>}
        <div ref={hold.ref} style={hold.style} className={styles.banners}>
          {visible.map((banner,index)=>{const choices=ballot[banner.id],verdict=bannerChoice(choices,banner,owned),pullSelected=pullIntent(choices)==='pull',open=!!expanded[banner.id];return <article key={banner.id} className={`${styles.banner} poll-banner-surface`} data-artwork-only={banner.artwork ? true : undefined} data-verdict={verdict} aria-label={officialNames.bannerName(banner.name)}>
            <BannerArt banner={banner} choices={choices} portraits={portraits} owned={owned}/>
            {!banner.artwork && <div className={styles.identity}><div><h2 className="entity-title entity-title-sm entity-title-name">{bannerTitle(banner)}</h2><div className="hint"><time dateTime={banner.start}>{formatDayMonthYear(banner.start, locale)}</time> – <time dateTime={banner.end}>{formatDayMonthYear(banner.end, locale)}</time>{banner.estimated?text('banner.estimated'):''}</div></div>
              <div className={styles.portraits}>{banner.operators.map(name=><OperatorTile key={name} name={name} want={ballot[banner.id]?.[name]} portraits={portraits} owned={owned[name]} reportedOwned={currentOwnership[banner.id]?.includes(name)}/>)}{!banner.operators.length&&<span className="hint">{text('banner.classified')}</span>}</div>
            </div>}
            <div className={styles.bannerActions}>
              <div className="poll-choice-group" role="group" aria-label={text('banner.plan',{banner:officialNames.bannerName(banner.name)})}>{(['pull','maybe','skip'] as const).map(choice=><button key={choice} type="button" data-choice={choice} aria-pressed={choice==='pull'?pullSelected:verdict===choice} disabled={choice==='pull'&&banner.operators.length>0&&banner.operators.every(name=>pullWant(banner,name)<=0||(owned[name]??0)>=6)} onClick={()=>chooseBanner(banner,choice)}>{choice==='pull'&&<PollItemIcon endfield={endfield} item="permit"/>}{text(`choice.${choice}`)}</button>)}</div>
              {!!banner.operators.length&&<button className={`ghost ${styles.expand}`} aria-label={text('banner.potentialsFor',{banner:bannerTitle(banner)})} aria-expanded={open} aria-controls={`pull-banner-detail-${index}`} onClick={()=>{hold.capture();setExpanded(prev=>({...prev,[banner.id]:!open}));}}>{text('banner.potentials')} <span aria-hidden="true">{open?'▴':'▾'}</span></button>}
            </div>
            {open&&<div id={`pull-banner-detail-${index}`} className={styles.details}>{banner.operators.map(name=>{
              const want=ballot[banner.id]?.[name];return <div key={name} className={styles.operator}><OperatorTile name={name} want={ballot[banner.id]?.[name]} portraits={portraits} small owned={owned[name]} reportedOwned={currentOwnership[banner.id]?.includes(name)}/><strong className={styles.operatorName}>{operatorName(name)}</strong><div className={styles.pips}>
                <div className="poll-choice-group" role="group" aria-label={text('banner.interest',{name:operatorName(name),banner:bannerTitle(banner)})}><button data-choice="skip" aria-pressed={want===0} onClick={()=>chooseOperator(banner,name,0)}>{text('want.dontWant')}</button><button data-choice="maybe" aria-pressed={want===-1} onClick={()=>chooseOperator(banner,name,-1)}>{text('want.niceToHave')}</button></div>
                <div className="poll-choice-group" role="group" aria-label={text('banner.potentialFor',{name:operatorName(name),banner:bannerTitle(banner)})}>{([1,2,3,4,5,6] as Want[]).map(p=><button key={p} aria-pressed={want===p} aria-label={text('banner.potentialLevel',{level:p,name:operatorName(name)})} title={text('want.potential',{level:p})} disabled={p<=(owned[name]??0)} onClick={()=>chooseOperator(banner,name,p)}><OperatorGameIcon essential={`Potential ${p}`} label={text('want.potential',{level:p})} size={16}/>{`P${p}`}</button>)}</div>
              </div></div>;
            })}</div>}
          </article>;})}
          {!visible.length&&<p className="notice">{text('banner.none')}</p>}
        </div>
        <div className={styles.dock} role="region" aria-label={text('dock.label')}><div className={styles.dockInner}>
          <div className={styles.meter}><span className={styles.meterTitle}>{text('dock.answered',{answered,total:visible.length})}</span><span className={styles.mood}>{text(`mood.${walletMood(ballot,owned)}`)}</span></div>
          <span className={styles.saveStatus} role="status">{!hydrated?text('dock.loading'):storageError?text('dock.attention'):revision&&!dirty?text('dock.submitted'):linked?text('dock.synced'):text('dock.saved')}</span>
          <button className="ghost btn-sm" aria-label={text('dock.copyLink')} onClick={()=>void share()} disabled={!hydrated}>⧉ <span>{text('dock.copyLink')}</span></button>
          <button className="ghost btn-sm" aria-label={text('dock.saveImage')} onClick={()=>setImageOpen(true)} disabled={!hydrated||!answered}>▣ <span>{text('dock.saveImage')}</span></button>
          <button className="primary btn-sm" disabled={!policy.open||working||sync.status==='loading'||!ready||!answered||(!dirty&&!eligibleOwnership.length)} title={!policy.open ? text('page.closed') : undefined} onClick={openSubmission}>{working?text('dock.sending'):revision?text('dock.update'):text('dock.send')}</button>
        </div></div>
      </section>}
      {success&&<ImportDialog title={text('success.title')} className={styles.submissionSuccess} onClose={()=>setSuccess(false)}><p>{text('success.body')}</p><button type="button" className="primary btn-sm" autoFocus onClick={()=>setSuccess(false)}>{text('success.done')}</button></ImportDialog>}
      {imageOpen&&<PullPollShareImage banners={visible} ballot={ballot} portraits={portraits} owned={owned} ownedBanners={ownedBanners} onClose={()=>setImageOpen(false)}/>}
      {importing&&<ImportDialog title={text('import.title')} onClose={()=>setImporting(false)}><p>{text('import.body')}</p><div className={styles.actions}><button className="primary btn-sm" onClick={()=>{try{const raw=localStorage.getItem(PULL_PLAN_KEY);if(!raw)throw new NoticeError<PollsKey>({key:'import.noPlan'});importPlan(raw);}catch(e){setNotice(noticeOf<PollsKey>(e,'import.readFailed'));}}}>{text('import.browser')}</button><button className="ghost btn-sm" onClick={()=>file.current?.click()}>{text('import.file')}</button></div><input ref={file} type="file" accept=".json,application/json" hidden onChange={event=>{const chosen=event.target.files?.[0];if(!chosen)return;if(chosen.size>MAX_PLAN_FILE_SIZE){setNotice({key:'import.tooLarge'});return;}void chosen.text().then(importPlan).catch(()=>setNotice({key:'import.fileFailed'}));}}/>{notice&&<p role="status" className="notice">{say(notice)}</p>}<p className="hint">{withNodes(params=>text('import.unchanged',params),{link:<Link className="ghost btn-sm" href="/pull-planner">{text('import.openPlanner')}</Link>})}</p></ImportDialog>}
      {policy.open&&prompt&&<ImportDialog title={text('submit.title')} onClose={closeSubmission}>
        {!!eligibleOwnership.length&&<section aria-labelledby="poll-owned-heading">
          <h3 id="poll-owned-heading">{text('submit.owned')}</h3>
          <p>{text('submit.ownedHint')}</p>
          <div className={styles.ownershipList}>{eligibleOwnership.map(({banner,names})=><div key={banner.id} role="group" aria-label={bannerTitle(banner)}>
            <strong>{bannerTitle(banner)}</strong>
            <div className={styles.actions}>{names.map(name=><label className="check" key={name}>
              <input type="checkbox" checked={!!ownership[banner.id]?.includes(name)} disabled={working||(owned[name]??0)>0}
                onChange={event=>markOwned(banner.id,name,event.target.checked)}/>{operatorName(name)}
            </label>)}</div>
          </div>)}</div>
        </section>}
        {owner?<button className="primary btn-sm" disabled={working||(!dirty&&!ownershipChanged)} onClick={()=>void submit()}>{text('submit.confirm')}</button>:<>
          <p className="hint">{text('submit.signInHint')}</p>
          <div className={styles.actions}>{(['google','discord'] as const).filter(provider=>sync.providers.includes(provider)).map(provider=><button key={provider} className="primary btn-sm" disabled={working} onClick={()=>void login(provider)}><ProviderIcon provider={provider}/>{text(provider==='google'?'submit.google':'submit.discord')}</button>)}
            <button className="ghost btn-sm" disabled={working||(!dirty&&!ownershipChanged)} onClick={()=>void submit()}>{text('submit.anonymous')}</button></div>
        </>}
        {error&&<p role="alert" className="notice notice-danger">{say(error)}</p>}
      </ImportDialog>}
    </main>
  </>;
}
