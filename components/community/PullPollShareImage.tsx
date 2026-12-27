import { canvasFont } from '@/lib/ui/canvasFont';
import {useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import SegmentedControl from '@/components/ui/SegmentedControl';
import ImportDialog from '@/components/account/ImportDialog';
import {useContentUrl} from '@/lib/content/context';
import {applicationBannerArt} from '@/lib/polls/pull-poll-art';
import {assetUrl,encodeAssetPath} from '@/lib/assets/assetUrl';
import {loadAssetImage} from '@/lib/assets/assetRetry';
import {bannerChoice,pullIntent,stampKey,STAMPS,type Ballot,type PollBanner,type PollPortrait,type OwnedPotentials,type PullPollResults} from '@/lib/polls/pull-poll';
import {shareOperatorInterests} from '@/lib/polls/pull-poll-share';
import {ownedSkipIds} from '@/lib/polls/pull-poll-owned';
import {useBannerTitle,VerdictStamp} from './PullPollVisuals';
import {drawSocialResult,socialResultCards,drawResultPanel,resultImageRows,resultPanelHeight,type ResultImageWords} from './pullPollResultImage';
import styles from './PullPoll.module.css';
import {useSiteText} from '@/lib/i18n/useSiteText';
import {useOfficialRecordNames} from '@/lib/i18n/useOfficialRecordNames';
import {POLLS_TEXT} from './strings';
import {NoticeError,noticeOf,useNoticeText,type Notice} from './notice';

type PollsKey=keyof typeof POLLS_TEXT.messages;

type ShareProps={banners:PollBanner[];portraits:Record<string,PollPortrait>;onClose:()=>void} & (
  {ballot:Ballot;owned?:OwnedPotentials;ownedBanners?:string[];results?:never;initialDetailed?:never} |
  {results:PullPollResults;initialDetailed:boolean;ballot?:never;owned?:never;ownedBanners?:never}
);

/** Preview, download and clipboard all use the same snapshot and full-resolution bitmap. */
export default function PullPollShareImage(props:ShareProps){
  const {onClose}=props;
  const [{banners,ballot={},portraits,owned={},ownedBanners=[],results}]=useState(props);
  const canvas=useRef<HTMLCanvasElement>(null),preview=useRef<HTMLDivElement>(null),stampStyles=useRef<HTMLDivElement>(null),url=useContentUrl(),descriptionId=useId();
  const text=useSiteText(POLLS_TEXT),say=useNoticeText(POLLS_TEXT),officialNames=useOfficialRecordNames(),bannerTitle=useBannerTitle();
  // The drawing effect reads the words through a ref: a language arriving later is not a reason to redraw.
  const words=useRef({text,bannerTitle,operator:officialNames.operatorName});words.current={text,bannerTitle,operator:officialNames.operatorName};
  const [ready,setReady]=useState(false),[message,setMessage]=useState<Notice<PollsKey>|null>(null),[retry,setRetry]=useState(0),[display,setDisplay]=useState(props.initialDetailed?'detailed':'simple'),[bannerStamps,setBannerStamps]=useState(false),[includeOffBanner,setIncludeOffBanner]=useState(true),[showLegend,setShowLegend]=useState(true);
  const [showOwned,setShowOwned]=useState(false);
  const endfield = !!banners[0]?.artwork;
  const endfieldPlan = !results && endfield;
  const detailed=!endfield && display==='detailed';
  const resultRows=results?resultImageRows(banners,results,detailed,includeOffBanner):[];
  const [layout,setLayout]=useState('sheet'),[cardIndex,setCardIndex]=useState(0);
  const cards=socialResultCards(resultRows),index=Math.min(cardIndex,Math.max(0,cards.length-1));
  const social=results&&layout==='square'?cards[index]:undefined;
  const shownResults=social?[social]:resultRows;
  const answered=results?shownResults.map(r=>r.banner):banners.filter(b=>bannerChoice(ballot[b.id],b,owned));
  const stamped=!endfieldPlan&&!results&&!detailed&&bannerStamps,artWidth=stamped?1200:600;
  const planned=(b:PollBanner)=>shareOperatorInterests(b,ballot[b.id],owned).filter(op=>!detailed||includeOffBanner||!b.returningOperators?.includes(op.name));
  const tags=stamped||detailed;
  const ownedSkips=new Set(results?[]:ownedSkipIds(answered,ballot,owned,ownedBanners));
  const displayOwned=(b:PollBanner)=>showOwned&&ownedSkips.has(b.id);
  const verdictWords=(b:PollBanner)=>{
    if(displayOwned(b))return text('choice.owned');
    if(tags&&!b.artwork){const stamp=stampKey(ballot[b.id],b,portraits,owned);return stamp?text(`stamp.${stamp}`):String(undefined);}
    const intent=pullIntent(ballot[b.id]);return intent?text(`intent.${intent}`):'';
  };
  const description=results?shownResults.map(r=>[bannerTitle(r.banner),text('image.answers',{answers:r.answers,n:r.answers.toLocaleString('en-US')}),...r.split.map(v=>text('image.describeResult',{choice:text(`choice.${v.choice}`),value:v.value})),...r.operators.map(op=>text('image.describeOperator',{name:officialNames.operatorName(op.name),value:op.value??text('image.noAnswers')}))].join(', ')).join('. ')
    :answered.map(b=>detailed&&!b.artwork?text('image.describePlanDetailed',{banner:bannerTitle(b),verdict:verdictWords(b),operators:planned(b).map(op=>op.interest==='maybe'?text('image.describeMaybe',{operator:op.label}):op.label).join(', ')}):text('image.describePlan',{banner:bannerTitle(b),verdict:verdictWords(b)})).join('. ');

  useLayoutEffect(()=>{
    const element=preview.current,body=element?.parentElement,dialog=element?.closest('dialog'),header=dialog?.querySelector('header');
    if(!element||!body||!dialog||!header)return;
    const fitPreview=()=>{
      const frame=getComputedStyle(dialog),box=getComputedStyle(body),pixels=(value:string)=>parseFloat(value)||0;
      const controls=[...body.children].filter(child=>child!==element&&getComputedStyle(child).position!=='absolute');
      const occupied=controls.reduce((total,child)=>{const style=getComputedStyle(child);return total+child.getBoundingClientRect().height+pixels(style.marginTop)+pixels(style.marginBottom);},0);
      const maximum=pixels(frame.maxHeight)||window.innerHeight-80,own=getComputedStyle(element);
      element.style.height=`${Math.max(80,maximum-header.getBoundingClientRect().height-pixels(frame.borderTopWidth)-pixels(frame.borderBottomWidth)-pixels(box.paddingTop)-pixels(box.paddingBottom)-occupied-pixels(own.marginTop)-pixels(own.marginBottom)-10)}px`;
    };
    const observer=new ResizeObserver(fitPreview);for(const child of [body,header,...body.children])if(child!==element)observer.observe(child);
    fitPreview();window.addEventListener('resize',fitPreview);
    return()=>{observer.disconnect();window.removeEventListener('resize',fitPreview);};
  },[display,layout]);

  useEffect(()=>{
    const abort=new AbortController();let disposed=false;
    const deadline=new Promise<void>(resolve=>{
      const timer=window.setTimeout(resolve,12000);
      abort.signal.addEventListener('abort',()=>{clearTimeout(timer);resolve();},{once:true});
    });
    setReady(false);setMessage({key:results?'image.preparingResults':'image.preparingPlan'});
    const {text,bannerTitle,operator}=words.current;
    const imageWords:ResultImageWords={answers:count=>text('image.answers',{answers:count,n:count.toLocaleString('en-US')}),choice:choice=>text(`choice.${choice}`),operator,
      wantCopy:text('image.wantCopy'),noAnswers:text('image.noAnswers'),title:text('image.socialTitle'),results:text('image.socialResults')};
    void (async()=>{
      await Promise.race([document.fonts.ready,new Promise(resolve=>window.setTimeout(resolve,1500))]);
      const shown=answered,images=new Map<string,HTMLImageElement>();
      const artPath=(b:PollBanner)=>{const art=applicationBannerArt(b);return art?assetUrl(art.repository,art.revision,encodeAssetPath(art.path)):b.image;};
      const paths=[...new Set(shown.flatMap((banner,i)=>{
        const operators=results?shownResults[i].operators:detailed?planned(banner):[];
        return [artPath(banner),...operators.map(op=>portraits[op.name]?.icon)];
      }).filter((path):path is string=>!!path))];
      const artwork=Promise.all(paths.map(async path=>{try{images.set(path,await loadAssetImage(path.startsWith('https:')?path:url(path),{crossOrigin:'anonymous',signal:abort.signal}));}catch{}}));
      // Budget decoding independently of cancellation, which may not settle decode().
      // Keep already decoded pictures alive until their pixels reach the canvas.
      await Promise.race([artwork,deadline]);
      if(disposed||!canvas.current)return;
      const measure=canvas.current.getContext('2d');if(!measure)return;measure.font='700 30px Rajdhani';
      const rows=shown.map((b,index)=>{
        const art=images.get(artPath(b)??''),artHeight=art?Math.ceil((artWidth-8)*art.naturalHeight/art.naturalWidth)+8:250;
        const resultRow=shownResults[index];
        const operators=detailed&&!results?planned(b):[];
        const slotHeight=operators.some(op=>measure.measureText(op.label).width>174)?194:166;
        return {banner:b,resultRow,operators,slotHeight,rowHeight:Math.max(artHeight,resultRow?resultPanelHeight(resultRow):0,operators.length?24+Math.ceil(operators.length/3)*slotHeight:0)};
      });
      const headerHeight=150,footerHeight=52,height=headerHeight+rows.reduce((sum,row)=>sum+row.rowHeight,0)+footerHeight;
      canvas.current.width=social?1080:1200;
      canvas.current.height=social?1080:height;
      const context=canvas.current.getContext('2d');if(!context)return;
      const c=context,theme=getComputedStyle(canvas.current),ink=(token:string)=>theme.getPropertyValue(token).trim();
      const bg=ink('--bg'),panel=ink('--panel'),well=ink('--well'),bright=ink('--text-bright'),dim=ink('--text-dim'),teal=ink('--teal'),amber=ink('--amber');
      const pullInk = getComputedStyle(document.documentElement).getPropertyValue('--teal').trim();
      const fit=(text:string,width:number)=>{let value=text;while(c.measureText(value).width>width&&value.length)value=value.slice(0,-1);return value===text?value:value.slice(0,-1)+'…';};
      const label=(textValue:string,x:number,y:number,font:string,color:string,width?:number)=>{c.font=font;c.fillStyle=color;c.fillText(width?fit(textValue,width):textValue,x,y);};
      const centeredLabel=(value:string,x:number,y:number,font:string,color:string)=>{c.save();c.textAlign='center';c.textBaseline='middle';label(value,x,y,font,color);c.restore();};
      // A pull or an owned banner is a word, centred; a maybe (~) or a skip (X) is a mark, centred on its ink.
      const verdict=(kind:'owned'|'pull'|'maybe'|'skip',x:number,y:number,size:number,color:string)=>{
        if(kind==='pull'||kind==='owned'){centeredLabel(text(kind==='pull'?'image.verdictPull':'image.verdictOwned'),x,y,`700 ${size}px Rajdhani`,color);return;}
        const value=kind==='skip'?'X':'~';
        c.save();c.font=`700 ${kind==='skip'?size*.75:size}px Rajdhani`;c.fillStyle=color;c.textAlign='left';c.textBaseline='alphabetic';
        const bounds=c.measureText(value);c.fillText(value,x+(bounds.actualBoundingBoxLeft-bounds.actualBoundingBoxRight)/2,y+(bounds.actualBoundingBoxAscent-bounds.actualBoundingBoxDescent)/2);c.restore();
      };
      const draw=(path:string|null|undefined,x:number,y:number,w:number,h:number,grey=false)=>{const image=path?images.get(path):undefined;if(!image)return false;const scale=Math.min(w/image.naturalWidth,h/image.naturalHeight);c.save();if(grey){c.filter='grayscale(1)';c.globalAlpha=.45;}c.drawImage(image,x+(w-image.naturalWidth*scale)/2,y+(h-image.naturalHeight*scale)/2,image.naturalWidth*scale,image.naturalHeight*scale);c.restore();return true;};
      const drawPortrait=(name:string,x:number,y:number,size:number)=>{
        c.fillStyle=well;c.fillRect(x,y,size,size);
        if(!draw(portraits[name]?.icon,x,y,size,size)){
          centeredLabel(name.slice(0,2),x+size/2,y+size/2,`700 ${Math.round(size*.45)}px Rajdhani`,dim);
        }
      };
      const drawStamp=(banner:PollBanner,y:number,rowHeight:number)=>{
        const key=displayOwned(banner)?'owned':stampKey(ballot[banner.id],banner,portraits,owned),element=stampStyles.current?.querySelector<HTMLElement>(`[data-stamp="${key}"]`);
        if(!key||!element)return;
        const paint=getComputedStyle(element),scale=artWidth/400,fontSize=parseFloat(paint.fontSize)*scale,font=`${paint.fontWeight} ${fontSize}px ${paint.fontFamily}`,value=text(`stamp.${key}`).toUpperCase();
        c.font=font;
        const width=c.measureText(value).width+(parseFloat(paint.paddingLeft)+parseFloat(paint.paddingRight)+parseFloat(paint.borderLeftWidth)*2)*scale;
        const h=fontSize*1.2+(parseFloat(paint.paddingTop)+parseFloat(paint.paddingBottom)+parseFloat(paint.borderTopWidth)*2)*scale;
        const matrix=new DOMMatrix(paint.transform),angle=Math.atan2(matrix.b,matrix.a),boundsW=width*Math.abs(Math.cos(angle))+h*Math.abs(Math.sin(angle)),boundsH=width*Math.abs(Math.sin(angle))+h*Math.abs(Math.cos(angle));
        c.save();c.translate(artWidth-24-boundsW/2,y+rowHeight-24-boundsH/2);c.rotate(angle);
        c.beginPath();c.roundRect(-width/2,-h/2,width,h,parseFloat(paint.borderRadius)*scale||0);
        c.fillStyle=paint.backgroundColor;c.fill();c.strokeStyle=paint.color;c.lineWidth=parseFloat(paint.borderLeftWidth)*scale;c.stroke();
        centeredLabel(value,0,0,font,paint.color);c.restore();
      };
      const danger=ink('--danger'),line=ink('--line');
      const resultColors={text:bright,dim,pull:teal,maybe:endfield?ink('--cat-blue'):amber,skip:danger,owned:bright};
      if(social){
        drawSocialResult(c,social,bannerTitle(social.banner),images.get(artPath(social.banner)??''),`${index+1} / ${cards.length}`,{bg,...resultColors,panel},drawPortrait,imageWords);
        abort.abort();setReady(true);setMessage({key:'image.socialReady',params:{banner:bannerTitle(social.banner)}});return;
      }
      c.fillStyle=bg;c.fillRect(0,0,1200,height);
      label(text(results?(endfield?'image.headerEndfieldResults':'image.headerResults'):endfield?'image.headerEndfield':'image.headerPlan'),24,72,'700 64px Rajdhani',bright);
      label(endfield?'arkpedia.net/polls/endfield-pull-or-skip':'arkpedia.net/polls/pull-or-skip',24,122,canvasFont('mono', 400, 28),teal);
      if(results){
        c.save();c.textAlign='right';label(text('image.submissions',{ballots:results.ballots,n:results.ballots.toLocaleString('en-US')}),1176,122,canvasFont('mono', 400, 28),dim);c.restore();
      }else if(showLegend){
        for(const [index,item] of [{choice:'pull',color:pullInk},{choice:'maybe',color:amber},{choice:'skip',color:danger}].entries()){
          const x=800+index*128;c.fillStyle=item.color;c.fillRect(x,52,24,24);
          label(text(`choice.${item.choice as 'pull'|'maybe'|'skip'}`),x+34,73,'700 26px Rajdhani',bright);
        }
      }
      c.lineWidth=2;c.strokeStyle=line;
      let rowTop=headerHeight;
      rows.forEach(({banner:b,resultRow,operators,slotHeight,rowHeight})=>{
        const y=rowTop;rowTop+=rowHeight;
        const v=pullIntent(ballot[b.id]),ownedLabel=displayOwned(b);
        const choice=ownedLabel?'owned':v==='maybe'?'maybe':v==='skip'?'skip':'pull',accent=ownedLabel?bright:v==='maybe'?amber:v==='skip'?danger:pullInk;
        c.fillStyle=panel;c.fillRect(0,y,1200,rowHeight);c.strokeRect(1,y,1198,rowHeight);if(!stamped){c.beginPath();c.moveTo(artWidth,y);c.lineTo(artWidth,y+rowHeight);c.stroke();}
        if(!draw(artPath(b),4,y+4,artWidth-8,rowHeight-8,v==='skip'&&tags))label(bannerTitle(b),20,y+rowHeight/2,'700 25px Rajdhani',dim,artWidth-40);
        if(resultRow){drawResultPanel(c,resultRow,bannerTitle(b),y,rowHeight,resultColors,label,drawPortrait,imageWords);return;}
        if(stamped){drawStamp(b,y,rowHeight);return;}
        if(!detailed){verdict(choice,(artWidth+1200)/2,y+rowHeight/2,ownedLabel||v==='pull'?80:v==='maybe'?Math.min(240,rowHeight*1.15):Math.min(180,rowHeight*.9),accent);return;}
        drawStamp(b,y,rowHeight);
        const cols=3,size=128;
        operators.forEach((op,j)=>{
          const slot=artWidth+24+(j%cols)*184,px=slot+24,py=y+18+Math.floor(j/cols)*slotHeight;
          c.fillStyle=well;c.fillRect(px,py,size,size);if(!draw(portraits[op.name]?.icon,px,py,size,size))label(op.name.slice(0,2),px+22,py+82,'700 46px Rajdhani',dim);
          c.font='700 30px Rajdhani';
          const words=op.label.split(' ');let first=words.shift()??'';
          while(words.length&&c.measureText(first+' '+words[0]).width<=174)first+=' '+words.shift();
          const color=op.interest==='maybe'?amber:teal;
          centeredLabel(fit(first,174),px+size/2,py+148,'700 30px Rajdhani',color);
          if(words.length)centeredLabel(fit(words.join(' '),174),px+size/2,py+176,'700 30px Rajdhani',color);
        });
        if(!b.operators.length)label(text('image.lineupUnconfirmed'),artWidth+24,y+rowHeight-40,'22px Rajdhani',dim,550);
      });
      label('ARKPEDIA',24,height-16,'700 30px Rajdhani',bright);
      abort.abort();
      setReady(true);setMessage(paths.some(p=>!images.has(p))?{key:results?'image.someResults':'image.somePlan'}:{key:'image.sheetReady',params:{height,count:answered.length}});
    })().catch(()=>{abort.abort();if(!disposed)setMessage({key:'image.failed'});});
    return()=>{disposed=true;abort.abort();};
  // Rebuild for the selected image format or an explicit retry; the dialog owns this snapshot.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[retry,display,bannerStamps,includeOffBanner,showLegend,showOwned,layout,index]);
  const blob=()=>new Promise<Blob>((resolve,reject)=>canvas.current?.toBlob(value=>value?resolve(value):reject(new NoticeError<PollsKey>({key:'image.unavailable'})),'image/png'));
  async function save(copy:boolean){try{
    if(copy){if(!navigator.clipboard?.write||typeof ClipboardItem==='undefined')throw new NoticeError<PollsKey>({key:'image.copyUnavailable'});await navigator.clipboard.write([new ClipboardItem({'image/png':blob()})]);setMessage({key:'image.copied'});}
    else{const image=await blob(),address=URL.createObjectURL(image),link=document.createElement('a');link.href=address;link.download=results?'arkpedia-pull-or-skip-results-'+display+(social?'-card-'+(index+1):'')+'.png':'arkpedia-pull-plan.png';link.click();setTimeout(()=>URL.revokeObjectURL(address),1000);setMessage({key:'image.downloaded'});}
  }catch(e){setMessage(noticeOf<PollsKey>(e,'image.exportFailed'));}}
  return <ImportDialog title={results?text('image.titleResults'):text('image.titlePlan')} className={styles.imageDialog} onClose={onClose}>
    {!endfield&&<SegmentedControl label={text('image.display')} value={display} onChange={setDisplay} options={[{value:'simple',label:text('page.simple')},{value:'detailed',label:text('page.detailed')}]}/>}
    {results&&<div className={styles.imageOptions}>
      <SegmentedControl label={text('image.layout')} value={layout} onChange={setLayout} options={[{value:'sheet',label:text('image.sheet')},{value:'square',label:text(endfield?'image.singleArt':'image.single')}]}/>
      {social&&cards.length>1&&<>
        <button className="ghost btn-sm" aria-label={text('image.previousLabel')} disabled={index===0} onClick={()=>setCardIndex(index-1)}>{text('image.previous')}</button>
        <span className="hint" aria-live="polite">{text('image.card',{index:index+1,total:cards.length})}</span>
        <button className="ghost btn-sm" aria-label={text('image.nextLabel')} disabled={index===cards.length-1} onClick={()=>setCardIndex(index+1)}>{text('image.next')}</button>
      </>}
    </div>}
    {(!results||detailed)&&<div className={styles.imageOptions}>
      {detailed?<label className="check"><input type="checkbox" checked={includeOffBanner} onChange={e=>setIncludeOffBanner(e.target.checked)}/>{text('image.offBanner')}</label>:!results&&!endfieldPlan&&<label className="check"><input type="checkbox" checked={bannerStamps} onChange={e=>setBannerStamps(e.target.checked)}/>{text('image.stamps')}</label>}
      {!results&&<label className="check"><input type="checkbox" checked={showLegend} onChange={e=>setShowLegend(e.target.checked)}/>{text('image.legend')}</label>}
      {ownedSkips.size>0&&<label className="check"><input type="checkbox" checked={showOwned} onChange={e=>setShowOwned(e.target.checked)}/>{text('image.showOwned')}</label>}
    </div>}
    {!results&&!endfieldPlan&&<div ref={stampStyles} className="visually-hidden" aria-hidden="true">{STAMPS.map(value=><VerdictStamp key={value} value={value}/>)}</div>}
    <div className={styles.imagePreview} ref={preview} aria-busy={!ready}>
      <canvas data-legend={!results&&showLegend?'visible':'hidden'} data-display={results?display:stamped?'stamps':detailed?'detailed-stamps':display} ref={canvas} width="1200" height="400" aria-describedby={descriptionId} className={styles.imageCanvas} role="img" aria-label={results?text('image.resultsLabel'):text('image.planLabel',{count:answered.length})}/>
    </div>
    <p id={descriptionId} className="visually-hidden">{description}</p>
    <div className={styles.imageActions}><span className="hint" role="status">{say(message)}</span>
      <button className="primary btn-sm" disabled={!ready} onClick={()=>void save(false)}>{text('image.download')}</button><button className="ghost btn-sm" disabled={!ready} onClick={()=>void save(true)}>{text('image.copy')}</button><button className="ghost btn-sm" onClick={()=>setRetry(value=>value+1)}>{text('image.retry')}</button></div>
  </ImportDialog>;
}
